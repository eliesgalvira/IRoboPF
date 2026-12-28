import { Context, Effect, Option, Result } from "effect"

import { canonico, huellaCanonica, type ValorJson } from "./canonico"
import { type Facsimil, type Manifiesto, rutaDeFacsimil } from "./contrato"
import { renderizarRecorte } from "./facsimil-pdf"
import { leerCaja, leerPaginaPdf, versionPdfjs } from "./lectura-pdf"
import {
  leerFragmentoXml,
  versionesDelBloque,
  versionVigenteEn,
} from "./lectura-xml"
import {
  comprobarCoherencia,
  decodificarManifiesto,
  type Hallazgo,
  hallazgo,
  pasajesDelPaso,
} from "./manifiesto"
import { sha256, type Sha256 } from "./sha256"

// Lo que el verificador lee: los artefactos sellados en lib/procedencia, el
// almacén de originales direccionado por SHA-256 y el binario del renderizador.
// Un fichero que falta es `None`; cualquier otro fallo de E/S es un defecto y
// aborta la verificación (falla en cerrado).
export interface Fuentes {
  // Ruta relativa a lib/procedencia: «manifiesto.json», «facsimiles/…».
  readonly leerArtefacto: (
    ruta: string
  ) => Effect.Effect<Option.Option<Uint8Array>>
  readonly listarDirectorio: (
    ruta: string
  ) => Effect.Effect<ReadonlyArray<string>>
  // `None` si no hay almacén o el original no está en él.
  readonly leerOriginal: (
    sha: Sha256
  ) => Effect.Effect<Option.Option<Uint8Array>>
  readonly hayAlmacen: boolean
  readonly leerRenderizador: Effect.Effect<Uint8Array>
}

export class FuentesDeVerificacion extends Context.Service<
  FuentesDeVerificacion,
  Fuentes
>()("irobopf/lib/procedencia/verificador/FuentesDeVerificacion") {}

export type Verificacion = "verificado" | "pendiente" | "incompleto"

const peor = (estados: ReadonlyArray<Verificacion>): Verificacion =>
  estados.includes("incompleto")
    ? "incompleto"
    : estados.includes("pendiente")
      ? "pendiente"
      : "verificado"

export interface Informe {
  // «completo»: con los originales, que se recotejan byte a byte; «sellado»:
  // sin ellos, sólo los artefactos del repositorio (todo queda incompleto).
  readonly modo: "completo" | "sellado"
  readonly manifiesto: Manifiesto | null
  readonly hallazgos: ReadonlyArray<Hallazgo>
  readonly documentos: Readonly<Record<string, Verificacion>>
  readonly facsimiles: Readonly<Record<string, Verificacion>>
  readonly pasajes: Readonly<Record<string, Verificacion>>
  readonly pasos: Readonly<Record<string, Verificacion>>
  // Huella Merkle de cada paso: la identidad de su ficha.
  readonly huellas: Readonly<Record<string, Sha256>>
}

const RUTA_MANIFIESTO = "manifiesto.json"
const utf8 = new TextDecoder("utf-8", { fatal: true })
const decodificarUtf8 = (bytes: Uint8Array): Result.Result<string, string> => {
  try {
    return Result.succeed(utf8.decode(bytes))
  } catch {
    return Result.fail("no es UTF-8 válido")
  }
}

const aJson = (valor: unknown): ValorJson => valor as ValorJson

// Pasos en orden de dependencias (cada uno después de los que le dan
// entradas). Un paso dentro de un ciclo queda fuera: el ciclo ya es un hallazgo.
const ordenDePasos = (manifiesto: Manifiesto): ReadonlyArray<string> => {
  const orden: Array<string> = []
  const estado = new Map<string, "visitando" | "hecho" | "ciclo">()
  const visitar = (id: string): boolean => {
    const actual = estado.get(id)
    if (actual === "hecho") return true
    if (actual !== undefined) return false
    const paso = manifiesto.pasos[id]
    if (paso === undefined) return false
    estado.set(id, "visitando")
    const previos = Object.values(paso.entradas).flatMap((e) =>
      e.origen.tipo === "paso" ? [e.origen.paso] : []
    )
    const completos = previos.map(visitar).every(Boolean)
    estado.set(id, completos ? "hecho" : "ciclo")
    if (completos) orden.push(id)
    return completos
  }
  for (const id of Object.keys(manifiesto.pasos)) visitar(id)
  return orden
}

