/**
 * Oráculo legacy: transcripción a TypeScript, línea a línea, del script `Calculo_Salario_IRPF.py`
 * que generó `Auditoria_Integral_Nominas_e_Inflacion_2012_2026.xlsx`. No importa nada de `lib/`:
 * sirve para contrastar el motor, así que no puede compartir código con él.
 *
 * Las cifras son las del original, con sus simplificaciones: no es una fuente normativa. Reproduce
 * también su aritmética de coma flotante, que mezcla números de Python y de NumPy con redondeos
 * distintos. `huellas.json` sella cada hoja del Excel original y `tests/pesadas/excel-legacy.pesada.ts`
 * comprueba que esta transcripción da exactamente las mismas celdas.
 */

export type CeldaLegacy = number | string
export interface HojaLegacy {
  readonly nombre: string
  readonly cabeceras: ReadonlyArray<string>
  readonly filas: Iterable<ReadonlyArray<CeldaLegacy>>
}

type Tramo = readonly [limite: number, tipo: number]

export const ANIOS_LEGACY = Array.from({ length: 15 }, (_, i) => 2012 + i)

/** Ejercicios que la liquidación legacy contrasta euro a euro: todos menos 2026, sin liquidación. */
export const ANIOS_LIQUIDACION_LEGACY = ANIOS_LEGACY.filter(
  (anio) => anio < 2026
)

// ----------------------------------------------------------------------------- aritmética

/** `round(x, n)` de Python: el decimal más cercano al valor binario exacto; en empate, el par. */
const redondearPython = (x: number, n: number): number => {
  const empate =
    Number.isInteger(x * 2 ** (n + 1)) && !Number.isInteger(x * 2 ** n)
  if (!empate) return Number(x.toFixed(n))
  const abajo = Math.floor(x * 10 ** n)
  return (abajo % 2 === 0 ? abajo : abajo + 1) / 10 ** n
}

/** `round(x, 2)` de un `numpy.float64`: multiplica por 100, redondea al par y divide. */
const redondearNumpy = (x: number): number => {
  const cien = x * 100
  const abajo = Math.floor(cien)
  const resto = cien - abajo
  const entero =
    resto > 0.5 || (resto === 0.5 && abajo % 2 !== 0) ? abajo + 1 : abajo
  return entero / 100
}

/** `sum()` de Python 3.12 o posterior sobre `float`: suma compensada de Neumaier. */
const sumar = (valores: ReadonlyArray<number>): number => {
  let suma = 0
  let compensacion = 0
  for (const x of valores) {
    const t = suma + x
    compensacion += Math.abs(suma) >= Math.abs(x) ? suma - t + x : x - t + suma
    suma = t
  }
  return suma + compensacion
}

/** `str()` de un `float` de Python: los enteros llevan `.0`. */
const textoFloat = (x: number): string =>
  Number.isInteger(x) ? `${x}.0` : String(x)

// ------------------------------------------------- 1. inflación acumulada (diciembre a diciembre)

const IPC_ANUAL_DIC: Readonly<Record<number, number>> = {
  2013: 0.003,
  2014: -0.01,
  2015: 0.0,
  2016: 0.016,
  2017: 0.011,
  2018: 0.012,
  2019: 0.008,
  2020: -0.005,
  2021: 0.065,
  2022: 0.057,
  2023: 0.031,
  2024: 0.028,
  2025: 0.029,
  2026: 0.03,
}

const inflacionA2026 = (anioBase: number): number => {
  let multiplicador = 1
  for (let anio = anioBase + 1; anio <= 2026; anio++) {
    multiplicador *= 1 + IPC_ANUAL_DIC[anio]!
  }
  return multiplicador
}

// ------------------------------------------------------------- 2. parámetros de cada ejercicio

const BASE_MAXIMA: Readonly<Record<number, number>> = {
  2012: 39150.0,
  2013: 41108.4,
  2014: 43164.0,
  2015: 43272.0,
  2016: 43704.0,
  2017: 45014.4,
  2018: 45014.4,
  2019: 48841.2,
  2020: 48841.2,
  2021: 48841.2,
  2022: 49672.8,
  2023: 53946.0,
  2024: 56646.0,
  2025: 58914.0,
  2026: 61214.4,
}

const MINIMO_EXENTO: Readonly<Record<number, number>> = {
  2012: 11162,
  2013: 11162,
  2014: 11162,
  2015: 12000,
  2016: 12000,
  2017: 12000,
  2018: 12643,
  2019: 14000,
  2020: 14000,
  2021: 14000,
  2022: 14000,
  2023: 15000,
  2024: 15876,
  2025: 15876,
  2026: 15876,
}

