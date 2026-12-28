// Prueba de un componente montado: Testing Library espera al DOM con promesas, la comparación
// con otra norma espera a una compuerta que abre la prueba y un temporizador del DOM deja pasar
// la respuesta tardía.
// @effect-diagnostics effect/asyncFunction:off
// @effect-diagnostics effect/newPromise:off
// @effect-diagnostics effect/globalTimers:off
/**
 * Las cifras que la gráfica enseña juntas salen del mismo caso: mientras la
 * comparación del caso nuevo con la otra norma no ha llegado, la diferencia
 * no se calcula con la del caso anterior. Y una comparación que llega tarde,
 * de un caso que ya no es el de la hoja, no pisa a la del caso vigente.
 *
 * Y cuando la hoja no puede liquidar el caso tal como ha quedado, las
 * gráficas siguen enseñando la última liquidación correcta y lo dicen: sin
 * el aviso, la curva de 28.000 € pasaría por la del caso de 15.000 €.
 */
import { fireEvent, screen } from "@solidjs/testing-library"
import { Effect } from "effect"
import { afterEach, describe, expect, it, vi } from "vitest"

import { montar, pulsar } from "../montaje-prueba"

/** Comparaciones retenidas por la prueba, por el salario del caso, en céntimos. */
const compuerta = vi.hoisted(() => ({
  cerrada: false,
  retenidas: new Map<bigint, () => void>(),
}))

vi.mock("../modelo/comparar", async (original) => {
  const real = await original<typeof import("../modelo/comparar")>()
  const { salarioDe } = await import("../modelo/caso")
  return {
    ...real,
    comparar: (...args: Parameters<typeof real.comparar>) =>
      Effect.gen(function* () {
        const salario = salarioDe(args[0])
        if (compuerta.cerrada && salario !== null)
          yield* Effect.promise(
            () =>
              new Promise<void>((abrir) =>
                compuerta.retenidas.set(salario, abrir)
              )
          )
        return yield* real.comparar(...args)
      }),
  }
})

const ESPERA = { timeout: 20_000 }

/** La diferencia de IRPF con la otra norma en la cabecera: vacía mientras se calcula. */
const diferencia = () =>
  document.querySelector(".g-cifra--ancha b")?.textContent?.trim() ?? null
const salarioEnLaHoja = () =>
  screen
    .getByRole("spinbutton", { name: "Tu salario bruto" })
    .getAttribute("aria-valuenow")
/** Saltos de 1.000 € en el salario. */
const subir = (veces: number) =>
  pulsar(
    screen.getByRole("spinbutton", { name: "Tu salario bruto" }),
    "PageUp",
    veces
  )
/** Espera a que la comparación del caso con ese salario esté en marcha. */
const enMarcha = (centimos: bigint) =>
  expect.poll(() => compuerta.retenidas.has(centimos), ESPERA).toBe(true)
const responder = (centimos: bigint) => compuerta.retenidas.get(centimos)?.()

describe("comparación del caso en la gráfica", () => {
  let desmontar: (() => Promise<void>) | undefined
  afterEach(async () => {
    await desmontar?.()
    desmontar = undefined
    compuerta.cerrada = false
    compuerta.retenidas.clear()
  })

  it("no mezcla las cifras de un caso con la comparación de otro", async () => {
    desmontar = montar("#vista=graficas&salario=2800000")
    await expect.poll(diferencia, ESPERA).toMatch(/€$/)
    const primera = diferencia()

    compuerta.cerrada = true
    // De 28.000 € a 32.000 €: llega la liquidación del caso nuevo, no su comparación.
    await subir(4)
    await expect.poll(salarioEnLaHoja, ESPERA).toBe("32000.00")
    expect(diferencia()).toBe("")
    expect(document.querySelector(".g-caso-punto--comparado")).toBeNull()

    // Otro caso con la comparación del anterior en marcha.
    await enMarcha(3_200_000n)
    await subir(1)
    await expect.poll(salarioEnLaHoja, ESPERA).toBe("33000.00")
    expect(diferencia()).toBe("")

    await enMarcha(3_300_000n)
    responder(3_300_000n)
    await expect.poll(diferencia, ESPERA).toMatch(/€$/)
    const vigente = diferencia()
    expect(vigente).not.toBe(primera)

    // La comparación del caso de 32.000 € llega tarde: no se enseña.
    responder(3_200_000n)
    await new Promise((r) => setTimeout(r, 200))
    expect(diferencia()).toBe(vigente)
  }, 60_000)
})

describe("gráficas de un caso que la hoja no liquida", () => {
  let desmontar: (() => Promise<void>) | undefined
  afterEach(async () => {
    await desmontar?.()
    desmontar = undefined
  })

  it("avisan de que pintan la última liquidación correcta", async () => {
    // Con 3.000 € netos de alquiler, a 15.000 € de sueldo las lecturas de la DA 61.ª dan
    // deducciones distintas y la hoja no liquida.
    desmontar = montar(
      "#abre=trabajo&con=alquiler&alquiler.ingresos=400000&alquiler.gastos=100000"
    )
    const salario = await screen.findByRole(
      "spinbutton",
      { name: "Salario bruto" },
      ESPERA
    )
    fireEvent.keyDown(salario, { key: "Enter" })
    const campo = await screen.findByRole("textbox", { name: "Salario bruto" })
    fireEvent.input(campo, { target: { value: "15000" } })
    // Lo tecleado llega al campo en el siguiente vaciado de Solid, como entre dos teclas.
    await expect.poll(() => (campo as HTMLInputElement).value).toBe("15000")
    await Promise.resolve()
    fireEvent.keyDown(campo, { key: "Enter" })
    await screen.findByText(
      "Las cifras son las de la última liquidación correcta.",
      {},
      ESPERA
    )

    fireEvent.click(screen.getByRole("button", { name: "Gráficas" }))
    expect(
      await screen.findByText(
        "Las gráficas son las de la última liquidación correcta.",
        {},
        ESPERA
      )
    ).toBeTruthy()
  })
})
