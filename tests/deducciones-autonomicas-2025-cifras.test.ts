// @effect-diagnostics effect/nodeBuiltinImport:off
/**
 * Procedencia de las cifras: cada importe, porcentaje, edad y número de días que escriben las reglas
 * de una comunidad tiene que aparecer en las páginas que el Manual Renta 2025 Parte 2 le dedica.
 */
import { readFileSync } from "node:fs"
import { describe, expect, it } from "@effect/vitest"

import { DEDUCCIONES_AUTONOMICAS_2025_POR_COMUNIDAD } from "../lib/dominio/normativa/datos/deducciones-autonomicas-2025"

const leer = (ruta: string) =>
  readFileSync(new URL(`../${ruta}`, import.meta.url), "utf8")

/** Cifras de las reglas que no están en las páginas autonómicas del Manual, con su fuente. */
const FUERA_DEL_MANUAL: Readonly<
  Record<string, Readonly<Record<string, string>>>
> = {
  aragon: {
    "5550": "mínimo del contribuyente menor de 65 años, art. 57.1 LIRPF",
    "9040":
      "base máxima estatal de vivienda, DT 18.ª LIRPF (art. 68.1.1.º hasta 2012)",
  },
  "illes-balears": { "3,65": "los 365 días del año" },
  catalunya: {
    "2500":
      "umbral del segundo pagador para devengos hasta el 22-1-2025, que fijó el RDL 9/2024",
  },
  galicia: {
    "120": "el incremento del 20 % sobre el 100 % (pág. 365)",
    "2022": "tres ejercicios antes de 2025 (pág. 380)",
  },
  madrid: { "34": "el último año cumplido de los menores de 35 (pág. 418)" },
  murcia: { "246,42": "41.000 pesetas del art. 1.Uno de la Ley 9/1999" },
  "comunitat-valenciana": {
    "66": "198 − 132 y 264 − 198, lo que añade cada descendiente (pág. 609)",
    "770": "700 € de la Orden 5/2020 más el 10 % (pág. 601)",
    "1980":
      "cota inferior del ejercicio de un préstamo, sin efecto en el importe",
  },
}

/** El texto de cada página, por su número. */
const paginas = new Map(
  leer("docs/fuentes/aeat/manual-renta-2025-parte-2-deducciones-autonomicas.md")
    .split(/(?<=Página +\d+)\s/)
    .flatMap((texto) => {
      const numero = /Página +(\d+)$/.exec(texto)?.[1]
      return numero === undefined ? [] : [[Number(numero), texto] as const]
    })
)

const inicios = Object.entries(DEDUCCIONES_AUTONOMICAS_2025_POR_COMUNIDAD)
  .filter(([, fichas]) => fichas.length > 0)
  .map(([comunidad, fichas]) => ({
    comunidad,
    desde: Math.min(...fichas.flatMap((f) => f.fuenteManual.paginas)),
  }))
  .toSorted((a, b) => a.desde - b.desde)

/** Las cifras del texto, sin separador de miles ni ceros decimales: «1.200,00» → «1200». */
const cifras = (texto: string): ReadonlySet<string> =>
  new Set(
    [...texto.matchAll(/\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?/g)].map(
      ([c]) =>
        c
          .replaceAll(".", "")
          .replace(/,(\d*?)0+$/, (_, d: string) => (d === "" ? "" : `,${d}`))
    )
  )

/** Un `bigint` de una regla son céntimos o puntos básicos; un `number`, una edad o unos días. */
const escritas = (codigo: string): ReadonlyArray<string> =>
  [
    ...codigo
      .replaceAll(/\/\*[\s\S]*?\*\/|\/\/.*|"[^"\n]*"|`[^`]*`/g, " ")
      .matchAll(/(?<![\w.])(\d[\d_]*)(n?)(?!\w)/g),
  ].flatMap(([, digitos, grande]) => {
    const n = Number(digitos!.replaceAll("_", ""))
    if (n <= 12) return []
    return [grande === "" ? String(n) : String(n / 100).replace(".", ",")]
  })

describe("procedencia de las cifras de las reglas autonómicas de 2025", () => {
  it.each(inicios.map((c, i) => [c.comunidad, i] as const))(
    "%s: todas están en sus páginas del Manual",
    (comunidad, i) => {
      const hasta = inicios[i + 1]?.desde ?? Infinity
      const enManual = cifras(
        [...paginas]
          .filter(([n]) => n >= inicios[i]!.desde - 1 && n < hasta)
          .map(([, texto]) => texto)
          .join("\n")
      )
      const reglas = escritas(
        leer(
          `lib/dominio/irpf/deducciones-autonomicas-2025/reglas/${comunidad}.ts`
        )
      )
      expect(reglas.length).toBeGreaterThan(10)
      expect(
        [...new Set(reglas)].filter((c) => !enManual.has(c)).toSorted()
      ).toEqual(Object.keys(FUERA_DEL_MANUAL[comunidad] ?? {}).toSorted())
    }
  )
})