/** Contingencias comunes, desempleo, FOGASA, formación profesional y accidentes: empresa, trabajador. */
const TIPOS_SS = [
  [0.236, 0.047],
  [0.055, 0.0155],
  [0.002, 0.0],
  [0.006, 0.001],
  [0.015, 0.0],
] as const

const meiDe = (anio: number): readonly [number, number] =>
  anio === 2023
    ? [0.005, 0.001]
    : anio === 2024
      ? [0.0058, 0.0012]
      : anio === 2025
        ? [0.0067, 0.0013]
        : anio >= 2026
          ? [0.0075, 0.0015]
          : [0.0, 0.0]

const solidaridadDe = (
  anio: number
): readonly [number, number, number] | null =>
  anio === 2025
    ? [0.0092, 0.01, 0.0117]
    : anio >= 2026
      ? [0.0115, 0.0125, 0.0146]
      : null

const articulo20De = (anio: number): ReadonlyArray<CeldaLegacy> =>
  anio <= 2014
    ? [9180, 4080, 13260, 2652]
    : anio <= 2017
      ? [11250, 3700, 14450, 0]
      : anio === 2018
        ? ["Transitorio", "Transitorio", "Transitorio", "Transitorio"]
        : anio <= 2022
          ? [13115, 5565, 16825, 0]
          : anio === 2023
            ? [14047.5, 6498, 19747.5, 0]
            : [14852, 7302, 19747.5, 0]

const reduccionTrabajo = (anio: number, rn: number): number => {
  const de2015 = () =>
    rn <= 11250 ? 3700 : rn <= 14450 ? 3700 - 1.15625 * (rn - 11250) : 0
  const de2019 = () =>
    rn <= 13115
      ? 5565
      : rn <= 16825
        ? Math.max(0, 5565 - 1.5 * (rn - 13115))
        : 0
  if (anio <= 2014) {
    return rn <= 9180 ? 4080 : rn <= 13260 ? 4080 - 0.35 * (rn - 9180) : 2652
  }
  if (anio <= 2017) return de2015()
  if (anio === 2018) return de2015() / 2 + de2019() / 2
  if (anio <= 2022) return de2019()
  if (anio === 2023) {
    return rn <= 14047.5
      ? 6498
      : rn <= 19747.5
        ? Math.max(0, 6498 - 1.14 * (rn - 14047.5))
        : 0
  }
  return rn <= 14852
    ? 7302
    : rn <= 17673.52
      ? 7302 - 1.75 * (rn - 14852)
      : rn <= 19747.5
        ? 2364.34 - 1.14 * (rn - 17673.52)
        : 0
}

const tramosDe = (anio: number): ReadonlyArray<Tramo> =>
  anio <= 2014
    ? [
        [17707, 0.2475],
        [33007, 0.3],
        [53407, 0.4],
        [120000, 0.47],
        [175000, 0.49],
        [300000, 0.51],
        [Infinity, 0.52],
      ]
    : anio === 2015
      ? [
          [12450, 0.195],
          [20200, 0.245],
          [34000, 0.305],
          [60000, 0.38],
          [Infinity, 0.46],
        ]
      : anio <= 2020
        ? [
            [12450, 0.19],
            [20200, 0.24],
            [35200, 0.3],
            [60000, 0.37],
            [Infinity, 0.45],
          ]
        : [
            [12450, 0.19],
            [20200, 0.24],
            [35200, 0.3],
            [60000, 0.37],
            [300000, 0.45],
            [Infinity, 0.47],
          ]

const deduccionSmi = (anio: number, bruto: number): number => {
  if (anio === 2026) {
    return bruto <= 17094 ? 590.89 : Math.max(0, 590.89 - 0.2 * (bruto - 17094))
  }
  if (anio === 2025) {
    if (bruto <= 16576) return 340
    if (bruto <= 18276) return Math.max(0, 340 - 0.2 * (bruto - 16576))
  }
  return 0
}

const parametrosDe = (anio: number) => ({
  baseMaxima: BASE_MAXIMA[anio]!,
  minimoExento: MINIMO_EXENTO[anio]!,
  mei: meiDe(anio),
  solidaridad: solidaridadDe(anio),
  minimo: anio <= 2014 ? 5151 : 5550,
  gastosFijos: anio <= 2014 ? 0 : 2000,
  tramos: tramosDe(anio),
  tipoEmpresa: sumar(TIPOS_SS.map(([empresa]) => empresa)),
  tipoTrabajador: sumar(TIPOS_SS.map(([, trabajador]) => trabajador)),
})

