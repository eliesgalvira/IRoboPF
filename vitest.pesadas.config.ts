/**
 * Validaciones legacy completas (`nu scripts/comprobar.nu pesadas`): cada hoja del Excel histórico
 * y cada ejercicio de la liquidación es un proyecto con su propio proceso, para que corran a la vez.
 * Un ejercicio nuevo entra solo: las dos listas salen del oráculo.
 */
// @effect-diagnostics effect/nodeBuiltinImport:off
import { fileURLToPath } from "node:url"

import { defineConfig } from "vitest/config"

import {
  ANIOS_LIQUIDACION_LEGACY,
  hojasLegacy,
} from "./tests/oraculo-legacy/calculo-salario-irpf"

/** Holgado: con la máquina ocupada, hasta preparar el catálogo pasa de los 10 s por defecto. */
const LIMITE = 1_200_000

const proyecto = (
  nombre: string,
  fichero: string,
  env: Record<string, string>
) => ({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: {
    name: nombre,
    include: [`tests/pesadas/${fichero}.pesada.ts`],
    testTimeout: LIMITE,
    hookTimeout: LIMITE,
    env,
  },
})

export default defineConfig({
  test: {
    // Cada proceso ocupa en torno a medio GiB.
    maxWorkers: 6,
    projects: [
      ...ANIOS_LIQUIDACION_LEGACY.map((anio) =>
        proyecto(`liquidacion-${anio}`, "liquidacion-legacy", {
          ANIO_LEGACY: String(anio),
        })
      ),
      ...hojasLegacy().map(({ nombre }) =>
        proyecto(`excel-${nombre}`, "excel-legacy", { HOJA_LEGACY: nombre })
      ),
    ],
  },
})
