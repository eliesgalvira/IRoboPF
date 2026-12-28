// Ingesta (módulo Publicaciones) del mapa de tarifas y mínimos 2012–2026
// entregado al corte del 29-11-2026 en el catálogo canónico (esquema 1).
//
//   bun scripts/ingerir-catalogo-tarifas-minimos.ts \
//     <tarifas-y-minimos-2012-2026.json> <manifest-corpus.json> <SHA256SUMS.txt>
//
// Las tres entradas viven fuera de Git, en la custodia del corpus. La ingesta
// falla en cerrado y no escribe nada si una entrada no tiene el hash fijado,
// si una edición no está en la custodia, si un literal publicado no coincide
// con su importe o si aparece una forma que no sabe leer.
// @effect-diagnostics effect/nodeBuiltinImport:off
import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"

import { Effect } from "effect"
import { format, resolveConfig } from "prettier"

import { compilarCatalogo } from "../lib/catalogo/compilar"
import { coberturaDe } from "../lib/catalogo/consulta"
import { exacto } from "../lib/catalogo/escala"
import { entradasTrabajoCatalogo } from "../lib/catalogo/trabajo-catalogo"
import {
  esFinAbierto,
  esVacioInicial,
  leerImportePublicado,
} from "../lib/catalogo/literal"
import type {
  Adjudicacion,
  Anclaje,
  Aplicacion,
  CatalogoSerializado,
  Condicion,
  ConceptoMinimo,
  CuantiasMinimos,
  DecimalCanonico,
  Edicion,
  Evidencia,
  EvidenciaId,
  Facsimil,
  FechaCivil,
  Localizador,
  Regla,
  ReglaEscala,
  ReglaId,
  ReglaMinimos,
  Residencia,
  Segmento,
  Sha256,
} from "../lib/catalogo/esquema"
import {
  conceptosMinimo,
  residencias as todasLasResidencias,
} from "../lib/catalogo/esquema"

const SALIDA = "lib/catalogo/datos/tarifas-minimos-2012-2026.json"

// Hashes fijados: adoptar otra entrega exige cambiarlos a propósito.
const SHA256_TARIFAS =
  "7b1f2e8c257b3f5f305af54461b23fa3860b458c786c0518d8678300785ffb22"
const SHA256_MANIFIESTO_CORPUS =
  "8eb49dc45d1b68cae91888ea045e1b44f5bc7be5fa110f34391352892424cd46"
const SHA256_SUMAS_CUSTODIA =
  "7bba92f2f2138232ea7579d9ce5fc83dcd2765b435b078e6930c9cd5690e692d"

const AUTOR = "Catálogo normativo · tarifas-y-minimos-2012-2026.json"

// ---------------------------------------------------------------------------
// Forma de la entrega (solo lo que se lee).

interface TramoEntrega {
  readonly base: number
  readonly cuota: number | null
  readonly resto: number | null
  readonly tipo: number
  readonly motivo_cuota?: string
  readonly condicion?: string
  readonly origen?: string
}

interface FuenteEntrega {
  readonly norma_id?: string | null
  readonly bloque_id?: string | null
  readonly norma_redaccion?: string | null
  readonly fecha_vigencia?: string | null
  readonly sha256_archivo: string
  readonly url?: string
  readonly tipo?: string
  readonly nombre?: string
  readonly texto?: ReadonlyArray<string>
  readonly contenido?: ReadonlyArray<{ readonly parrafo: string }>
  readonly parrafos?: ReadonlyArray<string>
  readonly cita_literal?: string
  readonly cita?: string
  readonly extractos?: ReadonlyArray<string>
  // Presente solo en los inventarios anuales del Ministerio de Hacienda.
  readonly funcion?: string
}

interface EscalaEntrega extends FuenteEntrega {
  readonly tabla_del_precepto?: number
  readonly tramos: ReadonlyArray<TramoEntrega>
  readonly tabla_publicada?: ReadonlyArray<ReadonlyArray<string>>
  readonly estado_verificacion?: string
  readonly motivo?: string
  readonly clausula_final?: string
  readonly remision?: FuenteEntrega
  readonly efectos?: FuenteEntrega & { readonly detalle: string }
  readonly devengo_anterior_a_31_12?: EscalaEntrega
  readonly otra_escala?: { readonly condicion: string; readonly tipo: number }
  readonly lectura_original?: {
    readonly norma_id: string
    readonly sha256_archivo: string
    readonly pagina_impresa: number
    readonly pagina_pdf: number
    readonly cita_literal: string
    readonly motivo: string
    readonly fuentes_correccion: ReadonlyArray<FuenteEntrega>
  }
  readonly aplicacion?: string
}

interface VarianteEntrega {
  readonly condicion: string
  readonly identificador_redaccion: string
  readonly fuentes: ReadonlyArray<FuenteEntrega>
  readonly tramos: ReadonlyArray<TramoEntrega>
  readonly cita_regla: ReadonlyArray<string>
  readonly estado_validacion?: string | null
  readonly fundamento_selector?: string
}

interface CeldaEntrega {
  readonly territorio: string
  readonly ejercicio: number
  readonly cierre_ejercicio: string
  readonly general_autonomica: EscalaEntrega
  readonly variantes_escala: ReadonlyArray<VarianteEntrega>
  readonly minimos: {
    readonly vector: ReadonlyArray<number>
    readonly regla: string
    readonly particularidades: ReadonlyArray<unknown>
    readonly fuentes: ReadonlyArray<FuenteEntrega>
    readonly remision_subsidiaria?: ReadonlyArray<FuenteEntrega>
  }
}

interface ComunEntrega {
  readonly ejercicio: number
  readonly general_estatal: EscalaEntrega
  readonly ahorro_estatal: EscalaEntrega
  readonly ahorro_autonomico: EscalaEntrega
  readonly complemento_estatal_general?: EscalaEntrega | null
  readonly complemento_estatal_ahorro?: EscalaEntrega | null
  readonly regla_estatal_ahorro_2015?: FuenteEntrega
}

interface TarifasEntrega {
  readonly titulo: string
  readonly corte: string
  readonly orden_minimos: ReadonlyArray<string>
  readonly comun_por_ejercicio: ReadonlyArray<ComunEntrega>
  readonly celdas: ReadonlyArray<CeldaEntrega>
}

// ---------------------------------------------------------------------------
// Utilidades.

const exigir: (condicion: boolean, mensaje: string) => asserts condicion = (
  condicion,
  mensaje
) => {
  if (!condicion) {
    throw new Error(`Ingesta rechazada: ${mensaje}`)
  }
}

const sha256 = (contenido: string | Buffer) =>
  createHash("sha256").update(contenido).digest("hex")

const corto = (valor: unknown) => sha256(JSON.stringify(valor)).slice(0, 8)

const canon = (valor: number | string): DecimalCanonico =>
  exacto(String(valor)).toFixed() as DecimalCanonico

const fecha = (compacta: string | null | undefined): FechaCivil | null => {
  if (compacta === null || compacta === undefined) {
    return null
  }
  exigir(/^\d{8}$/.test(compacta), `fecha no compacta: ${compacta}`)
  return `${compacta.slice(0, 4)}-${compacta.slice(4, 6)}-${compacta.slice(6)}` as FechaCivil
}

const iguales = (literal: string, valor: number) => {
  const leido = leerImportePublicado(literal)
  return leido !== undefined && leido.eq(String(valor))
}

const ordenarTexto = <A>(valores: ReadonlyArray<A>, clave: (a: A) => string) =>
  [...valores].sort((a, b) =>
    clave(a) < clave(b) ? -1 : clave(a) > clave(b) ? 1 : 0
  )

// ---------------------------------------------------------------------------
// Entradas y custodia.

const [rutaTarifas, rutaManifiesto, rutaSumas] = process.argv.slice(2)
exigir(
  rutaTarifas !== undefined &&
    rutaManifiesto !== undefined &&
    rutaSumas !== undefined,
  "uso: <tarifas.json> <manifest-corpus.json> <SHA256SUMS.txt>"
)

