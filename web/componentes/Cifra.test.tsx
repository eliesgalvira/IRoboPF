// Prueba de un componente montado: Testing Library espera al DOM con promesas y los temporizadores
// del DOM marcan cuánto se observa, sin Effect.
// @effect-diagnostics effect/asyncFunction:off
// @effect-diagnostics effect/newPromise:off
// @effect-diagnostics effect/globalTimers:off
/**
 * La edición en la hoja parte de la cifra que se ve. La cotización y las
 * retenciones del caso inicial son precargas: no están escritas en el caso,
 * y un paso de teclado debe moverlas desde su valor liquidado.
 *
 * El campo de edición toma el foco al abrirse, también con una liquidación
 * en marcha, y uno que se descarta antes de tomarlo no deja nada pendiente.
 */
import { fireEvent, screen } from "@solidjs/testing-library"
import { flush } from "solid-js"
import { afterEach, describe, expect, it, vi } from "vitest"

import { montar } from "../montaje-prueba"

const giratorio = (nombre: string) =>
  screen.findByRole("spinbutton", { name: nombre }, { timeout: 10_000 })

const valorDe = (el: HTMLElement) => el.getAttribute("aria-valuenow")

describe("edición en la hoja de un hecho precargado", () => {
  let desmontar: (() => Promise<void>) | undefined
  afterEach(async () => {
    await desmontar?.()
    desmontar = undefined
  })

  it.each([
    { nombre: "Retenciones del trabajo", antes: "4365.20", despues: "4380.00" },
    { nombre: "Cotizaciones", antes: "1814.40", despues: "1820.00" },
  ])(
    "un paso de teclado mueve $nombre desde $antes",
    async ({ nombre, antes, despues }) => {
      desmontar = montar("#caso=sueldo&abre=trabajo,pagos")
      const campo = await giratorio(nombre)
      expect(valorDe(campo)).toBe(antes)

      fireEvent.keyDown(campo, { key: "ArrowUp" })

      await expect
        .poll(async () => valorDe(await giratorio(nombre)), { timeout: 10_000 })
        .toBe(despues)
    },
    30_000
  )
})

describe("campo de edición de una cifra", () => {
  let desmontar: (() => Promise<void>) | undefined
  afterEach(async () => {
    await desmontar?.()
    desmontar = undefined
    vi.restoreAllMocks()
  })

  // El campo se abre mientras la hoja espera la liquidación del paso de
  // teclado (la hoja lo dice con `aria-busy`). Cuando la liquidación llega y
  // la hoja se vuelve a pintar, el campo conserva el foco y lo tecleado: si
  // algo se lo quitara, el campo se cerraría al perderlo.
  it("toma el foco al abrirse con una liquidación en marcha", async () => {
    desmontar = montar("#caso=sueldo&abre=trabajo,pagos")
    const campo = await giratorio("Retenciones del trabajo")
    const hoja = screen.getByRole("region", {
      name: "Hoja de la liquidación",
    })
    await expect
      .poll(() => hoja.getAttribute("aria-busy"), { timeout: 10_000 })
      .toBe("false")
    campo.focus()
    fireEvent.keyDown(campo, { key: "ArrowUp" })
    fireEvent.keyDown(campo, { key: "5" })
    flush()
    // La prueba solo vale si el campo se abre con la liquidación en marcha.
    expect(hoja.getAttribute("aria-busy")).toBe("true")

    await expect
      .poll(() => hoja.getAttribute("aria-busy"), { timeout: 10_000 })
      .toBe("false")
    // Lo que la hoja pinta al terminar va en los fotogramas siguientes.
    await new Promise((listo) =>
      requestAnimationFrame(() => requestAnimationFrame(listo))
    )
    const edita = screen.getByRole<HTMLInputElement>("textbox", {
      name: "Retenciones del trabajo",
    })
    expect(document.activeElement).toBe(edita)
    expect(edita.value).toBe("5")
    expect(edita.selectionStart).toBe(1)
  }, 30_000)

  it("descartado antes de tomar el foco, no deja fotogramas pidiéndose", async () => {
    desmontar = montar("#caso=sueldo&abre=trabajo,pagos")
    const campo = await giratorio("Retenciones del trabajo")
    campo.focus()
    // Se abre y se descarta en la misma tarea: el campo deja la página antes
    // de que nada lo enfoque.
    fireEvent.keyDown(campo, { key: "Enter" })
    flush()
    fireEvent.keyDown(
      screen.getByRole("textbox", { name: "Retenciones del trabajo" }),
      { key: "Escape" }
    )
    flush()
    await new Promise((r) => setTimeout(r, 100))

    const fotogramas = vi.spyOn(window, "requestAnimationFrame")
    await new Promise((r) => setTimeout(r, 200))
    expect(fotogramas).not.toHaveBeenCalled()
  }, 30_000)
})
