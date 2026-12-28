// Compilador del catálogo (módulo Normativa aplicable): decodifica la
// representación serializada, rechaza catálogos incoherentes y construye el
// índice de aplicaciones. Un catálogo con referencias rotas, identidades
// duplicadas, escalas sin cobertura o aplicaciones solapadas no se publica.
import { Effect, Schema } from "effect"

import { exacto, problemasDeEscala } from "./escala"
import {
  type Aplicacion,
  type CatalogoSerializado,
  CatalogoSerializado as EsquemaCatalogo,
  type Componente,
  type Condicion,
  type Edicion,
  type Evidencia,
  type EvidenciaId,
  type FechaCivil,
  type Gravamen,
  type Regla,
  type ReglaId,
  type Residencia,
  type Sha256,
  Sha256 as EsquemaSha256,
  VERSION_ESQUEMA_CATALOGO,
  conceptosMinimo,
} from "./esquema"

export const Diagnostico = Schema.Union([
  Schema.TaggedStruct("VersionNoSoportada", { esquema: Schema.String }),
  Schema.TaggedStruct("FormaInvalida", { detalle: Schema.String }),
  Schema.TaggedStruct("IdentidadDuplicada", {
    coleccion: Schema.String,
    id: Schema.String,
  }),
  Schema.TaggedStruct("ReferenciaRota", {
    origen: Schema.String,
    destino: Schema.String,
  }),
  Schema.TaggedStruct("ReglaIncompatible", {
    aplicacion: Schema.String,
    regla: Schema.String,
  }),
  Schema.TaggedStruct("EscalaInvalida", {
    regla: Schema.String,
    motivo: Schema.String,
  }),
  Schema.TaggedStruct("FacsimilNoVerificable", {
    evidencia: Schema.String,
    motivo: Schema.String,
  }),
  Schema.TaggedStruct("MinimosInvalidos", {
    regla: Schema.String,
    motivo: Schema.String,
  }),
  Schema.TaggedStruct("TrabajoInvalido", {
    regla: Schema.String,
    motivo: Schema.String,
  }),
  Schema.TaggedStruct("SustitucionInconsistente", {
    regla: Schema.String,
    concepto: Schema.String,
  }),
  Schema.TaggedStruct("ConflictoDeAplicacion", {
    clave: Schema.String,
    devengo: Schema.String,
    aplicaciones: Schema.Array(Schema.String),
  }),
])
export type Diagnostico = typeof Diagnostico.Type

export class CatalogoInvalido extends Schema.TaggedErrorClass<CatalogoInvalido>()(
  "CatalogoInvalido",
  { diagnosticos: Schema.NonEmptyArray(Diagnostico) }
) {}

export interface CatalogoCompilado {
  // SHA-256 de la representación canónica: reordenar un conjunto la conserva;
  // cambiar un operando posicional, una evidencia o una adjudicación la cambia.
  readonly identidad: Sha256
  readonly corte: FechaCivil
  readonly ejercicios: ReadonlyArray<number>
  readonly ediciones: ReadonlyMap<Sha256, Edicion>
  readonly evidencias: ReadonlyMap<EvidenciaId, Evidencia>
  readonly reglas: ReadonlyMap<ReglaId, Regla>
  readonly aplicaciones: ReadonlyArray<Aplicacion>
  readonly indice: ReadonlyMap<string, ReadonlyArray<Aplicacion>>
}

export const claveIndice = (
  componente: Componente,
  gravamen: Gravamen,
  residencia: Residencia,
  ejercicio: number
): string => `${componente}|${gravamen}|${residencia}|${ejercicio}`

export const ejercicioDe = (devengo: FechaCivil): number =>
  Number(devengo.slice(0, 4))

export const cumpleDevengo = (
  condicion: Condicion,
  devengo: FechaCivil
): boolean => {
  switch (condicion._tag) {
    case "DevengoAntesDe":
      return devengo < condicion.fecha
    case "DevengoDesde":
      return devengo >= condicion.fecha
    case "MagnitudHasta":
    case "MagnitudSuperiorA":
      return true
  }
}

export const aplicaEnDevengo = (
  aplicacion: Aplicacion,
  devengo: FechaCivil
): boolean =>
  aplicacion.condiciones.every((condicion) => cumpleDevengo(condicion, devengo))

export type CondicionDeMagnitud = Extract<
  Condicion,
  { readonly _tag: "MagnitudHasta" | "MagnitudSuperiorA" }
>

