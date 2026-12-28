// Prueba de un componente montado: Testing Library espera al DOM con promesas, sin Effect.
// @effect-diagnostics effect/asyncFunction:off
/**
 * Un menú abierto conserva el foco cuando quien lo usa le pasa sus
 * elementos de nuevo, recién construidos: cada elemento sigue siendo el
 * mismo botón, con su estado al día.
 */
import { fireEvent, render, screen } from "@solidjs/testing-library"
import { createSignal } from "solid-js"
import { describe, expect, it } from "vitest"

import { type ElementoMenu, MenuBoton } from "./Menu"

const elementos = (marcado: string): ReadonlyArray<ElementoMenu> =>
  ["2024", "2025"].map((anio) => ({
    clave: anio,
    texto: anio,
    marcado: anio === marcado,
    alElegir: () => {},
  }))

describe("botón de menú", () => {
  it("conserva el foco al recibir sus elementos de nuevo", async () => {
    const [lista, setLista] = createSignal(elementos("2025"))
    const vista = render(() => (
      <MenuBoton clase="ficha" etiqueta="Ejercicio" elementos={lista()}>
        Abrir
      </MenuBoton>
    ))
    fireEvent.keyDown(screen.getByRole("button", { name: /Ejercicio/ }), {
      key: "ArrowDown",
    })
    const enfocado = await screen.findByRole("menuitemradio", { name: "2025" })
    await expect.poll(() => document.activeElement).toBe(enfocado)

    // Los mismos elementos, recién construidos, con la marca en otro año.
    setLista(elementos("2024"))
    await expect
      .poll(() =>
        screen
          .getByRole("menuitemradio", { name: "2024" })
          .getAttribute("aria-checked")
      )
      .toBe("true")
    expect(document.activeElement).toBe(enfocado)
    expect(enfocado.getAttribute("aria-checked")).toBe("false")
    vista.unmount()
  })
})
