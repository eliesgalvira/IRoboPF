import Decimal from "decimal.js"
import { Option } from "effect"

import type { AnioFiscal } from "../../../normativa/anio-fiscal"
import {
  comoPendiente,
  REFERENCIAS,
  type ReferenciaNormativa,
} from "../procedencia"

/**
 * Parámetros del procedimiento general de retención sobre rendimientos del
 * trabajo (arts. 80 a 86 RIRPF) por período de pago, 2012-2026.
 *
 * Un ejercicio puede tener varios períodos porque la norma cambia los
 * parámetros para los rendimientos que se satisfacen desde una fecha:
 * - 2012: los rendimientos de enero no llevan la escala complementaria
 *   (DA 35.ª.3) y conservan el umbral de vivienda de 22.000 euros; desde
 *   febrero, 33.007,20 euros (DA 23.ª LIRPF).
 * - 2015: la escala cambia el 12 de julio (DA 31.ª.2, RDL 9/2015).
 * - 2018: desde el 5 de julio rigen los cuadros y la reducción de la DA 47.ª.2.
 * - 2023: los rendimientos de enero siguen la normativa de 2022 (DA 47.ª.3).
 * - 2024: hasta el 7 de febrero, cuadros y reducción de 2023 (DT 21.ª RIRPF).
 *
 * En 2012 y 2023 el corte va por el mes de devengo; en 2015, 2018 y 2024 el
 * pagador puede diferir el cambio al mes siguiente (`CORTES_DEVENGO_ENERO` y
 * `VENTANAS_DIFERIMIENTO`).
 */

const d = (valor: Decimal.Value) => new Decimal(valor)

export interface TramoEscala {
  readonly desde: Decimal
  readonly cuotaAcumulada: Decimal
  readonly tipoPorcentaje: Decimal
}

export type EscalaRetencion = ReadonlyArray<TramoEscala>

const escala = (
  filas: ReadonlyArray<readonly [Decimal.Value, Decimal.Value, Decimal.Value]>
): EscalaRetencion =>
  filas.map(([desde, cuotaAcumulada, tipoPorcentaje]) => ({
    desde: d(desde),
    cuotaAcumulada: d(cuotaAcumulada),
    tipoPorcentaje: d(tipoPorcentaje),
  }))

/** Aplica la escala como la tabla del BOE: cuota acumulada más el resto al tipo del tramo. */
export const aplicarEscala = (
  tabla: EscalaRetencion,
  base: Decimal
): Decimal => {
  if (base.lte(0)) {
    return d(0)
  }

  const tramo = [...tabla].reverse().find(({ desde }) => base.gte(desde))

  return tramo === undefined
    ? d(0)
    : tramo.cuotaAcumulada.plus(
        base.minus(tramo.desde).mul(tramo.tipoPorcentaje).div(100)
      )
}

const ESCALA_2012_2014 = escala([
  [0, 0, 24],
  ["17707.20", "4249.73", 28],
  ["33007.20", "8533.73", 37],
  ["53407.20", "16081.73", 43],
  ["120000.20", "44716.72", 44],
  ["175000.20", "68916.72", 45],
])

const ESCALA_COMPLEMENTARIA_2012_2014 = escala([
  [0, 0, "0.75"],
  ["17707.20", "132.80", 2],
  ["33007.20", "438.80", 3],
  ["53407.20", "1050.80", 4],
  ["120000.20", "3714.52", 5],
  ["175000.20", "6464.52", 6],
  ["300000.20", "13964.52", 7],
])

const ESCALA_2015_HASTA_11_JULIO = escala([
  [0, 0, 20],
  [12450, 2490, 25],
  [20200, "4427.50", 31],
  [34000, "8705.50", 39],
  [60000, "18845.50", 47],
])

const ESCALA_2015_DESDE_12_JULIO = escala([
  [0, 0, "19.5"],
  [12450, "2427.75", "24.5"],
  [20200, "4326.5", "30.5"],
  [34000, "8535.5", 38],
  [60000, "18415.5", 46],
])

