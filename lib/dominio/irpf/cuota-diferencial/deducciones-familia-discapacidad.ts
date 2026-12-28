import Decimal from "decimal.js"
import { Effect } from "effect"

import type { AnioFiscal } from "../../normativa/anio-fiscal"
import {
  entradaInvalida,
  exigirEnteroPositivo,
  exigirImporteDeclarado,
  exigirMeses,
  exigirNoNegativo,
} from "./errores"
import {
  procedencia,
  REFERENCIAS,
  TESTIGOS,
  type ProcedenciaPaso,
} from "./procedencia"
import { liquidarHalfUp, type ImporteLiquidado } from "./redondeo"

/**
 * Deducciones por familia numerosa o personas con discapacidad a cargo
 * (art. 81 bis LIRPF, desde 2015; art. 60 bis RIRPF y DA 42.ª LIRPF).
 *
 * Cada mes en que se cumplen los requisitos vale 100 euros (1.200 / 12) entre
 * los contribuyentes con derecho. En familia numerosa especial se dobla, y
 * desde el 5 de julio de 2018 suma 50 euros mensuales (600 / 12) por hijo que
 * exceda del mínimo de la categoría; esos incrementos no cuentan para el
 * límite. El límite de cotizaciones sólo alcanza a los meses en que el derecho
 * nace del alta en la Seguridad Social, no a los de prestaciones o pensiones.
 */

export type TipoDeduccionArt81Bis =
  | "descendiente_discapacidad"
  | "ascendiente_discapacidad"
  | "conyuge_discapacidad"
  | "familia_numerosa"
  | "ascendiente_separado_dos_hijos"

export type ViaDerechoArt81Bis =
  | "alta_seguridad_social"
  | "prestacion_desempleo_o_pension"

export interface MesDeduccionArt81Bis {
  readonly mes: number
  readonly via: ViaDerechoArt81Bis
  /** Familia numerosa de categoría especial el último día del mes. */
  readonly familiaNumerosaEspecial: boolean
  /** Hijos que exceden del mínimo exigido para la categoría el último día del mes. */
  readonly hijosQueExcedenMinimo: number
}

export interface DeduccionArt81BisDeclarada {
  readonly tipo: TipoDeduccionArt81Bis
  readonly identificador: string
  /**
   * Persona que genera el derecho: el descendiente o ascendiente con
   * discapacidad, el cónyuge, o el título de familia numerosa. Un mismo
   * beneficiario no puede figurar dos veces en el mismo mes.
   */
  readonly beneficiario: string
  readonly meses: ReadonlyArray<MesDeduccionArt81Bis>
  /** Contribuyentes con derecho que prorratean; 1 cuando se ha cedido el derecho a este contribuyente. */
  readonly contribuyentesConDerecho: number
  readonly cesionDerecho: boolean
  /** Cotizaciones y cuotas íntegras computables (las de todos los cedentes si hay cesión). */
  readonly cotizacionesComputables: Decimal
  readonly abonoAnticipadoPercibido: Decimal
}

export interface DeduccionArt81BisCalculada {
  readonly tipo: TipoDeduccionArt81Bis
  readonly identificador: string
  readonly beneficiario: string
  readonly importeLimitable: Decimal
  readonly importeNoLimitable: Decimal
  readonly deduccion: Decimal
  readonly abonoAnticipado: Decimal
}

export interface TotalDeduccionArt81Bis {
  readonly tipo: TipoDeduccionArt81Bis
  readonly deduccion: ImporteLiquidado
  readonly abonoAnticipado: Decimal
}

export interface DeduccionesArt81Bis {
  readonly _tag: "DeduccionesArt81Bis"
  readonly detalle: ReadonlyArray<DeduccionArt81BisCalculada>
  readonly porTipo: ReadonlyArray<TotalDeduccionArt81Bis>
  readonly procedencia: ProcedenciaPaso
}

const d = (valor: Decimal.Value) => new Decimal(valor)
const CERO = d(0)
const MENSUAL = d(1200).div(12)
const MENSUAL_HIJO_EXCEDENTE = d(600).div(12)

export const TIPOS_DEDUCCION_ART_81_BIS: ReadonlyArray<TipoDeduccionArt81Bis> =
  [
    "descendiente_discapacidad",
    "ascendiente_discapacidad",
    "conyuge_discapacidad",
    "familia_numerosa",
    "ascendiente_separado_dos_hijos",
  ]