export const condicionesDeMagnitud = (
  aplicacion: Aplicacion
): ReadonlyArray<CondicionDeMagnitud> =>
  aplicacion.condiciones.filter(
    (condicion): condicion is CondicionDeMagnitud =>
      condicion._tag === "MagnitudHasta" ||
      condicion._tag === "MagnitudSuperiorA"
  )

// Fechas en las que puede cambiar el conjunto de aplicaciones de un ejercicio:
// el 1 de enero y cada umbral de devengo interior. Entre dos fechas
// consecutivas todas las condiciones de devengo son constantes.
export const fechasCriticas = (
  aplicaciones: ReadonlyArray<Aplicacion>,
  ejercicio: number
): ReadonlyArray<FechaCivil> => {
  const inicio = `${ejercicio}-01-01` as FechaCivil
  const fin = `${ejercicio}-12-31` as FechaCivil
  const umbrales = aplicaciones.flatMap((aplicacion) =>
    aplicacion.condiciones.flatMap((condicion) =>
      (condicion._tag === "DevengoAntesDe" ||
        condicion._tag === "DevengoDesde") &&
      condicion.fecha > inicio &&
      condicion.fecha <= fin
        ? [condicion.fecha]
        : []
    )
  )
  return [...new Set([inicio, ...umbrales])].sort()
}

// ---------------------------------------------------------------------------
// Identidad canónica.

const ordenarClaves = (valor: unknown): unknown => {
  if (Array.isArray(valor)) {
    return valor.map(ordenarClaves)
  }
  if (valor !== null && typeof valor === "object") {
    return Object.fromEntries(
      Object.entries(valor)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([clave, contenido]) => [clave, ordenarClaves(contenido)])
    )
  }
  return valor
}

const canonico = (valor: unknown): string =>
  JSON.stringify(ordenarClaves(valor))

const porTexto =
  <A>(clave: (a: A) => string) =>
  (a: A, b: A) => {
    const x = clave(a)
    const y = clave(b)
    return x < y ? -1 : x > y ? 1 : 0
  }

const conjunto = <A>(valores: ReadonlyArray<A>): ReadonlyArray<A> =>
  [...valores].sort(porTexto(canonico))

export const representacionCanonica = (datos: CatalogoSerializado): string =>
  canonico({
    ...datos,
    ediciones: [...datos.ediciones].sort(porTexto((e) => e.documentoSha256)),
    evidencias: [...datos.evidencias].sort(porTexto((e) => e.id)),
    reglas: [...datos.reglas].sort(porTexto((r) => r.id)).map((regla) =>
      regla._tag === "Escala" || regla._tag === "Trabajo"
        ? { ...regla, evidencias: conjunto(regla.evidencias) }
        : {
            ...regla,
            evidencias: conjunto(regla.evidencias),
            sustituye:
              regla.sustituye === null
                ? null
                : {
                    ...regla.sustituye,
                    conceptos: conjunto(regla.sustituye.conceptos),
                  },
          }
    ),
    aplicaciones: [...datos.aplicaciones]
      .sort(porTexto((a) => a.id))
      .map((aplicacion) => ({
        ...aplicacion,
        residencias: conjunto(aplicacion.residencias),
        ejercicios: conjunto(aplicacion.ejercicios),
        condiciones: conjunto(aplicacion.condiciones),
        evidencias: conjunto(aplicacion.evidencias),
      })),
  })

const sha256Hex = (texto: string) =>
  Effect.promise(() =>
    crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto))
  ).pipe(
    Effect.map((resumen) =>
      EsquemaSha256.make(
        Array.from(new Uint8Array(resumen), (byte) =>
          byte.toString(16).padStart(2, "0")
        ).join("")
      )
    )
  )

// ---------------------------------------------------------------------------
// Comprobaciones.

// Un mismo identificador con dos contenidos invalida el catálogo; repetir el
// mismo contenido es idempotente.
const deduplicar = <A>(
  coleccion: string,
  elementos: ReadonlyArray<A>,
  id: (a: A) => string,
  diagnosticos: Array<Diagnostico>
): Map<string, A> => {
  const resultado = new Map<string, A>()
  for (const elemento of elementos) {
    const previo = resultado.get(id(elemento))
    if (previo === undefined) {
      resultado.set(id(elemento), elemento)
    } else if (canonico(previo) !== canonico(elemento)) {
      diagnosticos.push({
        _tag: "IdentidadDuplicada",
        coleccion,
        id: id(elemento),
      })
    }
  }
  return resultado
}

