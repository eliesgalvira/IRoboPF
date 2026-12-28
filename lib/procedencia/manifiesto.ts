import { Result, Schema } from "effect"

import {
  aDecimal,
  analizarExpresion,
  contieneLiteralNumerico,
  decimalDesdeLiteralEspanol,
  desdeDecimal,
  evaluar,
  iguales,
  numerosDe,
  type Racional,
  redondearACentimos,
  type ReglaRedondeo,
  referenciasDe,
} from "./aritmetica"
import { canonico } from "./canonico"
import { contiene, Manifiesto, type PasoConProcedencia } from "./contrato"
import { leerJsonEstricto } from "./json-estricto"

// Un hallazgo es un fallo de verificación: con uno solo, la verificación
// falla en cerrado y no se construye ninguna ficha.
export interface Hallazgo {
  readonly codigo: string
  // «manifiesto», «documento:<sha256>», «facsimil:<id>», «pasaje:<id>»,
  // «paso:<id>» o «fichero:<ruta>».
  readonly entidad: string
  readonly detalle: string
}

export const hallazgo = (
  codigo: string,
  entidad: string,
  detalle: string
): Hallazgo => ({ codigo, entidad, detalle })

export const decodificarManifiesto = (
  texto: string
): Result.Result<Manifiesto, Hallazgo> => {
  const json = leerJsonEstricto(texto)
  if (Result.isFailure(json)) {
    const error = json.failure
    return Result.fail(
      error._tag === "ClaveDuplicada"
        ? hallazgo(
            "clave-duplicada",
            "manifiesto",
            `la clave «${error.clave}» se repite en «${error.puntero || "/"}» (posición ${error.posicion})`
          )
        : hallazgo(
            "json-no-valido",
            "manifiesto",
            `${error.motivo} (posición ${error.posicion})`
          )
    )
  }
  return Result.mapError(
    Schema.decodeUnknownResult(Manifiesto)(json.success, {
      onExcessProperty: "error",
      errors: "all",
    }),
    (issue) => hallazgo("esquema", "manifiesto", String(issue))
  )
}

// Valor exacto de cada entrada y de cada línea de un paso, o los hallazgos que
// impiden obtenerlo. La salida exacta es la última línea.
export const evaluarPaso = (
  id: string,
  paso: PasoConProcedencia,
  pasajes: Manifiesto["pasajes"]
): Result.Result<ReadonlyMap<string, Racional>, ReadonlyArray<Hallazgo>> => {
  const entidad = `paso:${id}`
  const hallazgos: Array<Hallazgo> = []
  const valores = new Map<string, Racional>(
    Object.entries(paso.entradas).map(([nombre, entrada]) => [
      nombre,
      desdeDecimal(entrada.valor),
    ])
  )
  if (paso.operacion.length === 0) {
    hallazgos.push(
      hallazgo("operacion-vacia", entidad, "el paso no tiene operación")
    )
  }
  for (const linea of paso.operacion) {
    if (hallazgos.length > 0) {
      // Las líneas siguientes dependen de la que ha fallado.
      break
    }
    if (valores.has(linea.id)) {
      hallazgos.push(
        hallazgo(
          "nombre-repetido",
          entidad,
          `«${linea.id}» ya nombra una entrada o línea`
        )
      )
      continue
    }
    const termino = analizarExpresion(linea.expresion)
    if (Result.isFailure(termino)) {
      hallazgos.push(
        hallazgo("expresion", entidad, `${linea.id}: ${termino.failure}`)
      )
      continue
    }
    for (const nombre of referenciasDe(termino.success)) {
      if (!valores.has(nombre)) {
        hallazgos.push(
          hallazgo(
            "referencia-rota",
            entidad,
            `${linea.id}: «${nombre}» no es una entrada ni una línea anterior`
          )
        )
      }
    }
    // Cada número de la expresión, atado a un literal de un pasaje.
    const numeros = numerosDe(termino.success)
    for (const numero of new Set(numeros)) {
      const constantes = linea.constantes.filter((c) => c.valor === numero)
      if (constantes.length !== 1) {
        hallazgos.push(
          hallazgo(
            "constante-sin-procedencia",
            entidad,
            `${linea.id}: el número ${numero} necesita exactamente una constante con pasaje (hay ${constantes.length})`
          )
        )
      }
    }
    for (const constante of linea.constantes) {
      if (!numeros.includes(constante.valor)) {
        hallazgos.push(
          hallazgo(
            "constante-sobrante",
            entidad,
            `${linea.id}: la constante ${constante.valor} no aparece en la expresión`
          )
        )
        continue
      }
      const pasaje = pasajes[constante.pasaje]
      const decimal = decimalDesdeLiteralEspanol(constante.literal)
      const valor = constante.valor.replace(/%$/, "")
      if (pasaje === undefined) {
        hallazgos.push(
          hallazgo(
            "referencia-rota",
            entidad,
            `${linea.id}: no existe el pasaje ${constante.pasaje}`
          )
        )
      } else if (
        decimal === null ||
        !iguales(desdeDecimal(decimal), desdeDecimal(valor))
      ) {
        hallazgos.push(
          hallazgo(
            "constante-distinta",
            entidad,
            `${linea.id}: el literal «${constante.literal}» no vale ${valor}`
          )
        )
      } else if (!contieneLiteralNumerico(pasaje.literal, constante.literal)) {
        hallazgos.push(
          hallazgo(
            "constante-fuera-del-pasaje",
            entidad,
            `${linea.id}: «${constante.literal}» no está en el literal del pasaje ${constante.pasaje}`
          )
        )
      }
    }
    if (hallazgos.length > 0) {
      continue
    }
    const resultado = evaluar(termino.success, valores)
    if (Result.isFailure(resultado)) {
      hallazgos.push(
        hallazgo("aritmetica", entidad, `${linea.id}: ${resultado.failure}`)
      )
      continue
    }
    if (!iguales(resultado.success, desdeDecimal(linea.resultado))) {
      const exacto = aDecimal(resultado.success)
      hallazgos.push(
        hallazgo(
          "resultado-distinto",
          entidad,
          `${linea.id}: ${linea.expresion} = ${Result.isSuccess(exacto) ? exacto.success : "sin expresión decimal finita"}, no ${linea.resultado}`
        )
      )
      continue
    }
    valores.set(linea.id, resultado.success)
  }
  return hallazgos.length === 0
    ? Result.succeed(valores)
    : Result.fail(hallazgos)
}

