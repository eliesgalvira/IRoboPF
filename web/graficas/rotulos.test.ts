/**
 * Los rótulos del caso y de su comparación en un panel estrecho: los dos
 * puntos quedan a menos de 10 px uno encima del otro, y cada cifra tiene que
 * leerse junto a su punto, no junto al del otro.
 */
import { expect, it } from "vitest"

import { type Rotulo, colocarRotulos, tramosDe } from "./rotulos"

it("cada rótulo queda más cerca de su punto que del punto del otro", () => {
  const marco = { x0: 93, y0: 350, x1: 560, y1: 540 }
  const caso = { x: 188.5, y: 463.5 }
  const comparado = { x: 188.5, y: 473 }
  const rotulos: ReadonlyArray<Rotulo> = [
    { clave: "actual", texto: "14,57 %", ...caso, marco, fuerte: true },
    { clave: "comparado", texto: "12,83 %", ...comparado, marco },
  ]
  // Las dos curvas del tipo efectivo alrededor de 28.000 €, a 1024 px de ancho.
  const curvas = [
    ...tramosDe([
      [120, 540],
      [147, 482],
      [188.5, 463.5],
      [260, 445],
      [560, 385],
    ]),
    ...tramosDe([
      [122, 540],
      [152, 487],
      [188.5, 473],
      [260, 452],
      [560, 394],
    ]),
  ]
  // La línea vertical del caso, que ningún rótulo pisa.
  const lineaDelCaso = { x0: 187.5, y0: 350, x1: 189.5, y1: 540 }

  const puestos = colocarRotulos(rotulos, [lineaDelCaso], curvas)

  const lejos = (clave: string, punto: { x: number; y: number }) => {
    const c = puestos.find((p) => p.clave === clave)!.caja
    return Math.hypot((c.x0 + c.x1) / 2 - punto.x, (c.y0 + c.y1) / 2 - punto.y)
  }
  expect(lejos("actual", caso)).toBeLessThan(lejos("actual", comparado))
  expect(lejos("comparado", comparado)).toBeLessThan(lejos("comparado", caso))
})

it("con los dos puntos casi juntos, pegados al eje y al borde, los rótulos se apilan sin pisar las curvas", () => {
  // 17.000 € a 1024 px: el caso a 1,34 % y su comparación a 0 %, a 7 px. Debajo está el eje, a
  // la izquierda no cabe un rótulo y a la derecha suben las dos curvas.
  const marco = { x0: 55, y0: 39, x1: 522, y1: 225 }
  const caso = { x: 86, y: 217.5 }
  const comparado = { x: 86, y: 225 }
  const rotulos: ReadonlyArray<Rotulo> = [
    { clave: "actual", texto: "1,34 %", ...caso, marco, fuerte: true },
    { clave: "comparado", texto: "0,00 %", ...comparado, marco },
  ]
  const trazadas: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
    [
      [55, 225],
      [83, 225],
      [86, 217.5],
      [93, 193],
      [98, 180],
      [109, 166],
      [125, 158],
      [223, 121],
      [522, 68],
    ],
    [
      [55, 225],
      [86, 225],
      [100, 197.5],
      [115, 171],
      [223, 131],
      [522, 77],
    ],
  ]
  const curvas = [
    ...trazadas.flatMap(tramosDe),
    // La línea vertical del caso.
    [86, 31, 86, 225] as const,
  ]
  const puntos = [
    { x0: 78, y0: 209.5, x1: 94, y1: 225.5 },
    { x0: 79, y0: 218, x1: 93, y1: 232 },
  ]

  const puestos = colocarRotulos(rotulos, puntos, curvas)
  const actual = puestos.find((q) => q.clave === "actual")!
  const delComparado = puestos.find((q) => q.clave === "comparado")!

  // El rótulo del punto de abajo queda debajo del otro, y no se pisan.
  expect(delComparado.y).toBeGreaterThan(actual.y)
  expect(
    actual.caja.y1 <= delComparado.caja.y0 ||
      actual.caja.x1 <= delComparado.caja.x0 ||
      delComparado.caja.x1 <= actual.caja.x0
  ).toBe(true)
  // Ninguna curva pasa por dentro de un rótulo: se recorre cada una de medio en medio píxel.
  const dentroDe = (c: typeof actual.caja, x: number, y: number) =>
    x > c.x0 && x < c.x1 && y > c.y0 && y < c.y1
  const pisadas = trazadas.flatMap((trazada) =>
    trazada.slice(1).flatMap(([bx, by], i) => {
      const [ax, ay] = trazada[i]!
      const pasos = Math.ceil(Math.hypot(bx - ax, by - ay) * 2)
      return Array.from({ length: pasos + 1 }, (_, k) => ({
        x: ax + ((bx - ax) * k) / pasos,
        y: ay + ((by - ay) * k) / pasos,
      })).filter(
        ({ x, y }) =>
          dentroDe(actual.caja, x, y) || dentroDe(delComparado.caja, x, y)
      )
    })
  )
  expect(pisadas).toEqual([])
  // Y cada uno sigue junto a su punto.
  const junto = (c: typeof actual.caja, punto: { x: number; y: number }) =>
    Math.hypot(
      Math.max(c.x0 - punto.x, 0, punto.x - c.x1),
      Math.max(c.y0 - punto.y, 0, punto.y - c.y1)
    )
  expect(junto(actual.caja, caso)).toBeLessThan(40)
  expect(junto(delComparado.caja, comparado)).toBeLessThan(40)
})
