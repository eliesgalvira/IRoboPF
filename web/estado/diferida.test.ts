// Prueba de Solid sin Effect: las promesas hacen de liquidaciones que responden fuera de orden.
// @effect-diagnostics effect/asyncFunction:off
// @effect-diagnostics effect/newPromise:off
// @effect-diagnostics effect/globalTimers:off
/**
 * Gana la última liquidación: con peticiones que responden fuera de orden,
 * la hoja nunca pinta una respuesta más vieja que la que ya pintó. Y una
 * liquidación en marcha no retiene el resto de la página: elegir otra fila
 * se ve al momento, con las cifras de la última respuesta.
 */
import { createEffect, createRoot, createSignal, flush } from "solid-js"
import { expect, it } from "vitest"

import { diferida } from "./diferida"

const vuelta = () => new Promise<void>((r) => setTimeout(r, 0))

it("gana la última liquidación y no retiene la selección mientras liquida", async () => {
  const pendientes = new Map<number, (valor: string) => void>()
  const pintadas: Array<string> = []
  const { pedir, elegir, cerrar } = createRoot((dispose) => {
    const [pedido, setPedido] = createSignal(1)
    const [seleccion, setSeleccion] = createSignal("0595")
    const respuesta = diferida(
      pedido,
      (n) => new Promise<string>((resolver) => pendientes.set(n, resolver))
    )
    createEffect(
      () => `${respuesta()} ${seleccion()}`,
      (fotograma) => {
        pintadas.push(fotograma)
      }
    )
    return { pedir: setPedido, elegir: setSeleccion, cerrar: dispose }
  })
  flush()
  pendientes.get(1)?.("uno")
  await vuelta()
  flush()

  pedir(2)
  flush()
  pedir(3)
  flush()
  await vuelta()
  elegir("0670")
  flush()
  await vuelta()
  expect(pintadas.at(-1)).toBe("uno 0670")

  pendientes.get(3)?.("tres")
  await vuelta()
  flush()
  pendientes.get(2)?.("dos")
  await vuelta()
  flush()

  expect(pintadas.at(-1)).toBe("tres 0670")
  expect(pintadas.some((p) => p.startsWith("dos"))).toBe(false)
  cerrar()
})