const comprobarCuantizacion = (
  id: string,
  paso: PasoConProcedencia,
  exacto: Racional,
  pasajes: Manifiesto["pasajes"]
): ReadonlyArray<Hallazgo> => {
  const entidad = `paso:${id}`
  const cuantizacion = paso.cuantizacion
  const candidatos =
    cuantizacion.estado === "pendiente"
      ? cuantizacion.candidatos
      : [{ regla: cuantizacion.regla, importe: cuantizacion.importe }]
  const hallazgos = candidatos.flatMap(({ regla, importe }) =>
    iguales(redondearACentimos(exacto, regla), desdeDecimal(importe))
      ? []
      : [
          hallazgo(
            "cuantizacion",
            entidad,
            `${importe} no es el redondeo «${regla}» del exacto`
          ),
        ]
  )
  if (cuantizacion.estado === "pendiente") {
    if (candidatos.length === 0) {
      hallazgos.push(
        hallazgo("cuantizacion", entidad, "pendiente sin candidatos")
      )
    }
    if (new Set(candidatos.map((c) => c.regla)).size !== candidatos.length) {
      hallazgos.push(
        hallazgo("cuantizacion", entidad, "regla candidata repetida")
      )
    }
  } else {
    if (cuantizacion.fundamentos.length === 0) {
      hallazgos.push(
        hallazgo("cuantizacion", entidad, "regla documentada sin pasaje")
      )
    }
    for (const { pasaje, fragmento } of cuantizacion.fundamentos) {
      const citado = pasajes[pasaje]
      if (citado === undefined) {
        hallazgos.push(
          hallazgo("referencia-rota", entidad, `no existe el pasaje ${pasaje}`)
        )
        continue
      }
      if (
        !paso.soportes.some(
          (s) => s.rol === "cuantizacion" && s.pasaje === pasaje
        )
      ) {
        hallazgos.push(
          hallazgo(
            "soporte-ausente",
            entidad,
            `el pasaje ${pasaje} fundamenta el redondeo sin soporte «cuantizacion»`
          )
        )
      }
      // El literal del pasaje es el que el verificador coteja con el original:
      // el fragmento tiene que estar en él y fijar la regla declarada.
      if (!citado.literal.includes(fragmento)) {
        hallazgos.push(
          hallazgo(
            "fragmento-fuera-del-pasaje",
            entidad,
            `«${fragmento}» no está en el literal del pasaje ${pasaje}`
          )
        )
      } else if (!fijaLaRegla(cuantizacion.regla, fragmento)) {
        hallazgos.push(
          hallazgo(
            "cuantizacion-sin-fundamento",
            entidad,
            `«${fragmento}» (pasaje ${pasaje}) no fija el redondeo «${cuantizacion.regla}»`
          )
        )
      }
    }
  }
  const fundamentos = new Set(
    cuantizacion.estado === "documentada"
      ? cuantizacion.fundamentos.map((f) => f.pasaje)
      : []
  )
  for (const soporte of paso.soportes) {
    if (soporte.rol === "cuantizacion" && !fundamentos.has(soporte.pasaje)) {
      hallazgos.push(
        hallazgo(
          "cuantizacion-sin-fundamento",
          entidad,
          `el soporte «cuantizacion» ${soporte.pasaje} no es fundamento de una cuantización documentada`
        )
      )
    }
  }
  return hallazgos
}

