/**
 * Dónde poner los rótulos del caso en la gráfica sin que pisen nada: ni las
 * curvas, ni los ejes y sus marcas, ni el título del panel, ni la línea del
 * caso, ni otro rótulo. Para cada rótulo se prueban posiciones alrededor de
 * su punto, de la más cercana a la más lejana, y se queda la primera libre.
 * Si ninguna lo está (un panel diminuto), la que menos pisa.
 */

export interface Caja {
  readonly x0: number
  readonly y0: number
  readonly x1: number
  readonly y1: number
}

export interface Rotulo {
  readonly clave: string
  readonly texto: string
  /** El punto que rotula. */
  readonly x: number
  readonly y: number
  /** El panel en el que tiene que quedar entero. */
  readonly marco: Caja
  readonly fuerte?: boolean
}

export interface Colocado {
  readonly clave: string
  readonly x: number
  /** Línea base del texto. */
  readonly y: number
  readonly ancla: "start" | "end"
  readonly caja: Caja
}

/** Un tramo de curva o de línea, en coordenadas del lienzo. */
export type Tramo = readonly [number, number, number, number]

const TAMANO = 12.5
const ASCENSO = 9.5
const DESCENSO = 3.5
const HOLGURA = 2

/**
 * Ancho de un rótulo en Public Sans a 12,5 px con cifras tabulares: las
 * cifras miden 0,701 em, el punto y la coma 0,3, el espacio 0,26, «%» 0,85 y
 * «€» 0,65. Por exceso: un rótulo nunca mide más de lo que se reserva.
 */
export const anchoRotulo = (texto: string, fuerte = false) => {
  let em = 0
  for (const c of texto)
    em += /\d/.test(c)
      ? 0.701
      : c === "." || c === ","
        ? 0.3
        : c === " " || c === "\u00a0" || c === "\u202f"
          ? 0.26
          : c === "%"
            ? 0.85
            : c === "€"
              ? 0.65
              : 0.6
  return em * TAMANO * (fuerte ? 1.03 : 1) + 2
}

/**
 * Desplazamientos que se prueban, del preferido al último: en diagonal junto
 * al punto, a su altura (por encima de la línea, para un punto pegado al eje,
 * o centrado en él) y después más apartados, para cuando las curvas no dejan
 * sitio junto al punto.
 */
const PRUEBAS: ReadonlyArray<readonly [number, number]> = [
  [11, -10],
  [11, 19],
  [-11, -10],
  [-11, 19],
  [11, -24],
  [-11, -24],
  [11, 33],
  [-11, 33],
  [11, -38],
  [-11, -38],
  [11, 47],
  [-11, 47],
  [11, -6],
  [-11, -6],
  [11, 4],
  [-11, 4],
  ...[20, 30].flatMap((dx) =>
    [-10, 19, -6, 4, -24, 33].flatMap(
      (dy) =>
        [
          [dx, dy],
          [-dx, dy],
        ] as const
    )
  ),
]

const area = (a: Caja, b: Caja) =>
  Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) *
  Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0))

const dentro = (c: Caja, m: Caja) =>
  c.x0 >= m.x0 && c.x1 <= m.x1 && c.y0 >= m.y0 && c.y1 <= m.y1

/** Si un tramo atraviesa una caja (recorte de Liang y Barsky). */
const cruza = ([ax, ay, bx, by]: Tramo, c: Caja) => {
  const dx = bx - ax
  const dy = by - ay
  let t0 = 0
  let t1 = 1
  const lados: ReadonlyArray<readonly [number, number]> = [
    [-dx, ax - c.x0],
    [dx, c.x1 - ax],
    [-dy, ay - c.y0],
    [dy, c.y1 - ay],
  ]
  for (const [p, q] of lados) {
    if (p === 0) {
      if (q < 0) return false
      continue
    }
    const r = q / p
    if (p < 0) t0 = Math.max(t0, r)
    else t1 = Math.min(t1, r)
    if (t0 > t1) return false
  }
  return true
}

const caja = (x: number, y: number, ancho: number, ancla: "start" | "end") => {
  const x0 = ancla === "start" ? x : x - ancho
  return {
    x0: x0 - HOLGURA,
    y0: y - ASCENSO - HOLGURA,
    x1: x0 + ancho + HOLGURA,
    y1: y + DESCENSO + HOLGURA,
  }
}

/** Distancia de un punto a una caja: cero si cae dentro. */
const lejania = (c: Caja, x: number, y: number) =>
  Math.hypot(Math.max(c.x0 - x, 0, x - c.x1), Math.max(c.y0 - y, 0, y - c.y1))

/** Lo que cuesta un rótulo que se leería junto al punto de otro: más que pisar cualquier cosa. */
const COSTE_PUNTO_AJENO = 100_000
/** Margen para decir que una caja queda más cerca de un punto que de otro. */
const MARGEN_CERCANIA = 2

interface Candidato {
  readonly colocado: Colocado
  /** Lo que pisa por sí solo: obstáculos, curvas y el punto de otro rótulo. */
  readonly coste: number
  /** Puesto en el orden de preferencia. */
  readonly orden: number
}