const evidenciasDeRegla = (regla: Regla): ReadonlyArray<EvidenciaId> =>
  regla._tag === "Escala"
    ? [
        ...regla.evidencias,
        ...regla.segmentos.map((segmento) => segmento.evidencia),
      ]
    : regla.evidencias

const comprobarReferencias = (
  ediciones: ReadonlyMap<string, Edicion>,
  evidencias: ReadonlyMap<string, Evidencia>,
  reglas: ReadonlyMap<string, Regla>,
  aplicaciones: ReadonlyMap<string, Aplicacion>,
  diagnosticos: Array<Diagnostico>
) => {
  const exigir = (existe: boolean, origen: string, destino: string) => {
    if (!existe) {
      diagnosticos.push({ _tag: "ReferenciaRota", origen, destino })
    }
  }

  for (const evidencia of evidencias.values()) {
    exigir(
      ediciones.has(evidencia.documentoSha256),
      evidencia.id,
      evidencia.documentoSha256
    )
    const facsimil = evidencia.facsimil?.documentoSha256 ?? null
    if (facsimil !== null) {
      exigir(ediciones.has(facsimil), evidencia.id, facsimil)
    }
  }
  for (const regla of reglas.values()) {
    for (const evidencia of evidenciasDeRegla(regla)) {
      exigir(evidencias.has(evidencia), regla.id, evidencia)
    }
    if (regla._tag === "Minimos" && regla.sustituye !== null) {
      exigir(reglas.has(regla.sustituye.regla), regla.id, regla.sustituye.regla)
    }
  }
  for (const aplicacion of aplicaciones.values()) {
    exigir(reglas.has(aplicacion.regla), aplicacion.id, aplicacion.regla)
    for (const evidencia of aplicacion.evidencias) {
      exigir(evidencias.has(evidencia), aplicacion.id, evidencia)
    }
  }
}

// Un facsímil «verificado» afirma que CI puede recortar la región declarada
// de una página del PDF en custodia y obtener la huella declarada. El esquema
// ya exige edición, página, región y huella; aquí se comprueba que la edición
// es un PDF, que la página existe (índice desde 1) y que la región tiene
// superficie.
const comprobarFacsimiles = (
  ediciones: ReadonlyMap<string, Edicion>,
  evidencias: ReadonlyMap<string, Evidencia>,
  diagnosticos: Array<Diagnostico>
) => {
  for (const evidencia of evidencias.values()) {
    const facsimil = evidencia.facsimil
    if (facsimil === null || facsimil.estado !== "verificado") {
      continue
    }
    const rechazar = (motivo: string) =>
      diagnosticos.push({
        _tag: "FacsimilNoVerificable",
        evidencia: evidencia.id,
        motivo,
      })
    const edicion = ediciones.get(facsimil.documentoSha256)
    if (edicion !== undefined && edicion.soporte !== "pdf") {
      rechazar(`la edición ${edicion.idOficial} no es un PDF`)
    }
    const { paginaPdf } = facsimil.localizador
    if (!Number.isInteger(paginaPdf) || paginaPdf < 1) {
      rechazar(`la página ${paginaPdf} del PDF no existe`)
    }
    const { ancho, alto } = facsimil.recorte.region
    if (exacto(ancho).isZero() || exacto(alto).isZero()) {
      rechazar("la región del recorte no tiene superficie")
    }
  }
}