const bytesTarifas = readFileSync(rutaTarifas)
const bytesManifiesto = readFileSync(rutaManifiesto)
const bytesSumas = readFileSync(rutaSumas)
exigir(sha256(bytesTarifas) === SHA256_TARIFAS, "hash de tarifas no fijado")
exigir(
  sha256(bytesManifiesto) === SHA256_MANIFIESTO_CORPUS,
  "hash del manifiesto del corpus no fijado"
)
exigir(
  sha256(bytesSumas) === SHA256_SUMAS_CUSTODIA,
  "hash de la custodia no fijado"
)

const tarifas = JSON.parse(bytesTarifas.toString("utf8")) as TarifasEntrega
exigir(
  JSON.stringify(tarifas.orden_minimos) === JSON.stringify(conceptosMinimo),
  "orden de mínimos distinto del vocabulario del catálogo"
)

// Custodia: `<digest>  corpus-boe/<sha>.<ext>`. El nombre afirma el hash; el
// digest lo comprueba.
const custodia = new Map<
  string,
  { readonly digest: string; readonly ext: string }
>()
for (const linea of bytesSumas.toString("utf8").split("\n")) {
  const encontrado =
    /^([0-9a-f]{64}) {2}corpus-boe\/([0-9a-f]{64})\.([a-z]+)$/.exec(linea)
  if (encontrado !== null) {
    custodia.set(encontrado[2] as string, {
      digest: encontrado[1] as string,
      ext: encontrado[3] as string,
    })
  }
}

// URL de captura: la del manifiesto de la custodia; la citada en la entrega
// solo suple su ausencia.
const urlsConocidas = new Map<string, string>()
const recogerUrls = (valor: unknown): void => {
  if (Array.isArray(valor)) {
    valor.forEach(recogerUrls)
  } else if (valor !== null && typeof valor === "object") {
    const objeto = valor as Record<string, unknown>
    if (
      typeof objeto.sha256_archivo === "string" &&
      typeof objeto.url === "string"
    ) {
      urlsConocidas.set(objeto.sha256_archivo, objeto.url)
    }
    Object.values(objeto).forEach(recogerUrls)
  }
}
recogerUrls(tarifas)
const manifiesto = JSON.parse(bytesManifiesto.toString("utf8")) as {
  readonly archivos: ReadonlyArray<{
    readonly sha256_archivo?: string
    readonly url?: string
  }>
}
for (const archivo of manifiesto.archivos) {
  if (archivo.sha256_archivo !== undefined && archivo.url !== undefined) {
    urlsConocidas.set(archivo.sha256_archivo, archivo.url)
  }
}

// ---------------------------------------------------------------------------
// Ediciones y evidencias.

const ediciones = new Map<string, Edicion>()
const evidencias = new Map<string, Evidencia>()

const autoridadYFuncion = (
  url: string
): Pick<Edicion, "autoridad" | "funcion"> => {
  if (
    url.startsWith(
      "https://www.boe.es/datosabiertos/api/legislacion-consolidada/"
    )
  ) {
    return { autoridad: "BOE", funcion: "consolidacion" }
  }
  if (
    url.startsWith("https://www.boe.es/diario_boe/") ||
    url.startsWith("https://www.boe.es/boe/dias/")
  ) {
    return { autoridad: "BOE", funcion: "publicacion-normativa" }
  }
  if (/^https:\/\/(?:www|sede)\.gobiernodecanarias\.org\/boc\//.test(url)) {
    return { autoridad: "BOC", funcion: "publicacion-normativa" }
  }
  if (url.startsWith("https://sede.agenciatributaria.gob.es/")) {
    return { autoridad: "AEAT", funcion: "instruccion-campana" }
  }
  if (/^https:\/\/www\.hacienda\.gob\.es\//i.test(url)) {
    return {
      autoridad: "Ministerio de Hacienda",
      funcion: "contraste-independiente",
    }
  }
  throw new Error(`Ingesta rechazada: autoridad desconocida para ${url}`)
}

const registrarEdicion = (documento: string, idOficial: string): Sha256 => {
  const enCustodia = custodia.get(documento)
  exigir(
    enCustodia !== undefined,
    `edición ${documento} ausente de la custodia`
  )
  exigir(
    enCustodia.digest === documento,
    `digest distinto en custodia para ${documento}`
  )
  exigir(
    enCustodia.ext === "xml" ||
      enCustodia.ext === "pdf" ||
      enCustodia.ext === "html",
    `soporte no admitido: ${enCustodia.ext}`
  )
  const url = urlsConocidas.get(documento)
  exigir(url !== undefined, `edición ${documento} sin URL documentada`)
  if (!ediciones.has(documento)) {
    ediciones.set(documento, {
      documentoSha256: documento as Sha256,
      ...autoridadYFuncion(url),
      idOficial,
      soporte: enCustodia.ext,
      url,
    })
  }
  return documento as Sha256
}

const registrarEvidencia = (
  contenido: Omit<Evidencia, "id">,
  prefijo: string
): EvidenciaId => {
  const id = `${prefijo}#${corto(contenido)}` as EvidenciaId
  evidencias.set(id, { id, ...contenido })
  return id
}

const FUNCION_INVENTARIO =
  "Inventario anual de contraste; sin vigencia normativa propia."

const literalDeFuente = (fuente: FuenteEntrega): string | null =>
  fuente.texto?.join("\n") ??
  fuente.contenido?.map((p) => p.parrafo).join("\n") ??
  fuente.parrafos?.join("\n") ??
  fuente.cita_literal ??
  null

const evidenciaDeFuente = (
  fuente: FuenteEntrega,
  propiedad: Evidencia["propiedad"],
  literal: string | null
): EvidenciaId => {
  const idOficial = fuente.norma_id ?? fuente.nombre ?? "documento"
  const documentoSha256 = registrarEdicion(fuente.sha256_archivo, idOficial)
  const seccion = fuente.bloque_id ?? null
  // Solo un XML tiene bloques; en un PDF o HTML la cita nombra una sección.
  const localizador: Localizador =
    seccion === null
      ? { _tag: "Documento", seccion: fuente.tipo ?? idOficial }
      : ediciones.get(documentoSha256)?.soporte !== "xml"
        ? { _tag: "Documento", seccion }
        : {
            _tag: "Bloque",
            norma: idOficial,
            bloque: seccion,
            redaccion: fuente.norma_redaccion ?? null,
            fechaVigencia: fecha(fuente.fecha_vigencia),
            tabla: null,
            fila: null,
            parrafo: null,
          }
  return registrarEvidencia(
    { documentoSha256, localizador, literal, propiedad, facsimil: null },
    `${idOficial}/${fuente.bloque_id ?? fuente.tipo ?? "documento"}`
  )
}

// ---------------------------------------------------------------------------
// Escalas.

const reglas = new Map<string, Regla>()
const reglasPorProcedencia = new Map<string, ReglaId>()

interface LecturaFila {
  readonly literal: string | null
  readonly cuota: string | null
  readonly propiedad: Evidencia["propiedad"]
}