const ESCALA_2016_2020 = escala([
  [0, 0, 19],
  [12450, "2365.50", 24],
  [20200, "4225.50", 30],
  [35200, "8725.50", 37],
  [60000, "17901.50", 45],
])

const ESCALA_DESDE_2021 = escala([
  [0, 0, 19],
  [12450, "2365.50", 24],
  [20200, "4225.50", 30],
  [35200, "8725.50", 37],
  [60000, "17901.50", 45],
  [300000, "125901.50", 47],
])

/** Reducción por obtención de rendimientos del trabajo (art. 20 LIRPF) sobre el rendimiento neto previo. */
export type ReglaReduccionTrabajo =
  | "art20-2011"
  | "art20-2015"
  | "art20-2018-da47"
  | "art20-2019"
  | "art20-2023"
  | "art20-2024"

const tramoLineal = (
  rnt: Decimal,
  {
    desde,
    hasta,
    importe,
    pendiente,
  }: {
    readonly desde: Decimal.Value
    readonly hasta: Decimal.Value
    readonly importe: Decimal.Value
    readonly pendiente: Decimal.Value
  }
) =>
  rnt.gt(desde) && rnt.lte(hasta)
    ? Option.some(d(importe).minus(rnt.minus(desde).mul(pendiente)))
    : Option.none<Decimal>()

const reduccion2015 = (rnt: Decimal): Decimal =>
  rnt.lte(11250)
    ? d(3700)
    : rnt.lt(14450)
      ? d(3700).minus(rnt.minus(11250).mul("1.15625"))
      : d(0)

const reduccion2019 = (rnt: Decimal): Decimal =>
  rnt.lte(13115)
    ? d(5565)
    : rnt.lt(16825)
      ? d(5565).minus(rnt.minus(13115).mul("1.5"))
      : d(0)

/** Importe de la reducción general antes de incrementos y del tope del rendimiento. */
export const reduccionGeneralTrabajo = (
  regla: ReglaReduccionTrabajo,
  rnt: Decimal
): Decimal => {
  switch (regla) {
    case "art20-2011":
      return rnt.lte(9180)
        ? d(4080)
        : Option.getOrElse(
            tramoLineal(rnt, {
              desde: 9180,
              hasta: 13260,
              importe: 4080,
              pendiente: "0.35",
            }),
            () => d(2652)
          )
    case "art20-2015":
      return reduccion2015(rnt)
    case "art20-2018-da47":
      return reduccion2015(rnt).plus(
        Decimal.max(0, reduccion2019(rnt).minus(reduccion2015(rnt))).div(2)
      )
    case "art20-2019":
      return reduccion2019(rnt)
    case "art20-2023":
      return rnt.lte("14047.5")
        ? d(6498)
        : rnt.lt("19747.5")
          ? d(6498).minus(rnt.minus("14047.5").mul("1.14"))
          : d(0)
    case "art20-2024":
      return rnt.lte(14852)
        ? d(7302)
        : rnt.lte("17673.52")
          ? d(7302).minus(rnt.minus(14852).mul("1.75"))
          : rnt.lt("19747.5")
            ? d("2364.34").minus(rnt.minus("17673.52").mul("1.14"))
            : d(0)
  }
}

export interface ImportesMinimos {
  readonly contribuyente: Decimal
  readonly incrementoMayor65: Decimal
  readonly incrementoMayor75: Decimal
  readonly descendientes: readonly [Decimal, Decimal, Decimal, Decimal]
  readonly incrementoMenor3: Decimal
  readonly ascendiente: Decimal
  readonly incrementoAscendienteMayor75: Decimal
  readonly discapacidad: Decimal
  readonly discapacidadIgualOSuperior65: Decimal
  readonly asistencia: Decimal
  readonly incrementoAnualidades: Decimal
}

