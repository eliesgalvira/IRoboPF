/**
 * Comprobar en el navegador que unos bytes son los sellados: SHA-256 con Web
 * Crypto frente a la huella del manifiesto. Los bytes llegan de un facsímil
 * del sitio, del espejo de originales o de un fichero que el usuario abre.
 *
 * Toda comprobación es interrumpible: cerrar la hoja o cambiar de cita a
 * mitad corta la descarga (`AbortSignal`) y el resultado ya no se entrega.
 */
import { Data, Effect, Exit } from "effect"
import {
  FetchHttpClient,
  HttpClient,
  HttpClientResponse,
} from "effect/unstable/http"

export class FalloDeComprobacion extends Data.TaggedError(
  "FalloDeComprobacion"
)<{
  readonly paso: "descarga" | "lectura" | "huella"
  readonly detalle: string
}> {}

export interface Comprobacion {
  readonly coincide: boolean
  readonly calculada: string
  readonly esperada: string
  readonly bytes: number
}

const hex = (huella: ArrayBuffer) =>
  Array.from(new Uint8Array(huella), (b) =>
    b.toString(16).padStart(2, "0")
  ).join("")

const detalleDe = (error: unknown) =>
  error instanceof Error ? error.message : String(error)

export const huellaSha256 = (bytes: ArrayBuffer) =>
  Effect.tryPromise({
    try: () => crypto.subtle.digest("SHA-256", bytes),
    catch: (error) =>
      new FalloDeComprobacion({ paso: "huella", detalle: detalleDe(error) }),
  }).pipe(Effect.map(hex))

export const comprobarBytes = Effect.fn("boe.comprobarBytes")(function* (
  bytes: ArrayBuffer,
  esperada: string
) {
  const calculada = yield* huellaSha256(bytes)
  return {
    coincide: calculada === esperada.toLowerCase(),
    calculada,
    esperada,
    bytes: bytes.byteLength,
  } satisfies Comprobacion
})

/**
 * Descarga los bytes de una URL con el `fetch` del navegador. La
 * interrupción aborta la petición. Sin cabeceras de traza: con ellas el
 * navegador consulta antes al espejo si las admite, y uno estático no lo hace.
 */
export const descargar = (url: string) =>
  HttpClient.get(url).pipe(
    Effect.flatMap(HttpClientResponse.filterStatusOk),
    Effect.flatMap((respuesta) => respuesta.arrayBuffer),
    Effect.provideService(HttpClient.TracerPropagationEnabled, false),
    Effect.mapError(
      (error) =>
        new FalloDeComprobacion({ paso: "descarga", detalle: error.message })
    )
  )

/** Descarga y comprueba; devuelve también los bytes, para pintar justo esos. */
export const comprobarUrl = Effect.fn("boe.comprobarUrl")(function* (
  url: string,
  esperada: string
) {
  const contenido = yield* descargar(url)
  const comprobacion = yield* comprobarBytes(contenido, esperada)
  return { ...comprobacion, contenido }
})

export const comprobarFichero = Effect.fn("boe.comprobarFichero")(function* (
  fichero: Blob,
  esperada: string
) {
  const contenido = yield* Effect.tryPromise({
    try: () => fichero.arrayBuffer(),
    catch: (error) =>
      new FalloDeComprobacion({ paso: "lectura", detalle: detalleDe(error) }),
  })
  return yield* comprobarBytes(contenido, esperada)
})

/**
 * Ejecuta una comprobación y devuelve cómo cancelarla. Cancelada, `alTerminar`
 * no se llama nunca: ni con el resultado ni con la interrupción.
 */
export const lanzar = <A, E>(
  efecto: Effect.Effect<A, E, HttpClient.HttpClient>,
  alTerminar: (salida: Exit.Exit<A, E>) => void
): (() => void) => {
  let vigente = true
  // Punto de entrada: cada comprobación corre aquí con el fetch del navegador.
  // @effect-diagnostics-next-line effect/strictEffectProvide:off
  const conFetch = Effect.provide(efecto, FetchHttpClient.layer)
  const interrumpir = Effect.runCallback(conFetch, {
    onExit: (salida) => {
      if (vigente) alTerminar(salida)
    },
  })
  return () => {
    if (!vigente) return
    vigente = false
    interrumpir()
  }
}