// Lee la tabla publicada fila a fila y coteja cada celda con su importe. Una
// tabla colapsada en una sola fila se lee por tokens si cada columna da tantos
// como tramos.
const leerTabla = (
  escala: EscalaEntrega,
  tramos: ReadonlyArray<TramoEntrega>,
  contexto: string
) => {
  const tabla = escala.tabla_publicada
  exigir(tabla !== undefined, `${contexto}: tabla publicada ausente`)
  const [cabecera, ...filas] = tabla
  exigir(cabecera !== undefined, `${contexto}: tabla sin cabecera`)
  const desplazamiento =
    cabecera.length === 5 && cabecera[0] === "Tramos" ? 1 : 0
  const columnas = cabecera.length - desplazamiento
  exigir(
    columnas === 4 || columnas === 2,
    `${contexto}: ${cabecera.length} columnas`
  )
  const semantica = /desde/i.test(cabecera[desplazamiento] ?? "")
    ? "desde"
    : "hasta"

  const celdasPorFila: ReadonlyArray<ReadonlyArray<string>> | undefined =
    filas.length === tramos.length
      ? filas.map((fila) => fila.slice(desplazamiento))
      : filas.length === 1
        ? (() => {
            const tokens = (filas[0] as ReadonlyArray<string>)
              .slice(desplazamiento)
              .map((celda) =>
                celda
                  .replace(/en adelante/gi, "En_adelante")
                  .split(/\s+/)
                  .map((t) => t.replace("En_adelante", "En adelante"))
              )
            return tokens.every((columna) => columna.length === tramos.length)
              ? tramos.map((_, k) =>
                  tokens.map((columna) => columna[k] as string)
                )
              : undefined
          })()
        : undefined

  // Escala marginal colapsada: los tramos van en prosa en una sola celda; los
  // tipos se cotejan uno a uno. Los extremos se leen del literal: «Hasta 6.000
  // euros Desde 6.000,01 euros en adelante» cierra el primer tramo en 6.000
  // incluido y abre el segundo en 6.000,01 (arts. 66 y 76 LIRPF 2012–2014). La
  // base de la entrega sigue siendo la referencia del exceso.
  const iniciosPublicados: Array<DecimalCanonico | null> = tramos.map(
    () => null
  )
  if (columnas === 2 && celdasPorFila === undefined) {
    const tipos = (filas[0]?.[desplazamiento + 1] ?? "").trim().split(/\s+/)
    exigir(
      filas.length === 1 &&
        tipos.length === tramos.length &&
        tramos.every((tramo, k) => iguales(tipos[k] as string, tramo.tipo)),
      `${contexto}: los tipos de la escala marginal no cotejan`
    )
    const extremos = (filas[0]?.[desplazamiento] ?? "").trim()
    const importe = String.raw`(\d{1,3}(?:\.\d{3})*(?:,\d+)?)`
    const primero = new RegExp(String.raw`^Hasta ${importe} euros`).exec(
      extremos
    )
    const desdes = [
      ...extremos.matchAll(new RegExp(String.raw`Desde ${importe} euros`, "g")),
    ].map((encontrado) => encontrado[1] as string)
    const [tramoInicial] = tramos
    exigir(
      primero !== null &&
        tramoInicial !== undefined &&
        tramoInicial.resto !== null &&
        leerImportePublicado(primero[1] as string)?.eq(
          exacto(String(tramoInicial.base)).plus(String(tramoInicial.resto))
        ) === true &&
        desdes.length === tramos.length - 1,
      `${contexto}: extremos de la escala marginal ilegibles: «${extremos}»`
    )
    desdes.forEach((literal, k) => {
      const tramo = tramos[k + 1] as TramoEntrega
      const inicio = leerImportePublicado(literal)
      exigir(
        inicio !== undefined &&
          (inicio.eq(String(tramo.base)) ||
            inicio.minus(String(tramo.base)).eq("0.01")),
        `${contexto}: «Desde ${literal}» no abre el tramo de ${tramo.base}`
      )
      iniciosPublicados[k + 1] = canon(inicio.toFixed())
    })
  }

  const literales: ReadonlyArray<LecturaFila> = tramos.map((tramo, k) => {
    const celdas = celdasPorFila?.[k]
    if (celdas === undefined) {
      // Solo las escalas marginales de dos columnas carecen de celdas por fila.
      exigir(
        columnas === 2 && tramo.cuota === null,
        `${contexto}: fila ${k + 1} ilegible`
      )
      return { literal: null, cuota: null, propiedad: "lectura-literal" }
    }
    if (columnas === 2) {
      const [, tipo] = celdas as [string, string]
      exigir(
        iguales(tipo, tramo.tipo),
        `${contexto}: tipo ${tipo} ≠ ${tramo.tipo}`
      )
      return {
        literal: celdas.join(" | "),
        cuota: null,
        propiedad: "lectura-literal",
      }
    }
    const [base, cuota, resto, tipo] = celdas as [
      string,
      string,
      string,
      string,
    ]
    // Algunas leyes dejan en blanco (o con raya) la base y la cuota de la
    // primera fila: solo se acepta allí y solo si el importe es 0.
    const enBlancoInicial = (celda: string, valor: number | null) =>
      k === 0 && esVacioInicial(celda) && valor === 0
    exigir(
      enBlancoInicial(base, tramo.base) || iguales(base, tramo.base),
      `${contexto}: base ${base} ≠ ${tramo.base}`
    )
    exigir(
      enBlancoInicial(cuota, tramo.cuota) ||
        (tramo.cuota === null
          ? leerImportePublicado(cuota) === undefined
          : iguales(cuota, tramo.cuota)),
      `${contexto}: cuota ${cuota} ≠ ${tramo.cuota}`
    )
    exigir(
      tramo.resto === null ? esFinAbierto(resto) : iguales(resto, tramo.resto),
      `${contexto}: resto ${resto} ≠ ${tramo.resto}`
    )
    exigir(
      iguales(tipo, tramo.tipo),
      `${contexto}: tipo ${tipo} ≠ ${tramo.tipo}`
    )
    return {
      literal: celdas.join(" | "),
      cuota,
      propiedad:
        filas.length === tramos.length
          ? "pertenencia-celda"
          : "lectura-literal",
    }
  })

  return { semantica, literales, tabla, iniciosPublicados } as const
}

// Extremos e intervalo de cada tramo según la cabecera: en «hasta» cada fila
// cubre [base, base + resto); en «desde» cubre [base, base siguiente) y, si la
// fila siguiente empieza un céntimo después de base + resto, [base, base +
// resto] (contigua solo en céntimos). «base > X» abre el extremo inferior. Un
// inicio publicado («Desde 6.000,01») prevalece sobre la base de la entrega
// como extremo, nunca como referencia del exceso.
const segmentosDe = (
  tramos: ReadonlyArray<TramoEntrega>,
  semantica: "desde" | "hasta",
  iniciosPublicados: ReadonlyArray<DecimalCanonico | null>,
  contexto: string
) =>
  tramos.map((tramo, k) => {
    const siguiente = tramos[k + 1]
    const estricto = tramo.condicion !== undefined
    if (estricto) {
      exigir(
        tramo.condicion === `base > ${tramo.base}`,
        `${contexto}: condición de fila ${tramo.condicion}`
      )
    }
    const desde = {
      valor: iniciosPublicados[k] ?? canon(tramo.base),
      incluido: !estricto,
    }
    if (siguiente === undefined) {
      exigir(tramo.resto === null, `${contexto}: última fila con resto`)
      return { desde, hasta: null, referencia: canon(tramo.base) }
    }
    exigir(tramo.resto !== null, `${contexto}: fila intermedia sin resto`)
    const fin = exacto(String(tramo.base)).plus(String(tramo.resto))
    const inicioPublicado = iniciosPublicados[k + 1] ?? null
    const inicioSiguiente = exacto(inicioPublicado ?? String(siguiente.base))
    const siguienteEstricta = siguiente.condicion !== undefined
    if (fin.eq(inicioSiguiente)) {
      return {
        desde,
        hasta: { valor: canon(fin.toFixed()), incluido: siguienteEstricta },
        referencia: canon(tramo.base),
      }
    }
    exigir(
      (semantica === "desde" || inicioPublicado !== null) &&
        inicioSiguiente.minus(fin).eq("0.01"),
      `${contexto}: fila ${k + 1} no encadena (${fin.toFixed()} frente a ${siguiente.base})`
    )
    return {
      desde,
      hasta: { valor: canon(fin.toFixed()), incluido: true },
      referencia: canon(tramo.base),
    }
  })

