// Prueba del estado con el motor real: las liquidaciones llegan como promesas, sin Effect, y el
// JSON es el texto que pegaría quien usa la web.
// @effect-diagnostics effect/asyncFunction:off
// @effect-diagnostics effect/preferSchemaOverJson:off
/**
 * Un caso pegado en JSON no viaja en la URL. Si vino con su declaración, las
 * dos cosas se contrastan juntas o no se contrastan: Atrás y Adelante no
 * pueden dejar la declaración frente a los hechos de otro caso.
 */
import { createRoot } from "solid-js"
import { afterEach, expect, it, vi } from "vitest"

import { crearMotorIrpf } from "@/lib/dominio/irpf/index"

import { leerDeclaracion } from "../modelo/auditoria"
import { casoInicial } from "../modelo/casos"
import { FILA_RESULTADO } from "../modelo/hoja"
import { crearEstado } from "./estado"

let cerrar: (() => Promise<void>) | undefined
afterEach(async () => {
  await cerrar?.()
  cerrar = undefined
})

const abrir = (fragmento: string) => {
  window.location.hash = fragmento
  const motor = crearMotorIrpf()
  const { estado, soltar } = createRoot((dispose) => ({
    estado: crearEstado(motor),
    soltar: dispose,
  }))
  cerrar = async () => {
    soltar()
    await motor.dispose()
  }
  return estado
}

const ESPERA = { timeout: 20_000 }

/** El veredicto de la auditoría cuando la liquidación de la hoja ya ha llegado. */
const veredicto = (estado: ReturnType<typeof abrir>) => {
  try {
    const a = estado.auditoria()
    return a === null
      ? "sin auditoría"
      : a._tag === "Auditada"
        ? a.resultado.resumen.veredicto
        : a._tag
  } catch {
    return "liquidando"
  }
}

it("Atrás y Adelante reponen el caso en JSON junto a la declaración que trajo", async () => {
  const estado = abrir("#modo=auditar")
  // Los hechos de la familia con plan y lo que la ley le devuelve: coincide.
  const lectura = leerDeclaracion(
    JSON.stringify({
      entrada: casoInicial("plan").entrada,
      declaracionExterna: {
        ejercicio: 2025,
        casillas: { "0670": { euros: "-2213.87" } },
      },
    })
  )
  if (lectura._tag !== "ConCaso") throw new Error(lectura._tag)
  estado.acciones.traerDeclaracion(lectura)
  await expect
    .poll(() => veredicto(estado), { timeout: 20_000 })
    .toBe("coincide_exacto")
  const conDeclaracion = window.location.hash
  expect(conDeclaracion).toContain("caso=json")

  // Atrás: el sueldo de partida, sin declaración que contrastar.
  estado.acciones.restaurar("#modo=auditar")
  await expect.poll(() => estado.caso().id).toBe("sueldo")
  expect(veredicto(estado)).toBe("sin auditoría")

  // Adelante: la misma declaración frente a los mismos hechos.
  estado.acciones.restaurar(conDeclaracion)
  await expect.poll(() => estado.caso().id).toBe("json")
  await expect
    .poll(() => veredicto(estado), { timeout: 20_000 })
    .toBe("coincide_exacto")
})