const comprobarReglas = (
  reglas: ReadonlyMap<string, Regla>,
  diagnosticos: Array<Diagnostico>
) => {
  for (const regla of reglas.values()) {
    if (regla._tag === "Escala") {
      for (const motivo of problemasDeEscala(regla)) {
        diagnosticos.push({ _tag: "EscalaInvalida", regla: regla.id, motivo })
      }
      continue
    }
    if (regla._tag === "Trabajo") {
      const validarTramos = (
        etiqueta: string,
        limiteExcluyente: string,
        tramos: ReadonlyArray<{ readonly desde: string }>
      ) => {
        const limite = exacto(limiteExcluyente)
        let previo: ReturnType<typeof exacto> | null = null
        for (const tramo of tramos) {
          const desde = exacto(tramo.desde)
          if (!desde.lt(limite)) {
            diagnosticos.push({
              _tag: "TrabajoInvalido",
              regla: regla.id,
              motivo: `${etiqueta}: el inicio del tramo (${tramo.desde}) no es inferior al límite excluyente (${limiteExcluyente})`,
            })
          }
          if (previo !== null && !desde.gt(previo)) {
            diagnosticos.push({
              _tag: "TrabajoInvalido",
              regla: regla.id,
              motivo: `${etiqueta}: los tramos no son estrictamente crecientes`,
            })
          }
          previo = desde
        }
      }
      if (regla.reduccion._tag === "Ley39De2010") {
        if (
          !exacto(regla.reduccion.umbralInferior).lt(
            regla.reduccion.umbralSuperior
          )
        ) {
          diagnosticos.push({
            _tag: "TrabajoInvalido",
            regla: regla.id,
            motivo: "el umbral inferior no es menor que el superior",
          })
        }
      } else if (regla.reduccion._tag === "PorTramos") {
        validarTramos(
          "reducción",
          regla.reduccion.limiteExcluyente,
          regla.reduccion.tramos
        )
      } else {
        validarTramos(
          "anterior",
          regla.reduccion.anterior.limiteExcluyente,
          regla.reduccion.anterior.tramos
        )
        validarTramos(
          "posterior",
          regla.reduccion.posterior.limiteExcluyente,
          regla.reduccion.posterior.tramos
        )
      }
      continue
    }
    if (
      regla.generalMayor65 !== null &&
      !exacto(regla.generalMayor65).gt(regla.cuantias["contribuyente.general"])
    ) {
      diagnosticos.push({
        _tag: "MinimosInvalidos",
        regla: regla.id,
        motivo: "el general por edad no supera el general",
      })
    }
    const sustituida =
      regla.sustituye === null ? undefined : reglas.get(regla.sustituye.regla)
    if (regla.sustituye === null || sustituida?._tag !== "Minimos") {
      continue
    }
    const sustituidos = new Set<string>(regla.sustituye.conceptos)
    for (const concepto of conceptosMinimo) {
      const igual = exacto(regla.cuantias[concepto]).eq(
        sustituida.cuantias[concepto]
      )
      if (sustituidos.has(concepto) === igual) {
        diagnosticos.push({
          _tag: "SustitucionInconsistente",
          regla: regla.id,
          concepto,
        })
      }
    }
    // El general por edad no es un concepto sustituible: debe coincidir.
    if (regla.generalMayor65 !== sustituida.generalMayor65) {
      diagnosticos.push({
        _tag: "SustitucionInconsistente",
        regla: regla.id,
        concepto: "generalMayor65",
      })
    }
  }
}

const tipoDeRegla = (componente: Componente): Regla["_tag"] =>
  componente === "minimos"
    ? "Minimos"
    : componente === "trabajo"
      ? "Trabajo"
      : "Escala"

// En cada fecha crítica, las aplicaciones «base» vigentes de una clave deben
// ser exactamente una sin condiciones de magnitud, o dos que partan la misma
// magnitud por el mismo límite («hasta» y «superior a»). Cualquier otra
// combinación es un conflicto: el orden del fichero no decide prioridades.
// Ninguna base vigente no invalida el catálogo: es un hueco que la consulta
// rechaza y la cobertura localiza.
const comprobarParticion = (
  clave: string,
  ejercicio: number,
  entradas: ReadonlyArray<Aplicacion>,
  diagnosticos: Array<Diagnostico>
) => {
  for (const devengo of fechasCriticas(entradas, ejercicio)) {
    const vigentes = entradas.filter((aplicacion) =>
      aplicaEnDevengo(aplicacion, devengo)
    )
    const bases = vigentes.filter((aplicacion) => aplicacion.funcion === "base")
    const adicionesCondicionadas = vigentes.filter(
      (aplicacion) =>
        aplicacion.funcion === "adicion" &&
        condicionesDeMagnitud(aplicacion).length > 0
    )
    if (
      adicionesCondicionadas.length === 0 &&
      (bases.length === 0 || esParticionValida(bases))
    ) {
      continue
    }
    diagnosticos.push({
      _tag: "ConflictoDeAplicacion",
      clave,
      devengo,
      aplicaciones: [...bases, ...adicionesCondicionadas].map((a) => a.id),
    })
  }
}