const MINIMOS_2012_2014: ImportesMinimos = {
  contribuyente: d(5151),
  incrementoMayor65: d(918),
  incrementoMayor75: d(1122),
  descendientes: [d(1836), d(2040), d(3672), d(4182)],
  incrementoMenor3: d(2244),
  ascendiente: d(918),
  incrementoAscendienteMayor75: d(1122),
  discapacidad: d(2316),
  discapacidadIgualOSuperior65: d(7038),
  asistencia: d(2316),
  incrementoAnualidades: d(1600),
}

const MINIMOS_DESDE_2015: ImportesMinimos = {
  contribuyente: d(5550),
  incrementoMayor65: d(1150),
  incrementoMayor75: d(1400),
  descendientes: [d(2400), d(2700), d(4000), d(4500)],
  incrementoMenor3: d(2800),
  ascendiente: d(1150),
  incrementoAscendienteMayor75: d(1400),
  discapacidad: d(3000),
  discapacidadIgualOSuperior65: d(9000),
  asistencia: d(3000),
  incrementoAnualidades: d(1980),
}

/** Fila del cuadro del art. 81 RIRPF: 0, 1 y 2 o más descendientes. */
export interface FilaLimiteExcluyente {
  readonly sinDescendientes: Option.Option<Decimal>
  readonly unDescendiente: Decimal
  readonly dosOMasDescendientes: Decimal
}

export interface CuadroLimitesExcluyentes {
  readonly situacion1: FilaLimiteExcluyente
  readonly situacion2: FilaLimiteExcluyente
  readonly situacion3: FilaLimiteExcluyente
}

const fila = (
  sinDescendientes: Decimal.Value | undefined,
  unDescendiente: Decimal.Value,
  dosOMasDescendientes: Decimal.Value
): FilaLimiteExcluyente => ({
  sinDescendientes: Option.fromNullishOr(sinDescendientes).pipe(Option.map(d)),
  unDescendiente: d(unDescendiente),
  dosOMasDescendientes: d(dosOMasDescendientes),
})

const CUADRO_2012_2014: CuadroLimitesExcluyentes = {
  situacion1: fila(undefined, 13662, 15617),
  situacion2: fila(13335, 14774, 16952),
  situacion3: fila(11162, 11888, 12519),
}

const CUADRO_2015_2018: CuadroLimitesExcluyentes = {
  situacion1: fila(undefined, 14266, 15803),
  situacion2: fila(13696, 14985, 17138),
  situacion3: fila(12000, 12607, 13275),
}

const CUADRO_2018_DA47_GENERAL: CuadroLimitesExcluyentes = {
  situacion1: fila(undefined, 15168, 16730),
  situacion2: fila(14641, 15845, 17492),
  situacion3: fila(12643, 13455, 14251),
}

const CUADRO_2018_DA47_PRESTACIONES: CuadroLimitesExcluyentes = {
  situacion1: fila(undefined, "15106.5", "16451.5"),
  situacion2: fila(14576, 15733, 17386),
  situacion3: fila(13000, "13561.5", 14184),
}

const CUADRO_2019_2022: CuadroLimitesExcluyentes = {
  situacion1: fila(undefined, 15947, 17100),
  situacion2: fila(15456, 16481, 17634),
  situacion3: fila(14000, 14516, 15093),
}

const CUADRO_2023: CuadroLimitesExcluyentes = {
  situacion1: fila(undefined, 17270, 18617),
  situacion2: fila(16696, 17894, 19241),
  situacion3: fila(15000, 15599, 16272),
}

const CUADRO_DESDE_2024: CuadroLimitesExcluyentes = {
  situacion1: fila(undefined, 17644, 18694),
  situacion2: fila(17197, 18130, 19262),
  situacion3: fila(15876, 16342, 16867),
}

export type RegimenProcedimiento = "tipo-previo-entero-2012-2014" | "desde-2015"