// Palabra que una regla de redondeo oficial no puede dejar de decir.
const REDONDEO = /redonde|c[eé]ntimo/i

// Cada regla exige que el fragmento nombre su desempate y no el contrario:
// «céntimo» a secas no elige entre las dos, y un texto que prescribe una no
// fundamenta la otra.
const DESEMPATE: Record<
  ReglaRedondeo,
  { readonly exige: RegExp; readonly excluye: RegExp }
> = {
  "mitad-alejandose-de-cero": {
    exige:
      /equidist.{0,40}(?:arriba|exceso|superior|alza|alej)|igual\s+o\s+superior|por\s+exceso|mitad.{0,40}(?:arriba|exceso|superior|alza)|(?:\b5\b|cinco).{0,40}(?:arriba|exceso|superior|siguiente)/i,
    excluye: /\bpar(?:es)?\b|bancario|hacia\s+cero|por\s+defecto|trunc/i,
  },
  "mitad-al-par": {
    exige: /al\s+par\b|cifra\s+par\b|n[uú]mero\s+par\b|redondeo\s+bancario/i,
    excluye:
      /por\s+exceso|igual\s+o\s+superior|al\s+alza|hacia\s+arriba|hacia\s+cero|por\s+defecto|trunc/i,
  },
}

// El fragmento oficial fija el redondeo y, en concreto, el desempate de la
// regla declarada.
export const fijaLaRegla = (regla: ReglaRedondeo, fragmento: string) =>
  REDONDEO.test(fragmento) &&
  DESEMPATE[regla].exige.test(fragmento) &&
  !DESEMPATE[regla].excluye.test(fragmento)

// Pasajes que un paso cita: soportes, constantes y fundamento del redondeo.
export const pasajesDelPaso = (paso: PasoConProcedencia): ReadonlySet<string> =>
  new Set([
    ...paso.soportes.map((s) => s.pasaje),
    ...paso.operacion.flatMap((l) => l.constantes.map((c) => c.pasaje)),
    ...(paso.cuantizacion.estado === "documentada"
      ? paso.cuantizacion.fundamentos.map((f) => f.pasaje)
      : []),
  ])

const duplicados = <T>(
  entradas: ReadonlyArray<readonly [string, T]>,
  clave: (valor: T) => string
) => {
  const vistos = new Map<string, string>()
  const repetidos: Array<readonly [string, string]> = []
  for (const [id, valor] of entradas) {
    const k = clave(valor)
    const previo = vistos.get(k)
    if (previo === undefined) vistos.set(k, id)
    else repetidos.push([previo, id])
  }
  return repetidos
}