const anclajesDe = (
  tramos: ReadonlyArray<TramoEntrega>,
  literales: ReadonlyArray<string | null>,
  motivoIndeterminado: string | undefined,
  contexto: string
): ReadonlyArray<Anclaje> => {
  const marginal = tramos.every((tramo) => tramo.cuota === null)
  let acumulado = exacto(0)
  return tramos.map((tramo, k): Anclaje => {
    if (marginal) {
      const anterior = tramos[k - 1]
      if (anterior !== undefined) {
        acumulado = acumulado.plus(
          exacto(String(tramo.base))
            .minus(String(anterior.base))
            .times(String(anterior.tipo))
            .div(100)
        )
      }
      return {
        _tag: "Derivado",
        valor: canon(acumulado.toFixed()),
        operacion: "integracion-de-marginales",
      }
    }
    if (k === 0 && esVacioInicial(literales[k] ?? "?")) {
      // Cuota inicial en blanco: no hay importe publicado; 0 por integración.
      return {
        _tag: "Derivado",
        valor: canon(0),
        operacion: "integracion-de-marginales",
      }
    }
    if (tramo.cuota !== null) {
      return {
        _tag: "Publicado",
        valor: canon(tramo.cuota),
        literal: literales[k] ?? null,
      }
    }
    const literal = literales[k]
    exigir(
      tramo.motivo_cuota !== undefined &&
        motivoIndeterminado !== undefined &&
        literal !== null &&
        literal !== undefined,
      `${contexto}: cuota nula sin literal ni motivo en fila ${k + 1}`
    )
    return { _tag: "Indeterminado", literal, motivo: motivoIndeterminado }
  })
}

const idEscala = (fuente: EscalaEntrega | VarianteEntrega, base: string) => {
  const tramos = canonTramos(fuente.tramos)
  const previo = reglasPorProcedencia.get(`${base}|${tramos}`)
  if (previo !== undefined) {
    return { id: previo, nueva: false }
  }
  const ocupado = [...reglas.keys()].some((id) => id === base)
  const id = (ocupado ? `${base}~${corto(tramos)}` : base) as ReglaId
  reglasPorProcedencia.set(`${base}|${tramos}`, id)
  return { id, nueva: true }
}

const canonTramos = (tramos: ReadonlyArray<TramoEntrega>) =>
  JSON.stringify(
    tramos.map((t) => [
      canon(t.base),
      t.cuota === null ? null : canon(t.cuota),
      t.resto === null ? null : canon(t.resto),
      canon(t.tipo),
      t.condicion ?? null,
    ])
  )

// Regla de escala leída de una tabla publicada (o de su cláusula final).
const reglaDeEscala = (escala: EscalaEntrega, contexto: string): ReglaId => {
  exigir(
    escala.norma_id !== undefined && escala.norma_id !== null,
    `${contexto}: sin norma`
  )
  exigir(
    escala.bloque_id !== undefined && escala.bloque_id !== null,
    `${contexto}: sin bloque`
  )
  const base = `escala:${escala.norma_id}:${escala.bloque_id}:${escala.norma_redaccion ?? "-"}:t${escala.tabla_del_precepto ?? 1}`
  const { id, nueva } = idEscala(escala, base)
  if (!nueva) {
    return id
  }

  const clausula = escala.tramos.findIndex((t) => t.origen === "clausula_final")
  const tramosDeTabla =
    clausula === -1 ? escala.tramos : escala.tramos.slice(0, clausula)
  exigir(
    clausula === -1 || clausula === escala.tramos.length - 1,
    `${contexto}: cláusula final no es la última fila`
  )
  const { semantica, literales, tabla, iniciosPublicados } = leerTabla(
    escala,
    tramosDeTabla,
    contexto
  )
  const documentoSha256 = registrarEdicion(
    escala.sha256_archivo,
    escala.norma_id
  )

  const localizadorFila = (
    fila: number | null,
    parrafo: string | null
  ): Localizador => ({
    _tag: "Bloque",
    norma: escala.norma_id as string,
    bloque: escala.bloque_id as string,
    redaccion: escala.norma_redaccion ?? null,
    fechaVigencia: fecha(escala.fecha_vigencia),
    tabla: escala.tabla_del_precepto ?? null,
    fila,
    parrafo,
  })

  // La entrega identifica el PDF y la página de la lectura original, pero no
  // extrae ni verifica el recorte: sin región ni huella reproducibles en CI el
  // facsímil queda pendiente hasta que el verificador de facsímiles los fije.
  const lectura = escala.lectura_original
  const facsimil: Facsimil | null =
    lectura === undefined
      ? null
      : {
          estado: "pendiente",
          documentoSha256: registrarEdicion(
            lectura.sha256_archivo,
            lectura.norma_id
          ),
          localizador: {
            _tag: "Pagina",
            norma: lectura.norma_id,
            paginaImpresa: lectura.pagina_impresa,
            paginaPdf: lectura.pagina_pdf,
          },
          motivo: `Página ${lectura.pagina_pdf} del PDF (impresa ${lectura.pagina_impresa}) sin región de recorte ni huella verificadas en CI.`,
        }

  const evidenciaTabla = registrarEvidencia(
    {
      documentoSha256,
      localizador: localizadorFila(null, null),
      literal: tabla.map((fila) => fila.join(" | ")).join("\n"),
      propiedad: "lectura-literal",
      facsimil: null,
    },
    `${base}/tabla`
  )

  const evidenciasFila = literales.map((lectura, k) =>
    lectura.literal === null
      ? evidenciaTabla
      : registrarEvidencia(
          {
            documentoSha256,
            localizador: localizadorFila(k + 1, null),
            literal: lectura.literal,
            propiedad: lectura.propiedad,
            facsimil:
              escala.tramos[k]?.cuota === null && facsimil !== null
                ? facsimil
                : null,
          },
          `${base}/f${k + 1}`
        )
  )

  const literalesCuota: Array<string | null> = literales.map((l) => l.cuota)
  if (clausula !== -1) {
    const texto = escala.clausula_final
    const tramo = escala.tramos[clausula] as TramoEntrega
    exigir(texto !== undefined, `${contexto}: cláusula final sin texto`)
    const tokens = texto.match(/\d{1,3}(?:\.\d{3})*(?:,\d+)?/g) ?? []
    const token = (valor: number) => tokens.find((t) => iguales(t, valor))
    exigir(
      token(tramo.base) !== undefined &&
        token(tramo.tipo) !== undefined &&
        tramo.cuota !== null &&
        token(tramo.cuota) !== undefined,
      `${contexto}: la cláusula final no contiene base, cuota y tipo de su fila`
    )
    literalesCuota.push(token(tramo.cuota) as string)
    evidenciasFila.push(
      registrarEvidencia(
        {
          documentoSha256,
          localizador: localizadorFila(null, "cláusula final"),
          literal: texto,
          propiedad: "lectura-literal",
          facsimil: null,
        },
        `${base}/clausula`
      )
    )
  }

  // La cláusula final no tiene inicio publicado en la tabla.
  const extremos = segmentosDe(
    escala.tramos,
    semantica,
    escala.tramos.map((_, k) => iniciosPublicados[k] ?? null),
    contexto
  )
  const anclajes = anclajesDe(
    escala.tramos,
    literalesCuota,
    lectura?.motivo,
    contexto
  )
  const segmentos = escala.tramos.map(
    (tramo, k): Segmento => ({
      ...(extremos[k] as (typeof extremos)[number]),
      tipo: canon(tramo.tipo),
      anclaje: anclajes[k] as Anclaje,
      evidencia: evidenciasFila[k] as EvidenciaId,
    })
  )

  const adicionales =
    lectura === undefined
      ? []
      : [
          registrarEvidencia(
            {
              documentoSha256: registrarEdicion(
                lectura.sha256_archivo,
                lectura.norma_id
              ),
              localizador: {
                _tag: "Pagina",
                norma: lectura.norma_id,
                paginaImpresa: lectura.pagina_impresa,
                paginaPdf: lectura.pagina_pdf,
              },
              literal: lectura.cita_literal,
              propiedad: "lectura-literal",
              facsimil,
            },
            `${lectura.norma_id}/p${lectura.pagina_impresa}`
          ),
          ...lectura.fuentes_correccion.map((fuente) =>
            evidenciaDeFuente(fuente, "lectura-literal", null)
          ),
        ]

  const [primero, ...siguientes] = segmentos
  exigir(primero !== undefined, `${contexto}: escala sin tramos`)
  const regla: ReglaEscala = {
    _tag: "Escala",
    id,
    evidencias: [evidenciaTabla, ...adicionales],
    segmentos: [primero, ...siguientes],
  }
  reglas.set(id, regla)
  return id
}