export interface PeriodoRetencionTrabajo {
  readonly id: string
  readonly anio: AnioFiscal
  readonly desde: string
  readonly hasta: string
  readonly regimen: RegimenProcedimiento
  readonly escala: EscalaRetencion
  readonly escalaComplementaria: Option.Option<EscalaRetencion>
  readonly reduccionTrabajo: ReglaReduccionTrabajo
  readonly otrosGastos: boolean
  readonly minimos: ImportesMinimos
  readonly cuadroGeneral: CuadroLimitesExcluyentes
  readonly cuadroPrestaciones: Option.Option<CuadroLimitesExcluyentes>
  readonly umbralLimiteCuota: Decimal
  readonly umbralVivienda: Decimal
  readonly referencias: ReadonlyArray<ReferenciaNormativa>
}

const baseHasta2014 = {
  regimen: "tipo-previo-entero-2012-2014",
  escala: ESCALA_2012_2014,
  escalaComplementaria: Option.some(ESCALA_COMPLEMENTARIA_2012_2014),
  reduccionTrabajo: "art20-2011",
  otrosGastos: false,
  minimos: MINIMOS_2012_2014,
  cuadroGeneral: CUADRO_2012_2014,
  cuadroPrestaciones: Option.none(),
  umbralLimiteCuota: d(22000),
  umbralVivienda: d("33007.2"),
  referencias: [
    REFERENCIAS.rirpfArt83,
    REFERENCIAS.rirpfArt84,
    REFERENCIAS.rirpfArt85,
    REFERENCIAS.rirpfArt85Bis,
    REFERENCIAS.rirpfArt86Hasta2014,
    REFERENCIAS.rirpfArt81Hasta2014,
    REFERENCIAS.lirpfArt20Hasta2014,
    REFERENCIAS.lirpfMinimosHasta2014,
    REFERENCIAS.lirpfDa35,
  ],
} as const

const baseDesde2015 = {
  regimen: "desde-2015",
  escalaComplementaria: Option.none(),
  otrosGastos: true,
  minimos: MINIMOS_DESDE_2015,
  cuadroPrestaciones: Option.none(),
  umbralLimiteCuota: d(22000),
  umbralVivienda: d("33007.2"),
} as const

/** `cuadro` es la redacción del art. 81 RIRPF cuyo cuadro excluyente usa el período. */
const referenciasDesde2015 = (
  cuadro: ReferenciaNormativa,
  ...adicionales: ReadonlyArray<ReferenciaNormativa>
): ReadonlyArray<ReferenciaNormativa> => [
  REFERENCIAS.rirpfArt83,
  REFERENCIAS.rirpfArt84,
  REFERENCIAS.rirpfArt85,
  REFERENCIAS.rirpfArt86Desde2015,
  cuadro,
  REFERENCIAS.lirpfArt19,
  REFERENCIAS.lirpfMinimosDesde2015,
  ...adicionales,
]