// Coherencia interna del manifiesto, sin leer ningún fichero: referencias
// rotas, huérfanos, duplicados de contenido, ciclos y aritmética de los pasos.
export const comprobarCoherencia = (
  manifiesto: Manifiesto
): ReadonlyArray<Hallazgo> => {
  const hallazgos: Array<Hallazgo> = []
  const { documentos, facsimiles, pasajes, pasos } = manifiesto
  const citados = {
    documentos: new Set<string>(),
    facsimiles: new Set<string>(),
    pasajes: new Set<string>(),
  }

  for (const [id, f] of Object.entries(facsimiles)) {
    const entidad = `facsimil:${id}`
    const documento = documentos[f.documento]
    citados.documentos.add(f.documento)
    if (documento === undefined) {
      hallazgos.push(
        hallazgo(
          "referencia-rota",
          entidad,
          `no existe el documento ${f.documento}`
        )
      )
      continue
    }
    if ((f.tipo === "recorte-pdf") !== (documento.formato === "pdf")) {
      hallazgos.push(
        hallazgo(
          "formato",
          entidad,
          `un ${f.tipo} no puede salir de un ${documento.formato}`
        )
      )
    }
    if (
      f.tipo === "fragmento-xml" &&
      (f.inicio >= f.fin || f.fin > documento.bytes)
    ) {
      hallazgos.push(
        hallazgo(
          "intervalo",
          entidad,
          `[${f.inicio}, ${f.fin}) fuera de ${documento.bytes} bytes`
        )
      )
    }
  }
  for (const [a, b] of duplicados(
    Object.entries(facsimiles),
    (f) => f.sha256
  )) {
    hallazgos.push(
      hallazgo("facsimil-duplicado", `facsimil:${b}`, `mismos bytes que ${a}`)
    )
  }

  for (const [id, p] of Object.entries(pasajes)) {
    const entidad = `pasaje:${id}`
    const documento = documentos[p.documento]
    const facsimil = facsimiles[p.facsimil]
    citados.documentos.add(p.documento)
    citados.facsimiles.add(p.facsimil)
    if (documento === undefined || facsimil === undefined) {
      hallazgos.push(
        hallazgo(
          "referencia-rota",
          entidad,
          documento === undefined
            ? `no existe el documento ${p.documento}`
            : `no existe el facsímil ${p.facsimil}`
        )
      )
      continue
    }
    const l = p.localizador
    if (facsimil.documento !== p.documento || l.tipo !== documento.formato) {
      hallazgos.push(
        hallazgo(
          "formato",
          entidad,
          "facsímil, localizador y documento no casan"
        )
      )
      continue
    }
    if (l.tipo === "pdf" && facsimil.tipo === "recorte-pdf") {
      if (
        l.pagina !== facsimil.pagina ||
        !contiene(facsimil.encuadre, l.caja)
      ) {
        hallazgos.push(
          hallazgo(
            "fuera-del-facsimil",
            entidad,
            "la caja no cae dentro del encuadre del facsímil"
          )
        )
      }
    } else if (l.tipo === "xml" && facsimil.tipo === "fragmento-xml") {
      if (
        l.inicio < facsimil.inicio ||
        l.fin > facsimil.fin ||
        l.inicio >= l.fin
      ) {
        hallazgos.push(
          hallazgo(
            "fuera-del-facsimil",
            entidad,
            "el intervalo no cae dentro del fragmento"
          )
        )
      }
    }
  }
  for (const [a, b] of duplicados(Object.entries(pasajes), (p) =>
    canonico({ documento: p.documento, localizador: p.localizador })
  )) {
    hallazgos.push(
      hallazgo(
        "pasaje-duplicado",
        `pasaje:${b}`,
        `mismo documento y localizador que ${a}`
      )
    )
  }

  // Exacto de cada paso que se puede evaluar; los demás ya dan hallazgos.
  const evaluados = new Map(
    Object.entries(pasos).map(([id, paso]) => [
      id,
      evaluarPaso(id, paso, pasajes),
    ])
  )
  const exactoDe = (id: string) => {
    const valores = evaluados.get(id)
    const ultima = pasos[id]?.operacion.at(-1)
    return valores === undefined ||
      Result.isFailure(valores) ||
      ultima === undefined
      ? undefined
      : valores.success.get(ultima.id)
  }

  for (const [id, paso] of Object.entries(pasos)) {
    const entidad = `paso:${id}`
    for (const pasaje of pasajesDelPaso(paso)) {
      citados.pasajes.add(pasaje)
      const citado = pasajes[pasaje]
      if (citado === undefined) {
        hallazgos.push(
          hallazgo("referencia-rota", entidad, `no existe el pasaje ${pasaje}`)
        )
      } else if (
        citado.localizador.tipo === "xml" &&
        citado.localizador.vigenteEn !== paso.devengo
      ) {
        // La redacción citada es la vigente en el devengo del paso, no otra.
        hallazgos.push(
          hallazgo(
            "vigencia-ajena-al-devengo",
            entidad,
            `el pasaje ${pasaje} se cita vigente el ${citado.localizador.vigenteEn}; el paso se devenga el ${paso.devengo}`
          )
        )
      }
    }
    if (!paso.soportes.some((s) => s.rol === "definicion")) {
      hallazgos.push(
        hallazgo(
          "soporte-ausente",
          entidad,
          "ningún pasaje define lo que el paso calcula"
        )
      )
    }
    for (const [a, b] of duplicados(
      paso.soportes.map((s, i) => [String(i), s] as const),
      (s) => `${s.rol}|${s.pasaje}`
    )) {
      hallazgos.push(
        hallazgo(
          "soporte-duplicado",
          entidad,
          `los soportes ${a} y ${b} repiten rol y pasaje`
        )
      )
    }
    for (const [nombre, entrada] of Object.entries(paso.entradas)) {
      if (entrada.origen.tipo === "paso") {
        hallazgos.push(
          ...comprobarEntradaDePaso(
            entidad,
            nombre,
            entrada.valor,
            entrada.origen,
            pasos[entrada.origen.paso],
            exactoDe(entrada.origen.paso)
          )
        )
      }
    }
    const valores = evaluados.get(id)!
    if (Result.isFailure(valores)) {
      hallazgos.push(...valores.failure)
      continue
    }
    const exacto = exactoDe(id)
    if (exacto !== undefined) {
      hallazgos.push(...comprobarCuantizacion(id, paso, exacto, pasajes))
    }
  }
  for (const [a, b] of duplicados(
    Object.entries(pasos),
    (p) => `${p.entidad}|${p.supuesto.id}`
  )) {
    hallazgos.push(
      hallazgo(
        "paso-duplicado",
        `paso:${b}`,
        `misma entidad y supuesto que ${a}`
      )
    )
  }
  hallazgos.push(...ciclos(pasos))

  for (const sha of Object.keys(documentos)) {
    if (!citados.documentos.has(sha)) {
      hallazgos.push(
        hallazgo(
          "huerfano",
          `documento:${sha}`,
          "ningún pasaje ni facsímil lo cita"
        )
      )
    }
  }
  for (const id of Object.keys(facsimiles)) {
    if (!citados.facsimiles.has(id)) {
      hallazgos.push(
        hallazgo("huerfano", `facsimil:${id}`, "ningún pasaje lo usa")
      )
    }
  }
  for (const id of Object.keys(pasajes)) {
    if (!citados.pasajes.has(id)) {
      hallazgos.push(
        hallazgo("huerfano", `pasaje:${id}`, "ningún paso lo cita")
      )
    }
  }
  return hallazgos
}

