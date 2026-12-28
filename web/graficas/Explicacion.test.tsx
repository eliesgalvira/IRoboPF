// Prueba de un componente montado: Testing Library espera al DOM con promesas y la prueba espera
// a los fotogramas del DOM, sin Effect.
// @effect-diagnostics effect/asyncFunction:off
// @effect-diagnostics effect/newPromise:off
/**
 * La hoja lateral toma el foco al abrirse, no cada vez que cambia lo que
 * explica: con la hoja del perfil abierta, recorrer la curva con las
 * flechas la pone al día y el foco sigue en la curva.
 */
import { screen } from "@solidjs/testing-library"
import { afterEach, describe, expect, it } from "vitest"

import { montar, pulsar } from "../montaje-prueba"

const ESPERA = { timeout: 20_000 }

/** Espera a que corran los fotogramas ya pedidos. */
const fotogramas = () =>
  new Promise((listo) =>
    requestAnimationFrame(() => requestAnimationFrame(listo))
  )

describe("hoja lateral de las gráficas", () => {
  let desmontar: (() => Promise<void>) | undefined
  afterEach(async () => {
    await desmontar?.()
    desmontar = undefined
  })

  it("seguir el perfil con las flechas no le quita el foco a la curva", async () => {
    desmontar = montar("#vista=graficas&salario=2800000")
    const curva = await screen.findByRole(
      "slider",
      { name: "Salario en la curva del perfil" },
      ESPERA
    )
    await expect
      .poll(() => curva.getAttribute("aria-valuenow"), ESPERA)
      .not.toBeNull()

    curva.focus()
    await pulsar(curva, "Enter")
    const hoja = await screen.findByRole("dialog", {}, ESPERA)
    await expect.poll(() => document.activeElement).toBe(hoja)
    const llevar = () =>
      screen.getByRole("button", { name: /^Llevar/ }).textContent

    curva.focus()
    const antes = llevar()
    await pulsar(curva, "ArrowRight")
    await expect.poll(llevar).not.toBe(antes)
    await fotogramas()
    expect(document.activeElement).toBe(curva)
  }, 60_000)
})