const PERIODOS: ReadonlyArray<PeriodoRetencionTrabajo> = [
  {
    ...baseHasta2014,
    id: "2012-enero-sin-complementaria",
    anio: 2012,
    desde: "2012-01-01",
    hasta: "2012-01-31",
    escalaComplementaria: Option.none(),
    // DA 23.ª.2 LIRPF: los rendimientos de enero siguen la cuantía de 2011.
    umbralVivienda: d(22000),
    referencias: [
      ...baseHasta2014.referencias,
      REFERENCIAS.lirpfDa23Vivienda2012,
    ],
  },
  {
    ...baseHasta2014,
    id: "2012-desde-febrero",
    anio: 2012,
    desde: "2012-02-01",
    hasta: "2012-12-31",
    // DA 23.ª.1 LIRPF (RDL 20/2011): 33.007,20 euros desde febrero.
    referencias: [
      ...baseHasta2014.referencias,
      REFERENCIAS.lirpfDa23Vivienda2012,
    ],
  },
  {
    ...baseHasta2014,
    id: "2013",
    anio: 2013,
    desde: "2013-01-01",
    hasta: "2013-12-31",
  },
  {
    ...baseHasta2014,
    id: "2014",
    anio: 2014,
    desde: "2014-01-01",
    hasta: "2014-12-31",
  },
  {
    ...baseDesde2015,
    id: "2015-hasta-11-julio",
    anio: 2015,
    desde: "2015-01-01",
    hasta: "2015-07-11",
    escala: ESCALA_2015_HASTA_11_JULIO,
    reduccionTrabajo: "art20-2015",
    cuadroGeneral: CUADRO_2015_2018,
    referencias: referenciasDesde2015(
      REFERENCIAS.rirpfArt81Desde2015,
      REFERENCIAS.lirpfDa31,
      REFERENCIAS.rirpfDt13,
      REFERENCIAS.lirpfArt20Desde2015
    ),
  },
  {
    ...baseDesde2015,
    id: "2015-desde-12-julio",
    anio: 2015,
    desde: "2015-07-12",
    hasta: "2015-12-31",
    escala: ESCALA_2015_DESDE_12_JULIO,
    reduccionTrabajo: "art20-2015",
    cuadroGeneral: CUADRO_2015_2018,
    referencias: referenciasDesde2015(
      REFERENCIAS.rirpfArt81Desde2015,
      REFERENCIAS.lirpfDa31,
      REFERENCIAS.rirpfDt13,
      REFERENCIAS.lirpfArt20Desde2015
    ),
  },
  ...([2016, 2017] as const).map(
    (anio): PeriodoRetencionTrabajo => ({
      ...baseDesde2015,
      id: String(anio),
      anio,
      desde: `${anio}-01-01`,
      hasta: `${anio}-12-31`,
      escala: ESCALA_2016_2020,
      reduccionTrabajo: "art20-2015",
      cuadroGeneral: CUADRO_2015_2018,
      referencias: referenciasDesde2015(
        REFERENCIAS.rirpfArt81Desde2015,
        REFERENCIAS.lirpfArt101Desde2015,
        REFERENCIAS.lirpfArt20Desde2015
      ),
    })
  ),
  {
    ...baseDesde2015,
    id: "2018-hasta-4-julio",
    anio: 2018,
    desde: "2018-01-01",
    hasta: "2018-07-04",
    escala: ESCALA_2016_2020,
    reduccionTrabajo: "art20-2015",
    cuadroGeneral: CUADRO_2015_2018,
    referencias: referenciasDesde2015(
      REFERENCIAS.rirpfArt81Desde2015,
      REFERENCIAS.lirpfArt101Desde2015,
      REFERENCIAS.lirpfArt20Desde2015,
      REFERENCIAS.lirpfDa47
    ),
  },
  {
    ...baseDesde2015,
    id: "2018-desde-5-julio-da47",
    anio: 2018,
    desde: "2018-07-05",
    hasta: "2018-12-31",
    escala: ESCALA_2016_2020,
    reduccionTrabajo: "art20-2018-da47",
    cuadroGeneral: CUADRO_2018_DA47_GENERAL,
    cuadroPrestaciones: Option.some(CUADRO_2018_DA47_PRESTACIONES),
    referencias: referenciasDesde2015(
      REFERENCIAS.rirpfArt81Desde2015,
      REFERENCIAS.lirpfArt101Desde2015,
      REFERENCIAS.lirpfDa47,
      comoPendiente(
        REFERENCIAS.rirpfArt81Desde2015,
        "La DA 47.ª fija un cuadro propio para pensiones y desempleo; se le suman los 600 y 1.200 euros del art. 81.2 RIRPF, que la DA no desplaza. El algoritmo AEAT de 2018 no se ha cotejado."
      )
    ),
  },
  ...([2019, 2020] as const).map(
    (anio): PeriodoRetencionTrabajo => ({
      ...baseDesde2015,
      id: String(anio),
      anio,
      desde: `${anio}-01-01`,
      hasta: `${anio}-12-31`,
      escala: ESCALA_2016_2020,
      reduccionTrabajo: "art20-2019",
      cuadroGeneral: CUADRO_2019_2022,
      referencias: referenciasDesde2015(
        REFERENCIAS.rirpfArt81Desde2019,
        REFERENCIAS.lirpfArt101Desde2015,
        REFERENCIAS.lirpfArt20Desde2018
      ),
    })
  ),
  ...([2021, 2022] as const).map(
    (anio): PeriodoRetencionTrabajo => ({
      ...baseDesde2015,
      id: String(anio),
      anio,
      desde: `${anio}-01-01`,
      hasta: `${anio}-12-31`,
      escala: ESCALA_DESDE_2021,
      reduccionTrabajo: "art20-2019",
      cuadroGeneral: CUADRO_2019_2022,
      referencias: referenciasDesde2015(
        REFERENCIAS.rirpfArt81Desde2019,
        REFERENCIAS.lirpfArt101Desde2021,
        REFERENCIAS.lirpfArt20Desde2018
      ),
    })
  ),
  {
    ...baseDesde2015,
    id: "2023-enero-normativa-2022",
    anio: 2023,
    desde: "2023-01-01",
    hasta: "2023-01-31",
    escala: ESCALA_DESDE_2021,
    reduccionTrabajo: "art20-2019",
    cuadroGeneral: CUADRO_2019_2022,
    referencias: referenciasDesde2015(
      REFERENCIAS.rirpfArt81Desde2019,
      REFERENCIAS.lirpfArt101Desde2021,
      REFERENCIAS.lirpfArt20Desde2018,
      REFERENCIAS.lirpfDa47
    ),
  },
  {
    ...baseDesde2015,
    id: "2023-desde-febrero",
    anio: 2023,
    desde: "2023-02-01",
    hasta: "2023-12-31",
    escala: ESCALA_DESDE_2021,
    reduccionTrabajo: "art20-2023",
    cuadroGeneral: CUADRO_2023,
    umbralLimiteCuota: d(35200),
    referencias: referenciasDesde2015(
      REFERENCIAS.rirpfArt81Desde2023,
      REFERENCIAS.lirpfArt101Desde2021,
      REFERENCIAS.lirpfArt20Desde2023,
      REFERENCIAS.lirpfDa47
    ),
  },
  {
    ...baseDesde2015,
    id: "2024-hasta-7-febrero",
    anio: 2024,
    desde: "2024-01-01",
    hasta: "2024-02-07",
    escala: ESCALA_DESDE_2021,
    reduccionTrabajo: "art20-2023",
    cuadroGeneral: CUADRO_2023,
    umbralLimiteCuota: d(35200),
    referencias: referenciasDesde2015(
      REFERENCIAS.rirpfArt81Desde2023,
      REFERENCIAS.lirpfArt101Desde2021,
      REFERENCIAS.lirpfArt20Desde2023,
      REFERENCIAS.rirpfDt21
    ),
  },
  {
    ...baseDesde2015,
    id: "2024-desde-8-febrero",
    anio: 2024,
    desde: "2024-02-08",
    hasta: "2024-12-31",
    escala: ESCALA_DESDE_2021,
    reduccionTrabajo: "art20-2024",
    cuadroGeneral: CUADRO_DESDE_2024,
    umbralLimiteCuota: d(35200),
    referencias: referenciasDesde2015(
      REFERENCIAS.rirpfArt81,
      REFERENCIAS.lirpfArt101Desde2021,
      REFERENCIAS.lirpfArt20Desde2024,
      REFERENCIAS.rirpfDt21
    ),
  },
  ...([2025, 2026] as const).map(
    (anio): PeriodoRetencionTrabajo => ({
      ...baseDesde2015,
      id: String(anio),
      anio,
      desde: `${anio}-01-01`,
      hasta: `${anio}-12-31`,
      escala: ESCALA_DESDE_2021,
      reduccionTrabajo: "art20-2024",
      cuadroGeneral: CUADRO_DESDE_2024,
      umbralLimiteCuota: d(35200),
      referencias: referenciasDesde2015(
        REFERENCIAS.rirpfArt81,
        REFERENCIAS.lirpfArt101Desde2021,
        REFERENCIAS.lirpfArt20Desde2024
      ),
    })
  ),
]