// ------------------------------------------------------------------ 3 a 5. nómina de un bruto

const calcularNomina = (
  bruto: number,
  anio: number,
  p: ReturnType<typeof parametrosDe>
) => {
  const topado = p.baseMaxima < bruto
  const baseCotizacion = topado ? p.baseMaxima : bruto
  const exceso = Math.max(0, bruto - p.baseMaxima)
  let empresa = baseCotizacion * (p.tipoEmpresa + p.mei[0])
  let trabajador = baseCotizacion * (p.tipoTrabajador + p.mei[1])
  if (p.solidaridad !== null && exceso > 0) {
    const limite1 = p.baseMaxima * 0.1
    const limite2 = p.baseMaxima * 0.5
    const cuota =
      Math.min(exceso, limite1) * p.solidaridad[0] +
      Math.min(Math.max(0, exceso - limite1), limite2 - limite1) *
        p.solidaridad[1] +
      Math.max(0, exceso - limite2) * p.solidaridad[2]
    empresa += cuota * (5 / 6)
    trabajador += cuota * (1 / 6)
  }
  const previo = bruto - trabajador
  return {
    empresa,
    trabajador,
    // Con la base topada y sin solidaridad, las cotizaciones son `float` de Python; si no, de NumPy.
    cotizacionNumpy: !topado || p.solidaridad !== null,
    costeLaboral: bruto + empresa,
    previo,
    reduccion: reduccionTrabajo(anio, previo),
  }
}

const calcularCuotas = (base: number, tramos: ReadonlyArray<Tramo>) => {
  const porTramo = tramos.map(() => 0)
  let total = 0
  let anterior = 0
  if (base <= 0) return { porTramo, total }
  for (const [i, [limite, tipo]] of tramos.entries()) {
    const completo = base > limite
    const cuota = ((completo ? limite : base) - anterior) * tipo
    // El tramo completo sale de números de Python; el último, de NumPy.
    porTramo[i] = completo ? redondearPython(cuota, 2) : redondearNumpy(cuota)
    total += cuota
    if (!completo) break
    anterior = limite
  }
  return { porTramo, total }
}

const calcularRetencion = (
  bruto: number,
  anio: number,
  p: ReturnType<typeof parametrosDe>,
  cuotaIntegra: number
) => {
  const minimo = p.minimo * p.tramos[0]![1]
  const teorica = Math.max(0, cuotaIntegra - minimo)
  const deduccion = deduccionSmi(anio, bruto)
  const trasSmi = Math.max(0, teorica - deduccion)
  const limite = Math.max(0, (bruto - p.minimoExento) * 0.43)
  return {
    minimo,
    teorica,
    deduccion,
    trasSmi,
    limite,
    final: Math.min(trasSmi, limite),
  }
}

// ------------------------------------------------------------------------------------- hojas

const hojaControlGeneral = (): HojaLegacy => ({
  nombre: "CONTROL_GENERAL",
  cabeceras: [
    "Año",
    "Base Máx. Anual",
    "SS Empleador %",
    "SS Empleado %",
    "MEI Empleador %",
    "MEI Empleado %",
    "Gastos Fijos Art.19",
    "Mín. Contribuyente",
    "Mín. Exento Retención",
    "Art.20 Umbral Inf",
    "Art.20 Red. Máxima",
    "Art.20 Umbral Sup",
    "Art.20 Red. Mínima",
  ],
  filas: ANIOS_LEGACY.map((anio) => {
    const p = parametrosDe(anio)
    return [
      anio,
      p.baseMaxima,
      redondearPython(p.tipoEmpresa * 100, 2),
      redondearPython(p.tipoTrabajador * 100, 2),
      redondearPython(p.mei[0] * 100, 3),
      redondearPython(p.mei[1] * 100, 3),
      p.gastosFijos,
      p.minimo,
      p.minimoExento,
      ...articulo20De(anio),
    ]
  }),
})

const hojaControlTramos = (): HojaLegacy => ({
  nombre: "CONTROL_TRAMOS_IRPF",
  cabeceras: ["Año", "Nº Tramo", "Hasta Base", "Tipo %"],
  filas: ANIOS_LEGACY.flatMap((anio) =>
    tramosDe(anio).map(([limite, tipo], i) => [
      anio,
      i + 1,
      limite === Infinity ? "En adelante" : limite,
      redondearPython(tipo * 100, 2),
    ])
  ),
})