/** Los sitios de un rótulo que caben en su panel, con lo que cuesta cada uno. */
const candidatosDe = (
  r: Rotulo,
  rotulos: ReadonlyArray<Rotulo>,
  obstaculos: ReadonlyArray<Caja>,
  curvas: ReadonlyArray<Tramo>
): ReadonlyArray<Candidato> => {
  const ancho = anchoRotulo(r.texto, r.fuerte)
  const candidatos = PRUEBAS.flatMap(([dx, dy], orden) => {
    const ancla = dx < 0 ? ("end" as const) : ("start" as const)
    const x = r.x + dx
    const y = r.y + dy
    const c = caja(x, y, ancho, ancla)
    if (!dentro(c, r.marco)) return []
    const propio = lejania(c, r.x, r.y)
    const ajeno = rotulos.some(
      (otro) =>
        otro.clave !== r.clave &&
        lejania(c, otro.x, otro.y) + MARGEN_CERCANIA < propio
    )
    const coste =
      obstaculos.reduce((suma, o) => suma + area(c, o), 0) +
      curvas.filter((t) => cruza(t, c)).length * 40 +
      (ajeno ? COSTE_PUNTO_AJENO : 0)
    return [
      { colocado: { clave: r.clave, x, y, ancla, caja: c }, coste, orden },
    ]
  })
  if (candidatos.length > 0) return candidatos
  // Ninguna prueba cabe en el panel: se pega al borde interior más cercano.
  const ancla = r.x > (r.marco.x0 + r.marco.x1) / 2 ? "end" : "start"
  const x = ancla === "end" ? r.marco.x1 - HOLGURA : r.marco.x0 + HOLGURA
  const y = Math.min(
    r.marco.y1 - DESCENSO - HOLGURA,
    Math.max(r.marco.y0 + ASCENSO + HOLGURA, r.y - 10)
  )
  return [
    {
      colocado: { clave: r.clave, x, y, ancla, caja: caja(x, y, ancho, ancla) },
      coste: 0,
      orden: 0,
    },
  ]
}

/**
 * Lo que cuestan dos rótulos juntos: que se pisen, y que queden al revés que
 * sus puntos (el del punto de abajo, por encima del otro).
 */
const costeDelPar = (
  a: Rotulo,
  ca: Colocado,
  b: Rotulo,
  cb: Colocado
): number => {
  const alReves = (a.y - b.y) * (ca.y - cb.y) < 0
  return (
    area(ca.caja, cb.caja) * 10 +
    (a.marco === b.marco && alReves ? COSTE_PUNTO_AJENO : 0)
  )
}

/**
 * Coloca los rótulos a la vez: de todas las combinaciones de sitios, la que
 * menos pisa. Cada rótulo evita los obstáculos, las curvas y a los demás, se
 * queda junto a su punto y no más cerca del de otro, y dos rótulos guardan
 * el orden vertical de sus puntos. Con el caso y su comparación casi en el
 * mismo sitio (a 17.000 € los separan 7 px) no intercambian sus cifras: se
 * apilan a un lado, cada uno a la altura que le toca.
 *
 * Son como mucho tres rótulos y una docena larga de sitios: se prueban todas.
 */
export const colocarRotulos = (
  rotulos: ReadonlyArray<Rotulo>,
  obstaculos: ReadonlyArray<Caja>,
  curvas: ReadonlyArray<Tramo>
): ReadonlyArray<Colocado> => {
  const opciones = rotulos.map((r) =>
    candidatosDe(r, rotulos, obstaculos, curvas)
  )
  let mejor: { elegidos: ReadonlyArray<Candidato>; coste: number } | null = null
  const probar = (elegidos: ReadonlyArray<Candidato>, coste: number) => {
    if (mejor !== null && coste >= mejor.coste) return
    const k = elegidos.length
    const r = rotulos[k]
    if (r === undefined) {
      mejor = { elegidos, coste }
      return
    }
    for (const candidato of opciones[k] ?? []) {
      const conLosPuestos = elegidos.reduce(
        (suma, otro, n) =>
          suma + costeDelPar(r, candidato.colocado, rotulos[n]!, otro.colocado),
        0
      )
      probar(
        [...elegidos, candidato],
        // A igual coste, los sitios preferidos, y antes los del primer rótulo: el orden sólo
        // desempata, y nunca pesa más que el de un rótulo anterior.
        coste +
          candidato.coste +
          conLosPuestos +
          candidato.orden * 10 ** (-3 * (k + 1))
      )
    }
  }
  probar([], 0)
  return (
    (mejor as { elegidos: ReadonlyArray<Candidato> } | null)?.elegidos.map(
      (c) => c.colocado
    ) ?? []
  )
}

/** Los tramos de una polilínea. */
export const tramosDe = (
  puntos: ReadonlyArray<readonly [number, number]>
): ReadonlyArray<Tramo> => {
  const salida: Array<Tramo> = []
  for (let i = 1; i < puntos.length; i++) {
    const a = puntos[i - 1]!
    const b = puntos[i]!
    salida.push([a[0], a[1], b[0], b[1]])
  }
  return salida
}

/** Caja de un texto ya puesto, para tratarlo como obstáculo. */
export const cajaDeTexto = (
  x: number,
  y: number,
  texto: string,
  ancla: "start" | "middle" | "end",
  tamano = TAMANO
) => {
  const ancho = (anchoRotulo(texto) * tamano) / TAMANO
  const x0 = ancla === "start" ? x : ancla === "end" ? x - ancho : x - ancho / 2
  return { x0, y0: y - tamano * 0.78, x1: x0 + ancho, y1: y + tamano * 0.25 }
}