/** Período de parámetros aplicable a un pago; `Option.none()` si la fecha no cae en el ejercicio. */
export const periodoRetencionTrabajo = (
  anio: AnioFiscal,
  fechaPago: string
): Option.Option<PeriodoRetencionTrabajo> =>
  Option.fromNullishOr(
    PERIODOS.find(
      (periodo) =>
        periodo.anio === anio &&
        fechaPago >= periodo.desde &&
        fechaPago <= periodo.hasta
    )
  )

export const periodosDelEjercicio = (
  anio: AnioFiscal
): ReadonlyArray<PeriodoRetencionTrabajo> =>
  PERIODOS.filter((periodo) => periodo.anio === anio)

export const periodoPorId = (
  id: string
): Option.Option<PeriodoRetencionTrabajo> =>
  Option.fromNullishOr(PERIODOS.find((periodo) => periodo.id === id))

/**
 * Ejercicios en que los rendimientos de enero siguen la normativa anterior
 * aunque se paguen después, y los de febrero en adelante la nueva salvo que
 * correspondan a enero: el corte va por el mes de devengo, no por la fecha de
 * pago (DA 35.ª.3 y DA 23.ª.2 LIRPF en 2012; DA 47.ª.3 LIRPF en 2023).
 */
export interface CorteDevengoEnero {
  readonly anio: AnioFiscal
  readonly periodoEnero: string
  readonly periodoResto: string
  readonly referencias: ReadonlyArray<ReferenciaNormativa>
}