it("la casilla elegida al traer una declaración es la que se aparta en su caso, no en el anterior", async () => {
  const estado = abrir("#modo=auditar")
  await expect.poll(() => estado.vigente()?.caso.id, ESPERA).toBe("sueldo")
  // 32.000 € sin gastos: la base liquidable de la ley son los 30.000 € declarados, y lo
  // que se aparta es el resultado. Con el sueldo de partida, la base no coincidiría.
  const lectura = leerDeclaracion(
    JSON.stringify({
      entrada: {
        declaracion: {
          _tag: "General",
          hechos: {
            ejercicio: 2025,
            residencia: "madrid",
            contribuyente: { edad: 40 },
            trabajo: { rendimientoIntegroCentimos: 3_200_000 },
          },
          pagosACuenta: [],
        },
      },
      declaracionExterna: {
        ejercicio: 2025,
        casillas: {
          "0500": { euros: "30000.00" },
          "0670": { euros: "100.00" },
        },
      },
    })
  )
  if (lectura._tag !== "ConCaso") throw new Error(lectura._tag)
  estado.acciones.traerDeclaracion(lectura)
  await expect.poll(() => veredicto(estado), ESPERA).toBe("con_divergencias")
  await expect.poll(() => estado.ui.sel, ESPERA).not.toBeNull()
  const a = estado.auditoria()
  if (a?._tag !== "Auditada") throw new Error("sin auditar")
  expect(a.resultado.divergenciasRaiz.map((d) => d.nodo.id)).toEqual([
    FILA_RESULTADO,
  ])
  expect(estado.ui.sel).toBe(FILA_RESULTADO)
})

it("al elegir otro caso, la declaración que vino con sus hechos deja de contrastarse", async () => {
  const estado = abrir("#modo=auditar")
  const lectura = leerDeclaracion(
    JSON.stringify({
      entrada: casoInicial("plan").entrada,
      declaracionExterna: {
        ejercicio: 2025,
        casillas: { "0670": { euros: "-2213.87" } },
      },
    })
  )
  if (lectura._tag !== "ConCaso") throw new Error(lectura._tag)
  estado.acciones.traerDeclaracion(lectura)
  await expect
    .poll(() => veredicto(estado), { timeout: 20_000 })
    .toBe("coincide_exacto")

  estado.acciones.cargarCaso("sueldo")
  await expect.poll(() => estado.vigente()?.caso.id).toBe("sueldo")
  expect(veredicto(estado)).toBe("sin auditoría")
  expect(estado.ui.ext).toBeNull()
})

it("un enlace o el historial con un año comparado posterior al del caso se queda sin comparar", async () => {
  // El menú solo ofrece años anteriores: el IPC no se aplica hacia atrás.
  const estado = abrir("#ejercicio=2024&cmp=2025&salario=3000000")
  const entradas = window.history.length
  expect(estado.ui.cmp).toBeNull()
  await expect.poll(() => window.location.hash, ESPERA).not.toContain("cmp=")
  // Limpiarla sustituye la entrada: Atrás no vuelve al enlace inválido.
  expect(window.history.length).toBe(entradas)

  const cmp = () => estado.ui.cmp
  estado.acciones.restaurar("#ejercicio=2019&cmp=2025")
  await expect.poll(cmp).toBeNull()
  estado.acciones.restaurar("#ejercicio=2025&cmp=2019")
  await expect.poll(cmp).toEqual({ _tag: "Ejercicio", anio: 2019 })
  estado.acciones.cambiarResidencia("catalunya")
  await expect
    .poll(() => estado.caso().entrada.declaracion.hechos.residencia)
    .toBe("catalunya")
  expect(cmp()).toEqual({ _tag: "Ejercicio", anio: 2019 })
  estado.acciones.cambiarEjercicio(2018)
  await expect.poll(cmp).toBeNull()
})

it("Atrás hasta un año comparado posterior lo limpia en esa misma entrada, sin añadir otra", async () => {
  // Una entrada nueva cortaría Adelante. happy-dom corta Adelante también al sustituir, así que
  // se comprueba que no se añade ninguna.
  window.location.hash = "#ejercicio=2024&cmp=2025&salario=3000000"
  window.history.pushState(null, "", "#ejercicio=2024&salario=3000000&cmp=2023")
  const estado = abrir(window.location.hash)
  const alVolver = () => estado.acciones.restaurar(window.location.hash)
  window.addEventListener("popstate", alVolver)
  const entradas = vi.spyOn(window.history, "pushState")
  try {
    window.history.back()
    await expect.poll(() => window.location.hash, ESPERA).not.toContain("cmp=")
    expect([estado.ui.cmp, entradas.mock.calls.length]).toEqual([null, 0])
  } finally {
    entradas.mockRestore()
    window.removeEventListener("popstate", alVolver)
  }
})
