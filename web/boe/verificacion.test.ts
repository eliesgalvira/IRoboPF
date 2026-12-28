// Las pruebas leen el facsímil sellado del disco y sustituyen el fetch del navegador por
// promesas a mano: lo que se prueba es la frontera con la API web y la de callbacks.
// @effect-diagnostics effect/nodeBuiltinImport:off
// @effect-diagnostics effect/newPromise:off
// @effect-diagnostics effect/asyncFunction:off
// @effect-diagnostics effect/globalTimers:off
/**
 * La comprobación de la hoja del BOE: la huella de un facsímil sellado
 * coincide y la de uno alterado no, y cerrar o cambiar de cita a mitad de una
 * comprobación aborta la descarga sin rechazos sueltos ni resultados viejos.
 */
import { readFileSync } from "node:fs"
import { resolve } from "node:path"

import { Effect, Exit } from "effect"
import { FetchHttpClient } from "effect/unstable/http"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { obtenerPasajeLegal } from "@/lib/procedencia/consulta-pura"

import { comprobarBytes, comprobarUrl, lanzar } from "./verificacion"

const facsimil = obtenerPasajeLegal("boe-a-2006-20764.a52.1b")!.facsimil!
const bytes = () => {
  // Vitest corre desde la raíz del repositorio.
  const b = readFileSync(resolve("lib/procedencia", facsimil.fichero))
  return b.buffer.slice(
    b.byteOffset,
    b.byteOffset + b.byteLength
  ) as ArrayBuffer
}

/** Un fetch que no responde hasta que lo abortan. */
const colgado = () => {
  const senales: Array<AbortSignal> = []
  const fetch = ((_url: RequestInfo | URL, init?: RequestInit) =>
    new Promise<Response>((_, rechazar) => {
      const senal = init!.signal!
      senales.push(senal)
      senal.addEventListener("abort", () => rechazar(senal.reason))
    })) as typeof globalThis.fetch
  return { fetch, senales }
}

const sirve = (contenido: ArrayBuffer) =>
  (async () => new Response(contenido)) as unknown as typeof globalThis.fetch

const con = (fetch: typeof globalThis.fetch) =>
  comprobarUrl("https://espejo.example/facsimil", facsimil.sha256).pipe(
    Effect.provideService(FetchHttpClient.Fetch, fetch)
  )

const sueltos: Array<unknown> = []
const anotar = (motivo: unknown) => void sueltos.push(motivo)
beforeEach(() => {
  sueltos.length = 0
  process.on("unhandledRejection", anotar)
})
afterEach(() => void process.off("unhandledRejection", anotar))

const pausa = () => new Promise((r) => setTimeout(r, 30))

describe("huella SHA-256 del facsímil", () => {
  it("los bytes sellados coinciden con el manifiesto", async () => {
    const c = await Effect.runPromise(comprobarBytes(bytes(), facsimil.sha256))
    expect(c).toMatchObject({ coincide: true, calculada: facsimil.sha256 })
  })

  it("un solo byte cambiado ya no coincide, y se ve la huella calculada", async () => {
    const alterado = new Uint8Array(bytes().slice(0))
    alterado[100] = alterado[100]! ^ 1
    const c = await Effect.runPromise(
      comprobarBytes(alterado.buffer, facsimil.sha256)
    )
    expect(c.coincide).toBe(false)
    expect(c.calculada).toMatch(/^[0-9a-f]{64}$/)
    expect(c.calculada).not.toBe(facsimil.sha256)
  })
})

describe("petición al espejo de originales", () => {
  it("no añade cabeceras, que exigirían una consulta CORS previa", async () => {
    const cabeceras: Array<HeadersInit | undefined> = []
    const fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      cabeceras.push(init?.headers)
      return new Response(bytes())
    }) as unknown as typeof globalThis.fetch
    const salidas: Array<Exit.Exit<{ coincide: boolean }, unknown>> = []
    lanzar(con(fetch), (s) => salidas.push(s))
    await vi.waitFor(() => expect(salidas).toHaveLength(1))
    expect(Exit.isSuccess(salidas[0]!) && salidas[0].value.coincide).toBe(true)
    expect(cabeceras.map((h) => [...new Headers(h).keys()])).toEqual([[]])
  })
})

describe("cerrar o cambiar de cita a mitad", () => {
  it("cerrar aborta la descarga y no entrega nada", async () => {
    const { fetch, senales } = colgado()
    const entregas: Array<unknown> = []
    const cancelar = lanzar(con(fetch), (s) => entregas.push(s))
    await vi.waitFor(() => expect(senales).toHaveLength(1))
    cancelar()
    cancelar()
    await pausa()
    expect(senales[0]!.aborted).toBe(true)
    expect(entregas).toEqual([])
    expect(sueltos).toEqual([])
  })

  it("cambiar de cita: sólo llega el resultado de la nueva", async () => {
    const lenta = colgado()
    const entregas: Array<string> = []
    const cancelarA = lanzar(con(lenta.fetch), () => entregas.push("A"))
    await vi.waitFor(() => expect(lenta.senales).toHaveLength(1))
    cancelarA()
    const salidas: Array<Exit.Exit<{ coincide: boolean }, unknown>> = []
    lanzar(con(sirve(bytes())), (s) => {
      entregas.push("B")
      salidas.push(s)
    })
    await vi.waitFor(() => expect(entregas).toEqual(["B"]))
    await pausa()
    expect(entregas).toEqual(["B"])
    expect(Exit.isSuccess(salidas[0]!) && salidas[0].value.coincide).toBe(true)
    expect(sueltos).toEqual([])
  })

  it("cerrar con la huella ya calculándose tampoco entrega un resultado viejo", async () => {
    const entregas: Array<unknown> = []
    const cancelar = lanzar(con(sirve(bytes())), (s) => entregas.push(s))
    await Promise.resolve()
    cancelar()
    await pausa()
    expect(entregas).toEqual([])
    expect(sueltos).toEqual([])
  })
})