// Variante sin tabla propia: reutiliza la regla con la misma procedencia y los
// mismos tramos si existe; si no, la construye con su cita como evidencia.
const reglaDeVariante = (variante: VarianteEntrega, contexto: string) => {
  const bloque = variante.fuentes.find((f) => f.tipo === "bloque")
  exigir(
    bloque !== undefined &&
      bloque.norma_id !== undefined &&
      bloque.norma_id !== null &&
      bloque.bloque_id !== undefined &&
      bloque.bloque_id !== null,
    `${contexto}: variante sin bloque consolidado`
  )
  const tramos = canonTramos(variante.tramos)
  const existente = [...reglasPorProcedencia.entries()].find(
    ([clave]) =>
      clave.startsWith(
        `escala:${bloque.norma_id}:${bloque.bloque_id}:${variante.identificador_redaccion}:`
      ) && clave.endsWith(`|${tramos}`)
  )
  const evidenciasSelector = variante.fuentes
    .filter((f) => f !== bloque)
    .map((f) =>
      evidenciaDeFuente(
        f,
        "alcance-adjudicado",
        f.extractos?.join("\n") ?? null
      )
    )
  if (existente !== undefined) {
    return { regla: existente[1], evidenciasSelector }
  }

  const base = `escala:${bloque.norma_id}:${bloque.bloque_id}:${variante.identificador_redaccion}:variante`
  const { id } = idEscala(variante, base)
  const documentoSha256 = registrarEdicion(
    bloque.sha256_archivo,
    bloque.norma_id
  )
  const evidencia = registrarEvidencia(
    {
      documentoSha256,
      localizador: {
        _tag: "Bloque",
        norma: bloque.norma_id,
        bloque: bloque.bloque_id,
        redaccion: variante.identificador_redaccion,
        fechaVigencia: null,
        tabla: null,
        fila: null,
        parrafo: null,
      },
      literal: variante.cita_regla.join("\n"),
      propiedad: "lectura-literal",
      facsimil: null,
    },
    `${base}/cita`
  )
  // Sin tabla que reutilizar solo se admite un tipo único («será del 11,5 %»):
  // no hay cuota publicada y el anclaje en 0 es la integración de la nada. Una
  // escala de varios tramos sin tabla conservada detiene la ingesta.
  const [tramo, ...resto] = variante.tramos
  exigir(
    tramo !== undefined &&
      resto.length === 0 &&
      tramo.base === 0 &&
      tramo.resto === null,
    `${contexto}: escala de varios tramos sin tabla publicada que la respalde`
  )
  reglas.set(id, {
    _tag: "Escala",
    id,
    evidencias: [evidencia],
    segmentos: [
      {
        desde: { valor: canon(0), incluido: true },
        hasta: null,
        referencia: canon(0),
        tipo: canon(tramo.tipo),
        anclaje: {
          _tag: "Derivado",
          valor: canon(0),
          operacion: "integracion-de-marginales",
        },
        evidencia,
      },
    ],
  })
  return { regla: id, evidenciasSelector }
}

// ---------------------------------------------------------------------------
// Adjudicaciones de condiciones literales. Correspondencia exacta: un texto
// nuevo detiene la ingesta hasta que alguien lo lea.

const CONDICIONES_DE_VARIANTE: Readonly<
  Record<string, ReadonlyArray<Condicion>>
> = {
  "Base liquidable general total <= 17707.20 EUR": [
    {
      _tag: "MagnitudHasta",
      magnitud: "base-liquidable-general",
      limite: canon("17707.2"),
    },
  ],
  "Base liquidable general total > 17707.20 EUR": [
    {
      _tag: "MagnitudSuperiorA",
      magnitud: "base-liquidable-general",
      limite: canon("17707.2"),
    },
  ],
  "Fallecimiento anterior a 2015-12-31": [
    { _tag: "DevengoAntesDe", fecha: "2015-12-31" as FechaCivil },
  ],
  "Sin fallecimiento o fallecimiento el 2015-12-31": [
    { _tag: "DevengoDesde", fecha: "2015-12-31" as FechaCivil },
  ],
  "Fallecimiento anterior a 2022-10-28": [
    { _tag: "DevengoAntesDe", fecha: "2022-10-28" as FechaCivil },
  ],
  "Sin fallecimiento o fallecimiento desde 2022-10-28": [
    { _tag: "DevengoDesde", fecha: "2022-10-28" as FechaCivil },
  ],
  "Fallecimiento anterior a 2023-09-15": [
    { _tag: "DevengoAntesDe", fecha: "2023-09-15" as FechaCivil },
  ],
  "Sin fallecimiento o fallecimiento desde 2023-09-15": [
    { _tag: "DevengoDesde", fecha: "2023-09-15" as FechaCivil },
  ],
  "Fallecimiento entre 2025-01-01 y 2025-12-02, ambos incluidos": [
    { _tag: "DevengoAntesDe", fecha: "2025-12-03" as FechaCivil },
  ],
  "Sin fallecimiento o fallecimiento desde 2025-12-03": [
    { _tag: "DevengoDesde", fecha: "2025-12-03" as FechaCivil },
  ],
}

// Una única variante «todo el ejercicio» no condiciona nada: se comprueba que
// coincide con la escala general y se descarta.
const VARIANTES_INFORMATIVAS = new Set([
  "Todo el ejercicio; NO hay variante por fallecimiento antes de 2018-05-24",
  "Todo el ejercicio: efectos expresos desde 2026-01-01; sin excepción por fallecimiento en DF7",
])

const ENTRADA_EN_VIGOR_VALENCIA_2012 =
  "La presente ley entrará en vigor el día 1 de enero de 2013, excepto los artículos 64 y 65, que entrarán en vigor el día 31 de diciembre de 2012."

// STC 186/2021, publicada en el BOE el 25-11-2021 (metadato
// `fecha_publicacion` de BOE-A-2021-19515 en la custodia).
const PUBLICACION_STC_186_2021 = "2021-11-25" as FechaCivil
const SHA256_STC_186_2021 =
  "32ee01c79460df719ea0a14ee9722d1f4fb5521c67ab6044f2013c93961eb89a"

// ---------------------------------------------------------------------------
// Aplicaciones.

const residenciaDe: Readonly<Record<string, Residencia>> = {
  Andalucía: "andalucia",
  Aragón: "aragon",
  Asturias: "asturias",
  Canarias: "canarias",
  Cantabria: "cantabria",
  "Castilla y León": "castilla-y-leon",
  "Castilla-La Mancha": "castilla-la-mancha",
  Cataluña: "catalunya",
  Ceuta: "ceuta",
  "Comunitat Valenciana": "comunitat-valenciana",
  Extremadura: "extremadura",
  Galicia: "galicia",
  "Illes Balears": "illes-balears",
  "La Rioja": "la-rioja",
  Madrid: "madrid",
  Melilla: "melilla",
  "Región de Murcia": "murcia",
}

type BorradorAplicacion = Omit<Aplicacion, "id" | "ejercicios"> & {
  readonly ejercicio: number
}
const borradores: Array<BorradorAplicacion> = []

const adjudicacion = (
  fundamento: string,
  estado: Adjudicacion["estado"] = "aprobada"
): Adjudicacion => ({
  estado,
  autor: AUTOR,
  fecha: tarifas.corte as FechaCivil,
  fundamento,
})

const aplicar = (borrador: BorradorAplicacion) => {
  borradores.push(borrador)
}

