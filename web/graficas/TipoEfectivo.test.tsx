// Prueba de un componente montado: Testing Library espera al DOM con promesas, sin Effect.
// @effect-diagnostics effect/asyncFunction:off
/**
 * Las marcas del caso en la gráfica del tipo efectivo siguen al caso: al
 * cambiar el salario o el tamaño del lienzo, la marca de la norma comparada
 * se mueve con la línea del caso, no se queda donde estaba. Y el lienzo
 * sigue midiéndose después de pasar por la tabla.
 *
 * El DOM de las pruebas no mide: un observador de tamaño falso guarda qué
 * elementos se observan y la prueba les da el tamaño que quiere.
 */
import { fireEvent, screen, within } from "@solidjs/testing-library"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { montar, pulsar } from "../montaje-prueba"

const ESPERA = { timeout: 20_000 }

const observadores = new Set<ObservadorFalso>()
class ObservadorFalso {
  readonly elementos = new Set<Element>()
  constructor(readonly alCambiar: ResizeObserverCallback) {
    observadores.add(this)
  }
  observe(el: Element) {
    this.elementos.add(el)
  }
  unobserve(el: Element) {
    this.elementos.delete(el)
  }
  disconnect() {
    this.elementos.clear()
    observadores.delete(this)
  }
}
/** Da a un elemento un tamaño nuevo, como lo mediría el navegador. */
const redimensionar = (el: Element, width: number, height: number) => {
  for (const o of observadores)
    if (o.elementos.has(el))
      o.alCambiar(
        [{ target: el, contentRect: { width, height } } as ResizeObserverEntry],
        o as unknown as ResizeObserver
      )
}
const plano = () => document.querySelector<HTMLElement>(".g-plano")!

/** El centro horizontal de una marca: un círculo o un rombo (un cuadrado girado). */
const centro = (el: Element) =>
  el.tagName.toLowerCase() === "circle"
    ? Number(el.getAttribute("cx"))
    : Number(el.getAttribute("x")) + Number(el.getAttribute("width")) / 2

const lineaDelCaso = () =>
  Number(document.querySelector(".g-caso-linea")?.getAttribute("x1"))
const marcaComparada = () => document.querySelector(".g-caso-punto--comparado")
const rotuloComparado = () =>
  document.querySelector(".g-caso .g-rotulo:not(.g-rotulo--fuerte)")
    ?.textContent ?? null

describe("gráfica del tipo efectivo", () => {
  let desmontar: (() => Promise<void>) | undefined
  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", ObservadorFalso)
  })
  afterEach(async () => {
    await desmontar?.()
    desmontar = undefined
    vi.unstubAllGlobals()
    observadores.clear()
  })

  it("la marca de la norma comparada sigue al tamaño del lienzo", async () => {
    desmontar = montar("#vista=graficas&salario=2800000")
    await expect.poll(marcaComparada, ESPERA).not.toBeNull()
    const antes = lineaDelCaso()

    redimensionar(plano(), 600, 400)
    await expect.poll(lineaDelCaso, ESPERA).not.toBe(antes)
    expect(centro(marcaComparada()!)).toBeCloseTo(lineaDelCaso(), 3)
  }, 60_000)

  it("la marca de la norma comparada sigue al salario", async () => {
    desmontar = montar("#vista=graficas&salario=2800000")
    await expect.poll(marcaComparada, ESPERA).not.toBeNull()
    const antes = { x: lineaDelCaso(), rotulo: rotuloComparado() }
    expect(centro(marcaComparada()!)).toBeCloseTo(antes.x, 3)

    const salario = await screen.findByRole("spinbutton", {
      name: "Tu salario bruto",
    })
    // Cuatro saltos de 1.000 €: de 28.000 € a 32.000 €.
    await pulsar(salario, "PageUp", 4)

    // Llega la liquidación del caso nuevo y su comparación con la otra norma.
    await expect
      .poll(
        () =>
          lineaDelCaso() !== antes.x &&
          rotuloComparado() !== null &&
          rotuloComparado() !== antes.rotulo,
        ESPERA
      )
      .toBe(true)
    expect(salario.getAttribute("aria-valuenow")).toBe("32000.00")
    expect(marcaComparada()).not.toBeNull()
    expect(centro(marcaComparada()!)).toBeCloseTo(lineaDelCaso(), 3)
  }, 60_000)

  it("al volver de la tabla se mide el lienzo nuevo, no el que se fue", async () => {
    desmontar = montar("#vista=graficas&salario=2800000")
    await expect.poll(marcaComparada, ESPERA).not.toBeNull()
    const tarjeta = document.querySelector<HTMLElement>(".g-tipo")!
    const tabla = within(tarjeta).getByRole("button", { name: "Tabla" })
    fireEvent.click(tabla)
    await screen.findByRole("region", { name: /^Tabla del tipo efectivo/ })
    fireEvent.click(tabla)
    await expect.poll(() => document.querySelector(".g-plano")).not.toBeNull()

    // Los de esta tarjeta y los que ya dejaron la página (el lienzo que se
    // fue); las reglas de tramos de la otra tarjeta también se miden.
    const observados = [...observadores]
      .flatMap((o) => [...o.elementos])
      .filter((el) => !el.isConnected || tarjeta.contains(el))
    expect(observados).toHaveLength(1)
    expect(observados[0]).toBe(plano())
    redimensionar(plano(), 600, 400)
    await expect
      .poll(() => plano().querySelector("svg")?.getAttribute("viewBox"))
      .toBe("0 0 600 400")
  }, 60_000)
})