export const CORTES_DEVENGO_ENERO: ReadonlyArray<CorteDevengoEnero> = [
  {
    anio: 2012,
    periodoEnero: "2012-enero-sin-complementaria",
    periodoResto: "2012-desde-febrero",
    referencias: [REFERENCIAS.lirpfDa35, REFERENCIAS.lirpfDa23Vivienda2012],
  },
  {
    anio: 2023,
    periodoEnero: "2023-enero-normativa-2022",
    periodoResto: "2023-desde-febrero",
    referencias: [REFERENCIAS.lirpfDa47],
  },
]

/**
 * Pagos entre la entrada en vigor del cambio y el fin de ese mes: a opción del
 * pagador, la regularización se difiere al mes siguiente y esos pagos siguen
 * la normativa anterior (DA 31.ª.2 LIRPF en 2015, DA 47.ª.2 en 2018 y DT 21.ª
 * RIRPF en 2024).
 */
export interface VentanaDiferimiento {
  readonly anio: AnioFiscal
  readonly desde: string
  readonly hasta: string
  readonly periodoDiferido: string
  readonly referencia: ReferenciaNormativa
}

export const VENTANAS_DIFERIMIENTO: ReadonlyArray<VentanaDiferimiento> = [
  {
    anio: 2015,
    desde: "2015-07-12",
    hasta: "2015-07-31",
    periodoDiferido: "2015-hasta-11-julio",
    referencia: REFERENCIAS.lirpfDa31,
  },
  {
    anio: 2018,
    desde: "2018-07-05",
    hasta: "2018-07-31",
    periodoDiferido: "2018-hasta-4-julio",
    referencia: REFERENCIAS.lirpfDa47,
  },
  {
    anio: 2024,
    desde: "2024-02-08",
    hasta: "2024-02-29",
    periodoDiferido: "2024-hasta-7-febrero",
    referencia: REFERENCIAS.rirpfDt21,
  },
]