const hojaComparativa = (): HojaLegacy => {
  const agregada = (bruto: number, anio: number) => {
    const p = parametrosDe(anio)
    const n = calcularNomina(bruto, anio, p)
    const base = Math.max(0, n.previo - p.gastosFijos - n.reduccion)
    const irpf = calcularRetencion(
      bruto,
      anio,
      p,
      calcularCuotas(base, p.tramos).total
    ).final
    return { ...n, irpf, neto: bruto - n.trabajador - irpf }
  }
  const filas = ANIOS_LEGACY.flatMap((anio) => {
    const inflacion = inflacionA2026(anio)
    return Array.from({ length: 86 }, (_, i) => {
      const bruto2026 = 15000 + 1000 * i
      const nominal = bruto2026 / inflacion
      const n = agregada(nominal, anio)
      const cotizacion = (x: number) =>
        n.cotizacionNumpy ? redondearNumpy(x) : redondearPython(x, 2)
      const neto = n.neto * inflacion
      const neto2026 = agregada(bruto2026, 2026).neto
      const diferencia = neto - neto2026
      return [
        anio,
        bruto2026,
        redondearPython(inflacion, 4),
        `${textoFloat(redondearPython((inflacion - 1) * 100, 2))}%`,
        redondearNumpy(nominal),
        redondearNumpy(n.costeLaboral * inflacion),
        cotizacion(n.empresa * inflacion),
        cotizacion(n.trabajador * inflacion),
        redondearNumpy(n.irpf * inflacion),
        redondearNumpy(neto),
        redondearNumpy(neto2026),
        redondearNumpy(diferencia / 12),
        redondearNumpy(diferencia),
      ]
    })
  })
  return {
    nombre: "COMPARATIVA_INFLACION",
    cabeceras: [
      "Año a Comparar",
      "Salario Equivalente (2026)",
      "Multiplicador IPC Acum.",
      "IPC Acumulado (%)",
      "Salario Bruto Nominal",
      "Coste Lab. (Euros 2026)",
      "SS Emp. (Euros 2026)",
      "SS Tra. (Euros 2026)",
      "IRPF (Euros 2026)",
      "Neto Real en su Año",
      "Neto Real en 2026",
      "Variación Poder Adquisitivo Mensual vs 2026 (12 pagas)",
      "Pérdida/Ganancia Anual Poder Adq.",
    ],
    filas,
  }
}

/** Detalle anual, de 0 a 100.000 € brutos euro a euro. */
const hojaDetalle = (anio: number): HojaLegacy => {
  const p = parametrosDe(anio)
  return {
    nombre: `DAT_${anio}`,
    cabeceras: [
      "Salario Bruto",
      "Cot. Soc. Empresa",
      "Coste Laboral",
      "Cot. Soc. Trab.",
      "Ren. Previo",
      "Gastos Fijos",
      "Red. Ren. Trab.",
      "Base Imponible",
      ...p.tramos.map(
        ([, tipo], i) =>
          `T${i + 1} (${textoFloat(redondearPython(tipo * 100, 1))}%)`
      ),
      "Cuota Íntegra",
      "Cuota Mínimo Personal",
      "Cuota Teórica",
      "Deducción SMI",
      "Cuota tras SMI",
      "Límite 43% (Art 85.3)",
      "IRPF Final",
      "Salario Neto",
    ],
    filas: (function* () {
      for (let bruto = 0; bruto <= 100_000; bruto++) {
        const n = calcularNomina(bruto, anio, p)
        const cotizacion = (x: number) =>
          n.cotizacionNumpy ? redondearNumpy(x) : redondearPython(x, 2)
        const base = Math.max(
          0,
          Math.max(0, n.previo - p.gastosFijos) - n.reduccion
        )
        const cuotas = calcularCuotas(base, p.tramos)
        const r = calcularRetencion(bruto, anio, p, cuotas.total)
        yield [
          bruto,
          cotizacion(n.empresa),
          redondearNumpy(n.costeLaboral),
          cotizacion(n.trabajador),
          redondearNumpy(n.previo),
          p.gastosFijos,
          redondearNumpy(n.reduccion),
          redondearNumpy(base),
          ...cuotas.porTramo,
          redondearNumpy(cuotas.total),
          redondearPython(r.minimo, 2),
          redondearNumpy(r.teorica),
          redondearNumpy(r.deduccion),
          redondearNumpy(r.trasSmi),
          redondearNumpy(r.limite),
          redondearNumpy(r.final),
          redondearNumpy(bruto - n.trabajador - r.final),
        ]
      }
    })(),
  }
}

/** Las 18 hojas del Excel, en su orden. */
export const hojasLegacy = (): ReadonlyArray<HojaLegacy> => [
  hojaControlGeneral(),
  hojaControlTramos(),
  hojaComparativa(),
  ...ANIOS_LEGACY.map(hojaDetalle),
]