for (const comun of tarifas.comun_por_ejercicio) {
  const ejercicio = comun.ejercicio
  const contexto = `común ${ejercicio}`
  const residencias: Aplicacion["residencias"] = todasLasResidencias
  const evidenciasAhorro2015 =
    comun.regla_estatal_ahorro_2015 === undefined
      ? []
      : [
          evidenciaDeFuente(
            comun.regla_estatal_ahorro_2015,
            "alcance-adjudicado",
            null
          ),
        ]

  aplicar({
    regla: reglaDeEscala(comun.general_estatal, `${contexto} general estatal`),
    componente: "escala-general",
    gravamen: "estatal",
    funcion: "base",
    residencias,
    ejercicio,
    condiciones: [],
    evidencias: [],
    adjudicacion: adjudicacion(
      "Escala estatal general del ejercicio, cotejada con su literal."
    ),
  })
  aplicar({
    regla: reglaDeEscala(comun.ahorro_estatal, `${contexto} ahorro estatal`),
    componente: "escala-ahorro",
    gravamen: "estatal",
    funcion: "base",
    residencias,
    ejercicio,
    condiciones: [],
    evidencias: evidenciasAhorro2015,
    adjudicacion: adjudicacion(
      "Escala estatal del ahorro del ejercicio, cotejada con su literal."
    ),
  })
  aplicar({
    regla: reglaDeEscala(
      comun.ahorro_autonomico,
      `${contexto} ahorro autonómico`
    ),
    componente: "escala-ahorro",
    gravamen: "autonomico",
    funcion: "base",
    residencias,
    ejercicio,
    condiciones: [],
    evidencias: [],
    adjudicacion: adjudicacion(
      "Escala autonómica del ahorro fijada por la ley estatal para toda residencia."
    ),
  })
  for (const [complemento, componente] of [
    [comun.complemento_estatal_general, "escala-general"],
    [comun.complemento_estatal_ahorro, "escala-ahorro"],
  ] as const) {
    if (complemento !== null && complemento !== undefined) {
      aplicar({
        regla: reglaDeEscala(
          complemento,
          `${contexto} complemento ${componente}`
        ),
        componente,
        gravamen: "estatal",
        funcion: "adicion",
        residencias,
        ejercicio,
        condiciones: [],
        evidencias: [],
        adjudicacion: adjudicacion(
          "Incremento de la cuota íntegra estatal, consignado por separado (DA trigésima quinta)."
        ),
      })
    }
  }
}

const reglasMinimosPorContenido = new Map<string, ReglaId>()

// Illes Balears desde 2015 (art. 2 DL 1/2014, redacción Ley 13/2014): el
// mínimo del contribuyente mayor de 65 años se incrementa un 10 %. La entrega
// lo codifica como 5.550 € de general y 1.820 € de adicional, que solo
// reproduce el total individual (7.370 €). El Manual de Renta 2015 de la AEAT
// (p. 516) lo desglosa en 6.105 € de general incrementado y 1.265 € de
// adicional; así una declaración conjunta con dos cónyuges de 65 años suma
// 6.105 + 2 × 1.265 = 8.635 € (art. 84.2 LIRPF), no 9.190 €.
const BALEARS_INCREMENTO_EDAD = {
  desde: 2015,
  general: 5550,
  adicionalEntrega: 1820,
  generalMayor65: 6105,
  adicionalMayor65: 1265,
  adicionalMayor75: 1540,
} as const

const NOTA_BALEARS_INCREMENTO_EDAD =
  "Desglose adjudicado según el Manual de Renta 2015 de la AEAT (p. 516): 6.105 € de general desde 65 años (5.550 € sin esa edad) y 1.265 € de adicional; los 1.820 € de la entrega solo reproducen el total individual."

interface MinimosLeidos {
  readonly cuantias: CuantiasMinimos
  readonly generalMayor65: DecimalCanonico | null
}

const minimosDe = (
  territorio: string,
  ejercicio: number,
  vector: ReadonlyArray<number>,
  contexto: string
): MinimosLeidos => {
  const cuantias = cuantiasDe(vector, contexto)
  const incremento = BALEARS_INCREMENTO_EDAD
  const recodificar =
    territorio === "Illes Balears" && ejercicio >= incremento.desde
  const adicional = exacto(cuantias["contribuyente.adicional_mayor65"])
  if (!recodificar) {
    exigir(
      !adicional.eq(incremento.adicionalEntrega),
      `${contexto}: adicional de 1.820 € fuera de Illes Balears desde 2015`
    )
    return { cuantias, generalMayor65: null }
  }
  exigir(
    exacto(cuantias["contribuyente.general"]).eq(incremento.general) &&
      adicional.eq(incremento.adicionalEntrega) &&
      exacto(cuantias["contribuyente.adicional_mayor75"]).eq(
        incremento.adicionalMayor75
      ),
    `${contexto}: mínimos del contribuyente con forma distinta de la adjudicada`
  )
  // El total individual a los 65 años no cambia: 5.550 + 1.820 = 6.105 + 1.265.
  exigir(
    exacto(incremento.general)
      .plus(incremento.adicionalEntrega)
      .eq(exacto(incremento.generalMayor65).plus(incremento.adicionalMayor65)),
    `${contexto}: el desglose no conserva el total`
  )
  return {
    cuantias: {
      ...cuantias,
      "contribuyente.adicional_mayor65": canon(incremento.adicionalMayor65),
    },
    generalMayor65: canon(incremento.generalMayor65),
  }
}

const cuantiasDe = (
  vector: ReadonlyArray<number>,
  contexto: string
): CuantiasMinimos => {
  exigir(
    vector.length === conceptosMinimo.length,
    `${contexto}: vector de ${vector.length} mínimos`
  )
  return Object.fromEntries(
    conceptosMinimo.map((concepto, k) => [concepto, canon(vector[k] as number)])
  ) as CuantiasMinimos
}

const reglaDeMinimos = (
  jurisdiccion: string,
  ejercicio: number,
  { cuantias, generalMayor65 }: MinimosLeidos,
  evidenciasRegla: ReadonlyArray<EvidenciaId>,
  sustituye: ReglaMinimos["sustituye"]
): ReglaId => {
  const contenido = JSON.stringify([
    cuantias,
    generalMayor65,
    [...evidenciasRegla].sort(),
    sustituye,
  ])
  const previo = reglasMinimosPorContenido.get(contenido)
  if (previo !== undefined) {
    return previo
  }
  const sufijo =
    sustituye === null ? "" : `:sustituye-${sustituye.conceptos.join("+")}`
  const base = `minimos:${jurisdiccion}:${ejercicio}${sufijo}`
  const id = (
    reglas.has(base) ? `${base}~${corto(contenido)}` : base
  ) as ReglaId
  reglas.set(id, {
    _tag: "Minimos",
    id,
    evidencias: evidenciasRegla,
    cuantias,
    generalMayor65,
    sustituye,
  })
  reglasMinimosPorContenido.set(contenido, id)
  return id
}

