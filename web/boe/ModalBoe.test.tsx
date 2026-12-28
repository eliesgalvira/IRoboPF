// Prueba de un componente montado: Testing Library espera al DOM con promesas, sin Effect.
// @effect-diagnostics effect/asyncFunction:off
/**
 * La hoja del BOE devuelve el foco a la fila que la abrió al cerrarse,
 * también después de pasar de una cita a otra dentro de ella.
 *
 * La prueba no tiene red: el facsímil que la hoja intenta descargar falla
 * sin salir de la máquina y la hoja lo enseña como no comprobado.
 */
import { fireEvent, screen, within } from "@solidjs/testing-library"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { montar } from "../montaje-prueba"

const ESPERA = { timeout: 20_000 }

describe("hoja del BOE", () => {
  let desmontar: (() => Promise<void>) | undefined
  beforeEach(() => {
    vi.stubGlobal("fetch", () =>
      Promise.reject(new TypeError("las pruebas no tienen red"))
    )
  })
  afterEach(async () => {
    await desmontar?.()
    desmontar = undefined
    vi.unstubAllGlobals()
  })

  it("cambiar de cita no pierde a quién devolver el foco", async () => {
    desmontar = montar("")
    const filas = await screen.findAllByRole("row", {}, ESPERA)
    const fila = filas.find(
      (f) => f.querySelector(".rot-txt")?.textContent === "Cotizaciones"
    )!
    fila.focus()
    fireEvent.dblClick(fila)
    const hoja = await screen.findByRole(
      "dialog",
      { name: "Procedencia en el BOE" },
      ESPERA
    )
    await expect.poll(() => document.activeElement, ESPERA).toBe(hoja)

    const segunda = within(hoja)
      .getAllByRole("button")
      .filter((b) => b.closest(".huella") !== null)[1]!
    segunda.focus()
    fireEvent.click(segunda)
    await expect.poll(() => window.location.hash, ESPERA).toMatch(/\|1$/)

    fireEvent.keyDown(document, { key: "Escape" })
    await expect.poll(() => document.activeElement, ESPERA).toBe(fila)
  }, 60_000)
})