const esParticionValida = (bases: ReadonlyArray<Aplicacion>): boolean => {
  const [primera, segunda, ...resto] = bases
  if (primera === undefined) {
    return false
  }
  if (segunda === undefined) {
    return condicionesDeMagnitud(primera).length === 0
  }
  if (resto.length > 0) {
    return false
  }
  const [a, ...otrasA] = condicionesDeMagnitud(primera)
  const [b, ...otrasB] = condicionesDeMagnitud(segunda)
  if (a === undefined || b === undefined || otrasA.length + otrasB.length > 0) {
    return false
  }
  return (
    a._tag !== b._tag &&
    a.magnitud === b.magnitud &&
    exacto(a.limite).eq(b.limite)
  )
}

const construirIndice = (aplicaciones: ReadonlyArray<Aplicacion>) => {
  const indice = new Map<string, Array<Aplicacion>>()
  for (const aplicacion of aplicaciones) {
    for (const residencia of new Set(aplicacion.residencias)) {
      for (const ejercicio of new Set(aplicacion.ejercicios)) {
        const clave = claveIndice(
          aplicacion.componente,
          aplicacion.gravamen,
          residencia,
          ejercicio
        )
        indice.set(clave, [...(indice.get(clave) ?? []), aplicacion])
      }
    }
  }
  return indice
}

const decodificar = (entrada: unknown) => {
  const esquema =
    entrada !== null && typeof entrada === "object" && "esquema" in entrada
      ? entrada.esquema
      : undefined
  if (esquema !== VERSION_ESQUEMA_CATALOGO) {
    return Effect.fail(
      new CatalogoInvalido({
        diagnosticos: [
          { _tag: "VersionNoSoportada", esquema: String(esquema) },
        ],
      })
    )
  }
  return Schema.decodeUnknownEffect(EsquemaCatalogo)(entrada, {
    onExcessProperty: "error",
  }).pipe(
    Effect.mapError(
      (error) =>
        new CatalogoInvalido({
          diagnosticos: [{ _tag: "FormaInvalida", detalle: error.message }],
        })
    )
  )
}

export const compilarCatalogo = Effect.fn("CatalogoNormativo.compilar")(
  function* (entrada: unknown) {
    const datos = yield* decodificar(entrada)
    const diagnosticos: Array<Diagnostico> = []

    const ediciones = deduplicar(
      "ediciones",
      datos.ediciones,
      (e) => e.documentoSha256,
      diagnosticos
    )
    const evidencias = deduplicar(
      "evidencias",
      datos.evidencias,
      (e) => e.id,
      diagnosticos
    )
    const reglas = deduplicar("reglas", datos.reglas, (r) => r.id, diagnosticos)
    const aplicaciones = deduplicar(
      "aplicaciones",
      datos.aplicaciones,
      (a) => a.id,
      diagnosticos
    )

    comprobarReferencias(
      ediciones,
      evidencias,
      reglas,
      aplicaciones,
      diagnosticos
    )
    comprobarFacsimiles(ediciones, evidencias, diagnosticos)
    comprobarReglas(reglas, diagnosticos)
    for (const aplicacion of aplicaciones.values()) {
      const regla = reglas.get(aplicacion.regla)
      if (
        regla !== undefined &&
        regla._tag !== tipoDeRegla(aplicacion.componente)
      ) {
        diagnosticos.push({
          _tag: "ReglaIncompatible",
          aplicacion: aplicacion.id,
          regla: regla.id,
        })
      }
    }

    const indice = construirIndice([...aplicaciones.values()])
    for (const [clave, entradas] of indice) {
      comprobarParticion(
        clave,
        Number(clave.split("|")[3]),
        entradas,
        diagnosticos
      )
    }

    const [primero, ...resto] = diagnosticos
    if (primero !== undefined) {
      return yield* new CatalogoInvalido({ diagnosticos: [primero, ...resto] })
    }

    const unicos: CatalogoSerializado = {
      ...datos,
      ediciones: [...ediciones.values()],
      evidencias: [...evidencias.values()],
      reglas: [...reglas.values()],
      aplicaciones: [...aplicaciones.values()],
    }
    const ejercicios = [
      ...new Set(unicos.aplicaciones.flatMap((a) => a.ejercicios)),
    ].sort((a, b) => a - b)

    return {
      identidad: yield* sha256Hex(representacionCanonica(unicos)),
      corte: datos.corte,
      ejercicios,
      ediciones: new Map([...ediciones].map(([, e]) => [e.documentoSha256, e])),
      evidencias: new Map([...evidencias].map(([, e]) => [e.id, e])),
      reglas: new Map([...reglas].map(([, r]) => [r.id, r])),
      aplicaciones: unicos.aplicaciones,
      indice,
    } satisfies CatalogoCompilado
  }
)