// Una entrada tomada de otro paso vale exactamente la salida que consume: el
// exacto de su última línea o el importe de una cuantización documentada (una
// pendiente no tiene importe que consumir).
const comprobarEntradaDePaso = (
  entidad: string,
  nombre: string,
  valor: string,
  origen: { readonly paso: string; readonly salida: "exacto" | "cuantizado" },
  previo: PasoConProcedencia | undefined,
  exactoPrevio: Racional | undefined
): ReadonlyArray<Hallazgo> => {
  if (previo === undefined) {
    return [
      hallazgo(
        "referencia-rota",
        entidad,
        `${nombre}: no existe el paso ${origen.paso}`
      ),
    ]
  }
  const cuantizacion = previo.cuantizacion
  if (origen.salida === "cuantizado" && cuantizacion.estado !== "documentada") {
    return [
      hallazgo(
        "salida-pendiente",
        entidad,
        `${nombre}: el paso ${origen.paso} no tiene importe cuantizado (redondeo pendiente)`
      ),
    ]
  }
  const salida =
    cuantizacion.estado === "documentada" && origen.salida === "cuantizado"
      ? desdeDecimal(cuantizacion.importe)
      : exactoPrevio
  if (salida === undefined) {
    return [
      hallazgo(
        "entrada-sin-salida",
        entidad,
        `${nombre}: el paso ${origen.paso} no produce un exacto`
      ),
    ]
  }
  if (!iguales(desdeDecimal(valor), salida)) {
    const esperado = aDecimal(salida)
    return [
      hallazgo(
        "entrada-distinta",
        entidad,
        `${nombre} = ${valor}, pero la salida «${origen.salida}» del paso ${origen.paso} es ${Result.isSuccess(esperado) ? esperado.success : "sin expresión decimal finita"}`
      ),
    ]
  }
  return []
}

// Un paso no puede depender, por sus entradas, de sí mismo.
const ciclos = (pasos: Manifiesto["pasos"]): ReadonlyArray<Hallazgo> => {
  const dependencias = (id: string) =>
    Object.values(pasos[id]?.entradas ?? {}).flatMap((e) =>
      e.origen.tipo === "paso" ? [e.origen.paso] : []
    )
  const estado = new Map<string, "visitando" | "hecho">()
  const hallazgos: Array<Hallazgo> = []
  const visitar = (id: string, camino: ReadonlyArray<string>) => {
    if (estado.get(id) === "hecho") return
    if (estado.get(id) === "visitando") {
      hallazgos.push(
        hallazgo("ciclo", `paso:${id}`, [...camino, id].join(" → "))
      )
      return
    }
    estado.set(id, "visitando")
    for (const siguiente of dependencias(id))
      visitar(siguiente, [...camino, id])
    estado.set(id, "hecho")
  }
  for (const id of Object.keys(pasos)) visitar(id, [])
  return hallazgos
}