for (const celda of tarifas.celdas) {
  const ejercicio = celda.ejercicio
  const contexto = `${celda.territorio} ${ejercicio}`
  const estatal = celda.territorio === "Estado"
  const residencia = residenciaDe[celda.territorio]
  exigir(
    estatal || residencia !== undefined,
    `${contexto}: territorio desconocido`
  )
  exigir(
    celda.cierre_ejercicio ===
      (`${ejercicio}-12-31` > tarifas.corte ? "abierto_al_corte" : "cerrado"),
    `${contexto}: cierre ${celda.cierre_ejercicio} no se deduce del corte`
  )
  const residencias: Aplicacion["residencias"] = estatal
    ? todasLasResidencias
    : [residencia as Residencia]
  const gravamen = estatal ? "estatal" : "autonomico"

  // Escala general autonómica.
  if (estatal) {
    exigir(
      celda.general_autonomica.aplicacion === "no_procede",
      `${contexto}: escala autonómica en la fila Estado`
    )
  } else {
    const escala = celda.general_autonomica
    const remision =
      escala.remision === undefined
        ? []
        : [
            evidenciaDeFuente(
              escala.remision,
              "lectura-literal",
              escala.remision.cita ?? null
            ),
          ]
    const variantes = celda.variantes_escala
    const condicionantes = variantes.filter(
      (v) => !VARIANTES_INFORMATIVAS.has(v.condicion)
    )
    for (const informativa of variantes.filter((v) =>
      VARIANTES_INFORMATIVAS.has(v.condicion)
    )) {
      exigir(
        canonTramos(informativa.tramos) === canonTramos(escala.tramos),
        `${contexto}: variante informativa distinta de la escala`
      )
    }
    const reglaGeneral = reglaDeEscala(escala, `${contexto} general autonómica`)
    // Balears 2015: la tabla de la redacción anterior también se conserva y
    // respalda la variante por fallecimiento.
    if (escala.devengo_anterior_a_31_12 !== undefined) {
      reglaDeEscala(
        escala.devengo_anterior_a_31_12,
        `${contexto} escala anterior al 31-12`
      )
    }

    if (condicionantes.length === 0) {
      const efectos = escala.efectos
      const condiciones: ReadonlyArray<Condicion> =
        efectos === undefined
          ? []
          : (() => {
              exigir(
                contexto === "Comunitat Valenciana 2012" &&
                  efectos.cita_literal === ENTRADA_EN_VIGOR_VALENCIA_2012,
                `${contexto}: efectos no reconocidos`
              )
              return [
                { _tag: "DevengoDesde", fecha: "2012-12-31" as FechaCivil },
              ]
            })()
      aplicar({
        regla: reglaGeneral,
        componente: "escala-general",
        gravamen,
        funcion: "base",
        residencias,
        ejercicio,
        condiciones,
        evidencias: [
          ...remision,
          ...(efectos === undefined
            ? []
            : [
                evidenciaDeFuente(
                  efectos,
                  "lectura-literal",
                  efectos.cita_literal ?? null
                ),
              ]),
        ],
        adjudicacion: adjudicacion(
          efectos === undefined
            ? escala.estado_verificacion === "verificado"
              ? "Escala autonómica del ejercicio, cotejada con su literal."
              : `Escala autonómica del ejercicio con un anclaje sin valor: ${escala.motivo ?? ""}`
            : `Escala del art. 65 vigente desde el 31-12-2012. ${efectos.detalle} La versión anterior no consta en el corpus.`
        ),
      })
    } else {
      exigir(
        condicionantes.length === 2,
        `${contexto}: ${condicionantes.length} variantes`
      )
      if (escala.devengo_anterior_a_31_12 !== undefined) {
        exigir(
          condicionantes.some(
            (v) =>
              canonTramos(v.tramos) ===
              canonTramos(escala.devengo_anterior_a_31_12?.tramos ?? [])
          ),
          `${contexto}: escala anterior al 31-12 sin variante`
        )
      }
      if (escala.otra_escala !== undefined) {
        exigir(
          condicionantes.some(
            (v) =>
              v.tramos.length === 1 &&
              v.tramos[0]?.tipo === escala.otra_escala?.tipo
          ),
          `${contexto}: otra escala sin variante`
        )
      }
      for (const variante of condicionantes) {
        const condiciones = CONDICIONES_DE_VARIANTE[variante.condicion]
        exigir(
          condiciones !== undefined,
          `${contexto}: condición sin adjudicar «${variante.condicion}»`
        )
        const { regla, evidenciasSelector } = reglaDeVariante(
          variante,
          `${contexto} variante`
        )
        aplicar({
          regla,
          componente: "escala-general",
          gravamen,
          funcion: "base",
          residencias,
          ejercicio,
          condiciones,
          evidencias: [...remision, ...evidenciasSelector],
          adjudicacion: adjudicacion(
            [
              `Condición literal: «${variante.condicion}».`,
              variante.estado_validacion ?? "",
              variante.fundamento_selector ?? "",
            ]
              .filter((t) => t !== "")
              .join(" ")
          ),
        })
      }
    }
  }

  // Mínimos.
  const minimos = celda.minimos
  const jurisdiccion = estatal ? "estado" : (residencia as string)
  // El texto normativo respalda la regla; el inventario anual de Hacienda solo
  // corrobora la adjudicación del ejercicio y va con la aplicación.
  const normativas = minimos.fuentes.filter(
    (fuente) => fuente.funcion === undefined
  )
  const contrastes = minimos.fuentes.filter(
    (fuente) => fuente.funcion !== undefined
  )
  exigir(normativas.length > 0, `${contexto}: mínimos sin fuente normativa`)
  exigir(
    contrastes.every((fuente) => fuente.funcion === FUNCION_INVENTARIO),
    `${contexto}: función de fuente desconocida`
  )
  const evidenciasMinimos = normativas.map((fuente) =>
    evidenciaDeFuente(fuente, "lectura-literal", literalDeFuente(fuente))
  )
  const evidenciasContraste = contrastes.map((fuente) =>
    evidenciaDeFuente(fuente, "lectura-literal", literalDeFuente(fuente))
  )
  const evidenciasRemision = (minimos.remision_subsidiaria ?? []).map(
    (fuente) =>
      evidenciaDeFuente(fuente, "lectura-literal", fuente.cita_literal ?? null)
  )
  const notas = minimos.particularidades.filter(
    (p): p is string => typeof p === "string"
  )
  const leidos = minimosDe(
    celda.territorio,
    ejercicio,
    minimos.vector,
    contexto
  )
  const fundamento = [
    minimos.regla,
    ...notas,
    ...(leidos.generalMayor65 === null ? [] : [NOTA_BALEARS_INCREMENTO_EDAD]),
  ].join(" ")
  const reglaBase = reglaDeMinimos(
    jurisdiccion,
    ejercicio,
    leidos,
    evidenciasMinimos,
    null
  )
  const estructuradas = minimos.particularidades.filter(
    (p) => typeof p === "object" && p !== null
  ) as ReadonlyArray<Record<string, unknown>>

  const aplicarMinimos = (
    regla: ReglaId,
    condiciones: ReadonlyArray<Condicion>,
    texto: string,
    estado: Adjudicacion["estado"] = "aprobada",
    extra: ReadonlyArray<EvidenciaId> = []
  ) =>
    aplicar({
      regla,
      componente: "minimos",
      gravamen,
      funcion: "base",
      residencias,
      ejercicio,
      condiciones,
      evidencias: [...evidenciasRemision, ...evidenciasContraste, ...extra],
      adjudicacion: adjudicacion(texto, estado),
    })

  if (estructuradas.length === 0) {
    aplicarMinimos(reglaBase, [], fundamento)
    continue
  }

  const porFallecimiento =
    estructuradas.length === 1 &&
    typeof estructuradas[0]?.condicion === "string"
      ? estructuradas[0]
      : undefined
  if (porFallecimiento !== undefined) {
    const encontrado = /^fallecimiento antes(\d{2})-(\d{2})-(\d{4})$/.exec(
      porFallecimiento.condicion as string
    )
    exigir(
      encontrado !== null,
      `${contexto}: condición de mínimos «${String(porFallecimiento.condicion)}»`
    )
    const umbral =
      `${encontrado[3]}-${encontrado[2]}-${encontrado[1]}` as FechaCivil
    exigir(
      umbral.startsWith(String(ejercicio)),
      `${contexto}: umbral fuera del ejercicio`
    )
    const anterior = reglaDeMinimos(
      jurisdiccion,
      ejercicio,
      minimosDe(
        celda.territorio,
        ejercicio,
        porFallecimiento.vector as ReadonlyArray<number>,
        contexto
      ),
      evidenciasMinimos,
      null
    )
    aplicarMinimos(
      reglaBase,
      [{ _tag: "DevengoDesde", fecha: umbral }],
      fundamento
    )
    aplicarMinimos(
      anterior,
      [{ _tag: "DevengoAntesDe", fecha: umbral }],
      `Devengo por fallecimiento anterior al ${umbral}: cuantías previas a la norma. ${fundamento}`
    )
    continue
  }

  // Cataluña 2020–2021: art. 88.b de la Ley 5/2020 (6.105 € si la suma de
  // bases liquidables general y del ahorro no supera 12.450 €), anulado por la
  // STC 186/2021 con salvaguarda de obligaciones devengadas (FJ 3 D).
  exigir(
    celda.territorio === "Cataluña" &&
      (ejercicio === 2020 || ejercicio === 2021),
    `${contexto}: particularidad de mínimos sin adjudicar`
  )
  const art88b = estructuradas[0] as Record<string, unknown>
  exigir(
    art88b.contribuyente_general === 6105 &&
      art88b.cuando ===
        "suma de las bases liquidables general y del ahorro <= 12450 euros" &&
      art88b.aplicable === (ejercicio === 2020),
    `${contexto}: art. 88.b con forma distinta de la adjudicada`
  )
  const cuantias88b = {
    ...leidos.cuantias,
    "contribuyente.general": canon(6105),
  } satisfies Record<ConceptoMinimo, DecimalCanonico>
  const regla88b = reglaDeMinimos(
    jurisdiccion,
    ejercicio,
    { cuantias: cuantias88b, generalMayor65: leidos.generalMayor65 },
    evidenciasMinimos,
    { regla: reglaBase, conceptos: ["contribuyente.general"] }
  )
  const hasta = {
    _tag: "MagnitudHasta",
    magnitud: "suma-bases-liquidables-general-y-ahorro",
    limite: canon(12450),
  } as const
  const superior = {
    _tag: "MagnitudSuperiorA",
    magnitud: "suma-bases-liquidables-general-y-ahorro",
    limite: canon(12450),
  } as const
  if (ejercicio === 2020) {
    exigir(
      estructuradas.length === 1,
      `${contexto}: particularidades inesperadas`
    )
    aplicarMinimos(reglaBase, [superior], fundamento)
    aplicarMinimos(
      regla88b,
      [hasta],
      `Art. 88.b Ley 5/2020; ${String(art88b.anulacion)}.`
    )
    continue
  }
  const salvaguarda = estructuradas[1]
  exigir(
    estructuradas.length === 2 &&
      salvaguarda?.supuesto ===
        "Devengo anticipado a la publicación de STC 186/2021" &&
      salvaguarda.sha256_archivo === SHA256_STC_186_2021,
    `${contexto}: salvaguarda de la STC con forma distinta de la adjudicada`
  )
  const evidenciaStc = registrarEvidencia(
    {
      documentoSha256: registrarEdicion(
        SHA256_STC_186_2021,
        "BOE-A-2021-19515"
      ),
      localizador: {
        _tag: "Metadato",
        norma: "BOE-A-2021-19515",
        elemento: "fecha_publicacion",
      },
      literal: "20211125",
      propiedad: "lectura-literal",
      facsimil: null,
    },
    "BOE-A-2021-19515/fecha_publicacion"
  )
  const antes = {
    _tag: "DevengoAntesDe",
    fecha: PUBLICACION_STC_186_2021,
  } as const
  aplicarMinimos(
    reglaBase,
    [{ _tag: "DevengoDesde", fecha: PUBLICACION_STC_186_2021 }],
    fundamento,
    "aprobada",
    [evidenciaStc]
  )
  aplicarMinimos(reglaBase, [antes, superior], fundamento, "aprobada", [
    evidenciaStc,
  ])
  aplicarMinimos(
    regla88b,
    [antes, hasta],
    String(salvaguarda.observacion),
    "aprobada",
    [evidenciaStc]
  )
}

