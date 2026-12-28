// Prueba de la aplicación montada: Testing Library espera al DOM con promesas, sin Effect.
// @effect-diagnostics effect/asyncFunction:off
/**
 * Las vistas de la aplicación montada, con el motor real. Cada prueba
 * recorre una vista y falla si Solid avisa de una lectura fuera de su
 * seguimiento o de otro defecto (ver `diagnosticos-solid.ts`), además de
 * comprobar lo que la vista enseña.
 */
import { fireEvent, screen } from "@solidjs/testing-library"
import { afterEach, describe, expect, it } from "vitest"

import { montar } from "./montaje-prueba"

const ESPERA = { timeout: 20_000 }

describe("vistas de la aplicación", () => {
  let desmontar: (() => Promise<void>) | undefined
  afterEach(async () => {
    await desmontar?.()
    desmontar = undefined
  })

  it("la lente de las cifras del pie sigue a la cifra elegida", async () => {
    desmontar = montar("")
    const nombre = () =>
      document.querySelector(".l-cab .l-nombre span")?.textContent ?? null
    fireEvent.click(
      await screen.findByRole("button", { name: /^Tipo efectivo/ }, ESPERA)
    )
    await expect.poll(nombre, ESPERA).toBe("Tipo efectivo")
    fireEvent.click(screen.getByRole("button", { name: /^Tipo marginal/ }))
    await expect.poll(nombre, ESPERA).toBe("Tipo marginal")
  }, 60_000)

  it("la hoja comparada con otro ejercicio", async () => {
    desmontar = montar("#cmp=2019")
    const menu = await screen.findByRole(
      "button",
      { name: /^Comparar con/ },
      ESPERA
    )
    expect(menu.textContent).toContain("2019")
  }, 60_000)

  it("auditar abre la lente en la primera casilla que se aparta", async () => {
    desmontar = montar("#modo=auditar&ext=ejemplo")
    await expect
      .poll(
        () => new URLSearchParams(window.location.hash.slice(1)).get("sel"),
        ESPERA
      )
      .not.toBeNull()
  }, 60_000)
})