// Huella de un paso: SHA-256 del JSON canónico de su cierre (el paso, cada
// pasaje que cita con su documento y su facsímil, y la huella de cada paso del
// que toma entradas). Cambiar un byte de cualquier original, recorte, literal o
// localizador cambia la huella y, con ella, la ruta de la ficha.
export const huellasDePasos = Effect.fn("procedencia.huellasDePasos")(
  function* (manifiesto: Manifiesto) {
    const huellas: Record<string, Sha256> = {}
    for (const id of ordenDePasos(manifiesto)) {
      const paso = manifiesto.pasos[id]!
      const previos = Object.fromEntries(
        Object.values(paso.entradas).flatMap((e) =>
          e.origen.tipo === "paso"
            ? [[e.origen.paso, huellas[e.origen.paso] ?? null]]
            : []
        )
      )
      const pasajes = Object.fromEntries(
        [...pasajesDelPaso(paso)].sort().map((idPasaje) => {
          const pasaje = manifiesto.pasajes[idPasaje]
          return [
            idPasaje,
            pasaje === undefined
              ? null
              : {
                  pasaje: aJson(pasaje),
                  documento: aJson({
                    sha256: pasaje.documento,
                    ...manifiesto.documentos[pasaje.documento],
                  }),
                  facsimil: aJson(
                    manifiesto.facsimiles[pasaje.facsimil] ?? null
                  ),
                },
          ]
        })
      )
      huellas[id] = yield* huellaCanonica({
        paso: aJson(paso),
        pasajes,
        previos,
      })
    }
    return huellas
  }
)

const comprobarFicheroSellado = Effect.fn(
  "procedencia.comprobarFicheroSellado"
)(function* (fuentes: Fuentes, id: string, facsimil: Facsimil) {
  const ruta = rutaDeFacsimil(facsimil)
  const fichero = yield* fuentes.leerArtefacto(ruta)
  if (Option.isNone(fichero)) {
    return [hallazgo("fichero-ausente", `facsimil:${id}`, `falta ${ruta}`)]
  }
  const huella = yield* sha256(fichero.value)
  const hallazgos: Array<Hallazgo> = []
  if (huella !== facsimil.sha256) {
    hallazgos.push(
      hallazgo(
        "huella-distinta",
        `facsimil:${id}`,
        `${ruta} tiene SHA-256 ${huella}`
      )
    )
  }
  if (
    facsimil.tipo === "recorte-pdf" &&
    fichero.value.length !== facsimil.bytes
  ) {
    hallazgos.push(
      hallazgo(
        "tamano-distinto",
        `facsimil:${id}`,
        `${ruta} mide ${fichero.value.length} bytes`
      )
    )
  }
  return hallazgos
})

// Estado de cada paso: el peor de sus pasajes, de los pasos de los que toma
// entradas y de su cuantización (pendiente si el redondeo no está documentado).
export const estadosDePasos = (
  manifiesto: Manifiesto,
  pasajes: Readonly<Record<string, Verificacion>>
): Record<string, Verificacion> => {
  const pasos: Record<string, Verificacion> = {}
  const estadoPaso = (
    id: string,
    camino: ReadonlySet<string>
  ): Verificacion => {
    const ya = pasos[id]
    const paso = manifiesto.pasos[id]
    if (ya !== undefined) return ya
    if (paso === undefined || camino.has(id)) return "incompleto"
    const estado = peor([
      ...[...pasajesDelPaso(paso)].map((p) => pasajes[p] ?? "incompleto"),
      ...Object.values(paso.entradas).flatMap((e) =>
        e.origen.tipo === "paso"
          ? [estadoPaso(e.origen.paso, new Set([...camino, id]))]
          : []
      ),
      paso.cuantizacion.estado === "pendiente" ? "pendiente" : "verificado",
    ])
    pasos[id] = estado
    return estado
  }
  for (const id of Object.keys(manifiesto.pasos)) estadoPaso(id, new Set())
  return pasos
}