/** Desde el 5-7-2018 (Ley 6/2018): cónyuge con discapacidad e incremento por hijo excedente. */
const rigeReformaJulio2018 = (anio: AnioFiscal, mes: number) =>
  anio > 2018 || (anio === 2018 && mes >= 7)

/**
 * Clave del derecho que no puede repetirse en un mes: cada descendiente o
 * ascendiente con discapacidad por separado; el cónyuge y el título familiar
 * (familia numerosa o ascendiente separado con dos hijos) son únicos.
 */
const claveBeneficiario = (deduccion: DeduccionArt81BisDeclarada) => {
  switch (deduccion.tipo) {
    case "descendiente_discapacidad":
    case "ascendiente_discapacidad":
      return `${deduccion.tipo}|${deduccion.beneficiario.trim()}`
    case "conyuge_discapacidad":
      return "conyuge"
    case "familia_numerosa":
    case "ascendiente_separado_dos_hijos":
      return "titulo_familiar"
  }
}

const validar = Effect.fn("Art81Bis.validar")(function* (
  anio: AnioFiscal,
  deducciones: ReadonlyArray<DeduccionArt81BisDeclarada>
) {
  if (deducciones.length > 0 && anio < 2015) {
    return yield* Effect.fail(
      entradaInvalida(
        "deduccionesArt81Bis",
        "Las deducciones del art. 81 bis LIRPF rigen desde el 1 de enero de 2015."
      )
    )
  }

  const tipos = new Set(deducciones.map(({ tipo }) => tipo))

  if (
    tipos.has("familia_numerosa") &&
    tipos.has("ascendiente_separado_dos_hijos")
  ) {
    return yield* Effect.fail(
      entradaInvalida(
        "deduccionesArt81Bis",
        "La deducción por familia numerosa y la de ascendiente separado con dos hijos son incompatibles."
      )
    )
  }

  if (deducciones.some(({ beneficiario }) => beneficiario.trim() === "")) {
    return yield* Effect.fail(
      entradaInvalida(
        "deduccionesArt81Bis.beneficiario",
        "Cada deducción debe identificar al beneficiario que genera el derecho."
      )
    )
  }

  const ocupados = new Set<string>()

  for (const deduccion of deducciones) {
    for (const { mes } of deduccion.meses) {
      const clave = `${claveBeneficiario(deduccion)}|${mes}`

      if (ocupados.has(clave)) {
        return yield* Effect.fail(
          entradaInvalida(
            `deduccionesArt81Bis.${deduccion.identificador}.beneficiario`,
            `El beneficiario «${deduccion.beneficiario.trim()}» ya genera esta deducción en el mes ${mes}: un mismo beneficiario sólo da derecho a 1.200 euros anuales (art. 81 bis.1 LIRPF), que se prorratean entre contribuyentes en lugar de declararse dos veces.`
          )
        )
      }

      ocupados.add(clave)
    }
  }

  for (const deduccion of deducciones) {
    const campo = `deduccionesArt81Bis.${deduccion.identificador}`

    yield* exigirEnteroPositivo(
      `${campo}.contribuyentesConDerecho`,
      deduccion.contribuyentesConDerecho
    )
    yield* exigirNoNegativo(
      `${campo}.cotizacionesComputables`,
      deduccion.cotizacionesComputables
    )
    yield* exigirImporteDeclarado(
      `${campo}.abonoAnticipadoPercibido`,
      deduccion.abonoAnticipadoPercibido
    )
    yield* exigirMeses(
      `${campo}.meses`,
      deduccion.meses.map(({ mes }) => mes)
    )

    if (deduccion.cesionDerecho && deduccion.contribuyentesConDerecho !== 1) {
      return yield* Effect.fail(
        entradaInvalida(
          `${campo}.contribuyentesConDerecho`,
          "Con cesión del derecho la deducción no se prorratea: debe ser 1."
        )
      )
    }

    if (deduccion.tipo === "conyuge_discapacidad" && anio < 2018) {
      return yield* Effect.fail(
        entradaInvalida(
          campo,
          "La deducción por cónyuge con discapacidad rige desde el 5 de julio de 2018."
        )
      )
    }

    const datosFamiliaNumerosaFueraDeLugar = deduccion.meses.some(
      (mes) =>
        deduccion.tipo !== "familia_numerosa" &&
        (mes.familiaNumerosaEspecial || mes.hijosQueExcedenMinimo !== 0)
    )
    const hijosInvalidos = deduccion.meses.some(
      ({ hijosQueExcedenMinimo }) =>
        !Number.isInteger(hijosQueExcedenMinimo) || hijosQueExcedenMinimo < 0
    )

    if (datosFamiliaNumerosaFueraDeLugar || hijosInvalidos) {
      return yield* Effect.fail(
        entradaInvalida(
          `${campo}.meses`,
          "La categoría especial y los hijos excedentes sólo existen en familia numerosa y deben ser enteros no negativos."
        )
      )
    }
  }
})

