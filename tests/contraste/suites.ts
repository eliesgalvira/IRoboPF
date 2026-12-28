// Frontera de disco de las suites: cada carpeta de `suites/` es una suite.
// @effect-diagnostics effect/nodeBuiltinImport:off
// @effect-diagnostics effect/preferSchemaOverJson:off
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join, resolve } from "node:path"

import type { LineaBase } from "./linea-base"
import type { SuiteContraste } from "./modelo"

export const DIRECTORIO_SUITES = resolve(import.meta.dirname, "suites")

export interface SuiteEnDisco {
  readonly suite: SuiteContraste
  readonly carpeta: string
  readonly rutaLineaBase: string
  /** `undefined` si la suite aún no tiene línea base comprometida. */
  readonly lineaBase: LineaBase | undefined
}

/** Línea base comprometida en `ruta`, o `undefined` si aún no existe. */
export const leerLineaBase = (ruta: string): LineaBase | undefined =>
  existsSync(ruta)
    ? (JSON.parse(readFileSync(ruta, "utf8")) as LineaBase)
    : undefined

/** Línea base de `liquidarCorte1`, junto a la del motor anterior. */
export const rutaLineaBaseCorte1 = (carpeta: string) =>
  join(carpeta, "linea-base-corte1.json")

/**
 * Suites con oráculo de verdad (Renta WEB Open) primero; después las de
 * regresión. Cada carpeta contiene `casos.json` y su `linea-base.json`.
 */
export const cargarSuites = (): ReadonlyArray<SuiteEnDisco> =>
  readdirSync(DIRECTORIO_SUITES, { withFileTypes: true })
    .filter((entrada) => entrada.isDirectory())
    .map((entrada) => {
      const carpeta = join(DIRECTORIO_SUITES, entrada.name)
      const rutaLineaBase = join(carpeta, "linea-base.json")
      return {
        suite: JSON.parse(
          readFileSync(join(carpeta, "casos.json"), "utf8")
        ) as SuiteContraste,
        carpeta,
        rutaLineaBase,
        lineaBase: leerLineaBase(rutaLineaBase),
      }
    })
    .toSorted(
      (a, b) =>
        Number(a.suite.oraculo.rol === "regresion") -
          Number(b.suite.oraculo.rol === "regresion") ||
        a.suite.nombre.localeCompare(b.suite.nombre)
    )