// Agrupa los borradores idénticos salvo el ejercicio.
const grupos = new Map<
  string,
  {
    contenido: Omit<BorradorAplicacion, "ejercicio">
    ejercicios: [number, ...Array<number>]
  }
>()
for (const { ejercicio, ...contenido } of borradores) {
  const clave = JSON.stringify(contenido)
  const grupo = grupos.get(clave)
  if (grupo === undefined) {
    grupos.set(clave, { contenido, ejercicios: [ejercicio] })
  } else {
    grupo.ejercicios.push(ejercicio)
  }
}
const aplicaciones: Array<Aplicacion> = [...grupos.values()].map(
  ({ contenido, ejercicios }) => {
    const ordenados = ejercicios.sort((a, b) => a - b)
    const residenciaClave =
      contenido.residencias.length === todasLasResidencias.length
        ? "todas"
        : contenido.residencias.join("+")
    const id = `${contenido.componente}/${contenido.gravamen}/${contenido.funcion}/${residenciaClave}/${ordenados[0]}-${ordenados[ordenados.length - 1]}#${corto(contenido)}`
    return { ...contenido, id: id as Aplicacion["id"], ejercicios: ordenados }
  }
)

// Toda regla leída debe estar adjudicada: una tabla sin aplicación delata una
// variante o una redacción que la ingesta no ha sabido situar.
const referenciadas = new Set<string>([
  ...aplicaciones.map((a) => a.regla),
  ...[...reglas.values()].flatMap((r) =>
    r._tag === "Minimos" && r.sustituye !== null ? [r.sustituye.regla] : []
  ),
])
const huerfanas = [...reglas.keys()].filter((id) => !referenciadas.has(id))
exigir(huerfanas.length === 0, `reglas sin aplicación: ${huerfanas.join(", ")}`)

const trabajoCatalogo = entradasTrabajoCatalogo()
const datos: CatalogoSerializado = {
  esquema: 1,
  titulo: tarifas.titulo,
  corte: tarifas.corte as FechaCivil,
  origen: {
    archivo: "tarifas-y-minimos-2012-2026.json",
    sha256: SHA256_TARIFAS as Sha256,
    custodia: {
      manifiesto: "SHA256SUMS.txt",
      sha256: SHA256_SUMAS_CUSTODIA as Sha256,
    },
  },
  ediciones: ordenarTexto(
    [...ediciones.values(), ...trabajoCatalogo.ediciones],
    (e) => e.documentoSha256
  ),
  evidencias: ordenarTexto(
    [...evidencias.values(), ...trabajoCatalogo.evidencias],
    (e) => e.id
  ),
  reglas: ordenarTexto(
    [...reglas.values(), ...trabajoCatalogo.reglas],
    (r) => r.id
  ),
  aplicaciones: ordenarTexto(
    [...aplicaciones, ...trabajoCatalogo.aplicaciones],
    (a) => a.id
  ),
}

// El catálogo se compila antes de escribirse: lo que no compila no se publica.
const catalogo = await Effect.runPromise(compilarCatalogo(datos))
const cobertura = coberturaDe(catalogo)
// Mismo formato que el resto del repositorio: diffs legibles y estables.
const opcionesFormato = await resolveConfig(SALIDA)
writeFileSync(
  SALIDA,
  await format(JSON.stringify(datos), { ...opcionesFormato, filepath: SALIDA })
)
process.stdout.write(
  `${JSON.stringify(
    {
      identidad: catalogo.identidad,
      ediciones: datos.ediciones.length,
      evidencias: datos.evidencias.length,
      reglas: datos.reglas.length,
      aplicaciones: datos.aplicaciones.length,
      sinLiteralDeFila: datos.reglas
        .filter(
          (r) =>
            r._tag === "Escala" &&
            r.segmentos.some(
              (s) =>
                s.anclaje._tag === "Publicado" && s.anclaje.literal === null
            )
        )
        .map((r) => r.id),
      cobertura: cobertura.resumen,
      pendientes: cobertura.celdas
        .filter((c) => c.pendientes.length > 0)
        .map((c) => ({
          jurisdiccion: c.jurisdiccion,
          ejercicio: c.ejercicio,
          pendientes: c.pendientes,
        })),
    },
    null,
    2
  )}\n`
)