const calcularDeduccion = (
  anio: AnioFiscal,
  deduccion: DeduccionArt81BisDeclarada
): DeduccionArt81BisCalculada => {
  const contribuyentes = d(deduccion.contribuyentesConDerecho)
  const mesesComputables = deduccion.meses.filter(
    ({ mes }) =>
      deduccion.tipo !== "conyuge_discapacidad" ||
      rigeReformaJulio2018(anio, mes)
  )
  const baseMensual = MENSUAL.div(contribuyentes)
  const importeAlta = mesesComputables
    .filter(({ via }) => via === "alta_seguridad_social")
    .reduce((total) => total.plus(baseMensual), CERO)
  const importePrestaciones = mesesComputables
    .filter(({ via }) => via === "prestacion_desempleo_o_pension")
    .reduce((total) => total.plus(baseMensual), CERO)
  const incrementos = mesesComputables.reduce((total, mes) => {
    const especial = mes.familiaNumerosaEspecial ? baseMensual : CERO
    const excedentes = rigeReformaJulio2018(anio, mes.mes)
      ? MENSUAL_HIJO_EXCEDENTE.mul(mes.hijosQueExcedenMinimo).div(
          contribuyentes
        )
      : CERO

    return total.plus(especial).plus(excedentes)
  }, CERO)
  const importeLimitado = Decimal.min(
    importeAlta,
    deduccion.cotizacionesComputables
  )
  const importeNoLimitable = importePrestaciones.plus(incrementos)

  return {
    tipo: deduccion.tipo,
    identificador: deduccion.identificador,
    beneficiario: deduccion.beneficiario.trim(),
    importeLimitable: importeAlta,
    importeNoLimitable,
    deduccion: importeLimitado.plus(importeNoLimitable),
    abonoAnticipado: deduccion.abonoAnticipadoPercibido,
  }
}

export const calcularDeduccionesArt81Bis = Effect.fn(
  "CuotaDiferencial.deduccionesArt81Bis"
)(function* (
  anio: AnioFiscal,
  deducciones: ReadonlyArray<DeduccionArt81BisDeclarada>
) {
  yield* validar(anio, deducciones)

  const detalle = deducciones.map((deduccion) =>
    calcularDeduccion(anio, deduccion)
  )

  return {
    _tag: "DeduccionesArt81Bis",
    detalle,
    porTipo: TIPOS_DEDUCCION_ART_81_BIS.flatMap(
      (tipo): ReadonlyArray<TotalDeduccionArt81Bis> => {
        const delTipo = detalle.filter((calculada) => calculada.tipo === tipo)

        return delTipo.length === 0
          ? []
          : [
              {
                tipo,
                deduccion: liquidarHalfUp(
                  delTipo.reduce(
                    (total, calculada) => total.plus(calculada.deduccion),
                    CERO
                  )
                ),
                abonoAnticipado: delTipo.reduce(
                  (total, calculada) => total.plus(calculada.abonoAnticipado),
                  CERO
                ),
              },
            ]
      }
    ),
    procedencia: procedencia(
      [
        REFERENCIAS.lirpfArt81Bis2015,
        ...(anio >= 2018 ? [REFERENCIAS.lirpfArt81Bis2018] : []),
        REFERENCIAS.lirpfDa42,
      ],
      [TESTIGOS.manualRenta2025]
    ),
  } satisfies DeduccionesArt81Bis
})