const completar = (
  claves: ReadonlyArray<string>,
  estados: Readonly<Record<string, Verificacion>>
) => Object.fromEntries(claves.map((k) => [k, estados[k] ?? "incompleto"]))

// Informe que daría la verificación completa si cada original del almacén
// fuera el sellado: todo documento, facsímil y pasaje verificado. Es lo que
// dice una ficha sellada (sólo se sella tras una verificación completa sin
// hallazgos) y contra lo que se coteja, byte a byte, cuando no hay originales.
export const informeSellado = (informe: Informe): Informe => {
  const manifiesto = informe.manifiesto
  if (informe.modo === "completo" || manifiesto === null) return informe
  const todos = (claves: ReadonlyArray<string>) =>
    Object.fromEntries(claves.map((k) => [k, "verificado" as const]))
  const pasajes = todos(Object.keys(manifiesto.pasajes))
  return {
    ...informe,
    modo: "completo",
    documentos: todos(Object.keys(manifiesto.documentos)),
    facsimiles: todos(Object.keys(manifiesto.facsimiles)),
    pasajes,
    pasos: estadosDePasos(manifiesto, pasajes),
  }
}

export const verificar = Effect.fn("procedencia.verificar")(function* () {
  const fuentes = yield* FuentesDeVerificacion
  const modo = fuentes.hayAlmacen ? "completo" : "sellado"
  const vacio: Omit<Informe, "hallazgos"> = {
    modo,
    manifiesto: null,
    documentos: {},
    facsimiles: {},
    pasajes: {},
    pasos: {},
    huellas: {},
  }

  const bytesManifiesto = yield* fuentes.leerArtefacto(RUTA_MANIFIESTO)
  if (Option.isNone(bytesManifiesto)) {
    return {
      ...vacio,
      hallazgos: [
        hallazgo("fichero-ausente", "manifiesto", `falta ${RUTA_MANIFIESTO}`),
      ],
    } satisfies Informe
  }
  const texto = decodificarUtf8(bytesManifiesto.value)
  if (Result.isFailure(texto)) {
    return {
      ...vacio,
      hallazgos: [hallazgo("json-no-valido", "manifiesto", texto.failure)],
    } satisfies Informe
  }
  const decodificado = decodificarManifiesto(texto.success)
  if (Result.isFailure(decodificado)) {
    return { ...vacio, hallazgos: [decodificado.failure] } satisfies Informe
  }
  const manifiesto = decodificado.success
  const hallazgos: Array<Hallazgo> = [...comprobarCoherencia(manifiesto)]

  // Artefactos sellados: cada facsímil declarado está y es el que se selló, y
  // en facsimiles/ no hay nada más.
  for (const [id, facsimil] of Object.entries(manifiesto.facsimiles)) {
    hallazgos.push(...(yield* comprobarFicheroSellado(fuentes, id, facsimil)))
  }
  const declarados = new Set(
    Object.values(manifiesto.facsimiles).map((f) =>
      rutaDeFacsimil(f).slice("facsimiles/".length)
    )
  )
  for (const nombre of yield* fuentes.listarDirectorio("facsimiles")) {
    if (!declarados.has(nombre)) {
      hallazgos.push(
        hallazgo(
          "fichero-huerfano",
          `fichero:facsimiles/${nombre}`,
          "ningún facsímil del manifiesto lo declara"
        )
      )
    }
  }

  const documentos: Record<string, Verificacion> = {}
  const facsimiles: Record<string, Verificacion> = {}
  const pasajes: Record<string, Verificacion> = {}
  const originales = new Map<string, Uint8Array>()

  if (modo === "completo") {
    const { lecturaPdf, renderizadoPdf } = manifiesto.herramientas
    const version = yield* versionPdfjs.pipe(Effect.orDie)
    if (version !== lecturaPdf.version) {
      hallazgos.push(
        hallazgo(
          "herramienta-distinta",
          "manifiesto",
          `pdf.js ${version} instalado; el manifiesto fija ${lecturaPdf.version}`
        )
      )
    }
    const wasm = yield* fuentes.leerRenderizador
    const huellaWasm = yield* sha256(wasm)
    if (huellaWasm !== renderizadoPdf.wasmSha256) {
      hallazgos.push(
        hallazgo(
          "herramienta-distinta",
          "manifiesto",
          `pdfium.wasm instalado con SHA-256 ${huellaWasm}`
        )
      )
    }

    for (const [sha, documento] of Object.entries(manifiesto.documentos)) {
      const original = yield* fuentes.leerOriginal(sha as Sha256)
      if (Option.isNone(original)) {
        hallazgos.push(
          hallazgo(
            "original-ausente",
            `documento:${sha}`,
            `no está en el almacén (${documento.url})`
          )
        )
        continue
      }
      const huella = yield* sha256(original.value)
      if (huella !== sha || original.value.length !== documento.bytes) {
        hallazgos.push(
          hallazgo(
            "huella-distinta",
            `documento:${sha}`,
            `el almacén devuelve ${original.value.length} bytes con SHA-256 ${huella}`
          )
        )
        continue
      }
      originales.set(sha, original.value)
      documentos[sha] = "verificado"
    }

    // Facsímiles: se vuelven a derivar de los originales y deben dar los mismos bytes.
    for (const [id, facsimil] of Object.entries(manifiesto.facsimiles)) {
      const original = originales.get(facsimil.documento)
      if (original === undefined) continue
      const derivado =
        facsimil.tipo === "recorte-pdf"
          ? yield* renderizarRecorte(
              wasm,
              original,
              facsimil.pagina,
              facsimil.encuadre,
              facsimil.escala
            ).pipe(
              Effect.map((r) => Result.succeed(r.png)),
              Effect.catchTag("RenderizadoFallido", (e) =>
                Effect.succeed(Result.fail(e.motivo))
              )
            )
          : facsimil.fin <= original.length
            ? Result.succeed(original.slice(facsimil.inicio, facsimil.fin))
            : Result.fail("el intervalo excede el original")
      if (Result.isFailure(derivado)) {
        hallazgos.push(
          hallazgo(
            "facsimil-no-reproducible",
            `facsimil:${id}`,
            derivado.failure
          )
        )
        continue
      }
      const huella = yield* sha256(derivado.success)
      if (huella !== facsimil.sha256) {
        hallazgos.push(
          hallazgo(
            "facsimil-no-reproducible",
            `facsimil:${id}`,
            `derivado de nuevo da SHA-256 ${huella}`
          )
        )
        continue
      }
      facsimiles[id] = "verificado"
    }
  }

  // Pasajes: el literal se vuelve a leer del original (o, sin él, del fragmento
  // XML sellado, que son bytes oficiales con huella).
  for (const [id, pasaje] of Object.entries(manifiesto.pasajes)) {
    const entidad = `pasaje:${id}`
    const l = pasaje.localizador
    const facsimil = manifiesto.facsimiles[pasaje.facsimil]
    const original = originales.get(pasaje.documento)
    if (l.tipo === "pdf") {
      if (original === undefined) continue
      const pagina = yield* leerPaginaPdf(original, l.pagina).pipe(
        Effect.map(Result.succeed),
        Effect.catchTag("PdfIlegible", (e) =>
          Effect.succeed(Result.fail(e.motivo))
        )
      )
      if (Result.isFailure(pagina)) {
        hallazgos.push(hallazgo("pdf-ilegible", entidad, pagina.failure))
        continue
      }
      const { rotacion, origen, elementos } = pagina.success
      if (rotacion !== 0 || origen[0] !== 0 || origen[1] !== 0) {
        hallazgos.push(
          hallazgo(
            "geometria-no-admitida",
            entidad,
            `página girada ${rotacion}° u origen de CropBox ${origen.join(",")}`
          )
        )
        continue
      }
      const { literal, girados } = leerCaja(elementos, l.caja)
      if (girados > 0) {
        hallazgos.push(
          hallazgo(
            "geometria-no-admitida",
            entidad,
            `${girados} fragmentos de texto girados en la caja`
          )
        )
        continue
      }
      if (literal !== pasaje.literal) {
        hallazgos.push(
          hallazgo("literal-distinto", entidad, `el original dice «${literal}»`)
        )
        continue
      }
    } else {
      // Sin original, el fragmento sellado (verificado por huella) contiene el
      // intervalo: se lee de él con los desplazamientos relativos.
      let bytes: Uint8Array | undefined = original
      let desplazamiento = 0
      if (bytes === undefined && facsimil?.tipo === "fragmento-xml") {
        const fragmento = yield* fuentes.leerArtefacto(rutaDeFacsimil(facsimil))
        if (
          Option.isSome(fragmento) &&
          (yield* sha256(fragmento.value)) === facsimil.sha256
        ) {
          bytes = fragmento.value
          desplazamiento = facsimil.inicio
        }
      }
      if (bytes === undefined) continue
      const literal = leerFragmentoXml(
        bytes,
        l.inicio - desplazamiento,
        l.fin - desplazamiento
      )
      if (Result.isFailure(literal)) {
        hallazgos.push(hallazgo("xml-no-admitido", entidad, literal.failure))
        continue
      }
      if (literal.success !== pasaje.literal) {
        hallazgos.push(
          hallazgo(
            "literal-distinto",
            entidad,
            `el original dice «${literal.success}»`
          )
        )
        continue
      }
      if (original === undefined) continue
      const versiones = versionesDelBloque(original)
      if (Result.isFailure(versiones)) {
        hallazgos.push(hallazgo("xml-no-admitido", entidad, versiones.failure))
        continue
      }
      const contenedora = versiones.success.find(
        (v) => v.inicio <= l.inicio && l.fin <= v.fin
      )
      const vigente = versionVigenteEn(versiones.success, l.vigenteEn)
      if (Result.isFailure(vigente)) {
        hallazgos.push(hallazgo("vigencia", entidad, vigente.failure))
        continue
      }
      const declarada = l.version
      if (
        contenedora === undefined ||
        contenedora !== vigente.success ||
        contenedora.idNorma !== declarada.idNorma ||
        contenedora.fechaPublicacion !== declarada.fechaPublicacion ||
        contenedora.fechaVigencia !== declarada.fechaVigencia
      ) {
        hallazgos.push(
          hallazgo(
            "vigencia",
            entidad,
            `la redacción vigente el ${l.vigenteEn} es ${vigente.success.idNorma} (vigencia ${vigente.success.fechaVigencia}); el intervalo cae en ${contenedora?.idNorma ?? "ninguna"}`
          )
        )
        continue
      }
    }
    if (
      original !== undefined &&
      documentos[pasaje.documento] === "verificado" &&
      facsimiles[pasaje.facsimil] === "verificado"
    ) {
      pasajes[id] = "verificado"
    }
  }

  const huellas = yield* huellasDePasos(manifiesto)
  const pasos = estadosDePasos(manifiesto, pasajes)

  return {
    modo,
    manifiesto,
    hallazgos: [
      ...new Map(hallazgos.map((h) => [canonico(aJson(h)), h])).values(),
    ],
    documentos: completar(Object.keys(manifiesto.documentos), documentos),
    facsimiles: completar(Object.keys(manifiesto.facsimiles), facsimiles),
    pasajes: completar(Object.keys(manifiesto.pasajes), pasajes),
    pasos,
    huellas,
  } satisfies Informe
})
