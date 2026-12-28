import Decimal from "decimal.js"
import { Effect, Option } from "effect"

import type { AnioFiscal } from "../../normativa/anio-fiscal"
import {
  aniversario,
  aniversarioIso,
  leerFechaIso,
  MESES_DEL_ANIO,
  ultimoDiaDelMes,
  type FechaCivil,
} from "./calendario"
import {
  entradaInvalida,
  exigirEnteroPositivo,
  exigirImporteDeclarado,
  exigirMeses,
  exigirNoNegativo,
} from "./errores"
import {
  comoPendiente,
  procedencia,
  REFERENCIAS,
  TESTIGOS,
  type ProcedenciaPaso,
} from "./procedencia"
import { liquidarHalfUp, type ImporteLiquidado } from "./redondeo"

/**
 * Deducción por maternidad (art. 81 LIRPF y art. 60 RIRPF), en tres regímenes:
 * - 2012-2017: 100 euros por mes con alta en la Seguridad Social algún día del
 *   mes y el hijo menor de tres años el último día; límite por hijo, las
 *   cotizaciones devengadas tras el nacimiento.
 * - 2018-2022: además, incremento de hasta 1.000 euros por gastos de custodia
 *   por meses completos, con el límite menor de cotizaciones y gasto efectivo
 *   no subvencionado (art. 60.1 RIRPF, redacción del RD 1461/2018).
 * - Desde 2023 (Ley 31/2022): el requisito se cumple al nacer (alta o
 *   prestación por desempleo) o al llegar a 30 días cotizados tras un alta
 *   posterior, que suma 150 euros ese mes; desaparece el límite de cotizaciones
 *   y se excluyen los meses con complemento de ayuda para la infancia salvo el
 *   régimen transitorio de la DT 37.ª.
 */

export type VinculoHijoMaternidad = "naturaleza" | "adopcion_o_acogimiento"

export type RequisitoMaternidadDesde2023 =
  | {
      readonly _tag: "AlNacimiento"
      readonly via: "alta_seguridad_social" | "prestacion_desempleo"
    }
  | {
      readonly _tag: "AltaPosterior"
      readonly fechaTreintaDiasCotizados: string
    }
  | { readonly _tag: "SinRequisito" }

export interface GastosCustodia {
  readonly mesesConGastoMesCompleto: ReadonlyArray<number>
  readonly gastoEfectivoNoSubvencionado: Decimal
  /** Mes en que el menor puede empezar el segundo ciclo de educación infantil en el año en que cumple tres años. */
  readonly mesInicioSegundoCiclo: number
}

export interface HijoMaternidad {
  readonly identificador: string
  readonly vinculo: VinculoHijoMaternidad
  /** Nacimiento, o inscripción (resolución) en adopción y acogimiento. */
  readonly fechaNacimientoOInscripcion: string
  /**
   * Fecha real de nacimiento del menor cuando `vinculo === "adopcion_o_acogimiento"`
   * y existen `gastosCustodia` (art. 81.2 LIRPF: el incremento de custodia exige
   * menor de 3 años de edad real, no 3 años desde la inscripción).
   */
  readonly fechaNacimientoMenor?: string
  readonly derechoMinimoDescendientes: boolean
  readonly contribuyentesConDerecho: number
  /** Hasta 2022: cotizaciones y cuotas íntegras devengadas en el ejercicio tras el nacimiento o la adopción. */
  readonly cotizacionesPosterioresAlNacimiento: Decimal
  readonly requisitoDesde2023: RequisitoMaternidadDesde2023
  readonly mesesConComplementoAyudaInfancia: ReadonlyArray<number>
  readonly derechoTransitorioComplemento2022: boolean
  readonly gastosCustodia: Option.Option<GastosCustodia>
}

export interface EntradaDeduccionMaternidad {
  readonly anio: AnioFiscal
  /** Hasta 2022: meses con alta en la Seguridad Social o mutualidad algún día del mes. */
  readonly mesesConAltaSeguridadSocial: ReadonlyArray<number>
  readonly hijos: ReadonlyArray<HijoMaternidad>
  readonly abonoAnticipadoPercibido: Decimal
}

export interface DeduccionMaternidadHijo {
  readonly identificador: string
  readonly mesesConDerecho: ReadonlyArray<number>
  readonly incrementoAltaPosterior: Decimal
  readonly importeAntesDeLimite: Decimal
  readonly limiteCotizaciones: Option.Option<Decimal>
  readonly deduccion: Decimal
  readonly mesesIncrementoCustodia: ReadonlyArray<number>
  readonly incrementoCustodia: Decimal
}

export interface DeduccionMaternidad {
  readonly _tag: "DeduccionMaternidad"
  readonly anio: AnioFiscal
  readonly hijos: ReadonlyArray<DeduccionMaternidadHijo>
  readonly deduccion: ImporteLiquidado
  readonly incrementoCustodia: ImporteLiquidado
  readonly abonoAnticipado: Decimal
  readonly procedencia: ProcedenciaPaso
}

const d = (valor: Decimal.Value) => new Decimal(valor)
const CERO = d(0)
const MENSUAL = d(1200).div(12)
const MENSUAL_CUSTODIA = d(1000).div(12)

/** Meses del ejercicio en que, el último día, el menor existe y no han pasado tres años desde la fecha. */
const mesesDentroDeTresAnios = (
  anio: AnioFiscal,
  fecha: FechaCivil
): ReadonlyArray<number> => {
  const inicio = ultimoDiaDelMes(fecha.anio, fecha.mes)
  const tercerAniversario = aniversarioIso(fecha, 3)

  return MESES_DEL_ANIO.filter((mes) => {
    const ultimoDia = ultimoDiaDelMes(anio, mes)

    return ultimoDia >= inicio && ultimoDia < tercerAniversario
  })
}

/** Primer mes del ejercicio desde el que se cumple el requisito de la Ley 31/2022, si se cumple. */
const mesInicioRequisito2023 = (
  anio: AnioFiscal,
  hijo: HijoMaternidad,
  fecha: FechaCivil
): Option.Option<number> => {
  const desde = (fechaRequisito: FechaCivil) =>
    fechaRequisito.anio < anio
      ? Option.some(1)
      : fechaRequisito.anio === anio
        ? Option.some(fechaRequisito.mes)
        : Option.none<number>()

  switch (hijo.requisitoDesde2023._tag) {
    case "AlNacimiento":
      return desde(fecha)
    case "AltaPosterior":
      return Option.flatMap(
        leerFechaIso(hijo.requisitoDesde2023.fechaTreintaDiasCotizados),
        desde
      )
    case "SinRequisito":
      return Option.none()
  }
}

const validar = Effect.fn("Maternidad.validar")(function* (
  entrada: EntradaDeduccionMaternidad
) {
  yield* exigirMeses(
    "mesesConAltaSeguridadSocial",
    entrada.mesesConAltaSeguridadSocial
  )
  yield* exigirImporteDeclarado(
    "abonoAnticipadoPercibido",
    entrada.abonoAnticipadoPercibido
  )

  const identificadores = entrada.hijos.map(({ identificador }) =>
    identificador.trim()
  )

  if (
    identificadores.some((identificador) => identificador.length === 0) ||
    new Set(identificadores).size !== identificadores.length
  ) {
    return yield* Effect.fail(
      entradaInvalida(
        "hijos.identificador",
        "Cada hijo necesita un identificador propio y no repetido: un mismo menor no puede generar dos deducciones."
      )
    )
  }

  for (const hijo of entrada.hijos) {
    yield* exigirEnteroPositivo(
      `hijos.${hijo.identificador}.contribuyentesConDerecho`,
      hijo.contribuyentesConDerecho
    )
    yield* exigirNoNegativo(
      `hijos.${hijo.identificador}.cotizacionesPosterioresAlNacimiento`,
      hijo.cotizacionesPosterioresAlNacimiento
    )
    yield* exigirMeses(
      `hijos.${hijo.identificador}.mesesConComplementoAyudaInfancia`,
      hijo.mesesConComplementoAyudaInfancia
    )

    if (Option.isNone(leerFechaIso(hijo.fechaNacimientoOInscripcion))) {
      return yield* Effect.fail(
        entradaInvalida(
          `hijos.${hijo.identificador}.fechaNacimientoOInscripcion`,
          "Debe ser una fecha AAAA-MM-DD válida."
        )
      )
    }

    if (
      hijo.requisitoDesde2023._tag === "AltaPosterior" &&
      Option.isNone(
        leerFechaIso(hijo.requisitoDesde2023.fechaTreintaDiasCotizados)
      )
    ) {
      return yield* Effect.fail(
        entradaInvalida(
          `hijos.${hijo.identificador}.requisitoDesde2023`,
          "La fecha en que se alcanzan 30 días cotizados debe ser AAAA-MM-DD."
        )
      )
    }

    if (Option.isSome(hijo.gastosCustodia)) {
      const gastos = hijo.gastosCustodia.value

      if (entrada.anio < 2018) {
        return yield* Effect.fail(
          entradaInvalida(
            `hijos.${hijo.identificador}.gastosCustodia`,
            "El incremento por gastos de custodia rige desde el 1 de enero de 2018 (Ley 6/2018)."
          )
        )
      }

      if (hijo.vinculo === "adopcion_o_acogimiento") {
        if (
          hijo.fechaNacimientoMenor === undefined ||
          Option.isNone(leerFechaIso(hijo.fechaNacimientoMenor))
        ) {
          return yield* Effect.fail(
            entradaInvalida(
              `hijos.${hijo.identificador}.fechaNacimientoMenor`,
              "Para el incremento por gastos de custodia de hijos adoptados o acogidos (art. 81.2 LIRPF) es obligatoria la fecha real de nacimiento del menor (AAAA-MM-DD)."
            )
          )
        }
      }

      yield* exigirMeses(
        `hijos.${hijo.identificador}.gastosCustodia.mesesConGastoMesCompleto`,
        gastos.mesesConGastoMesCompleto
      )
      yield* exigirMeses(
        `hijos.${hijo.identificador}.gastosCustodia.mesInicioSegundoCiclo`,
        [gastos.mesInicioSegundoCiclo]
      )
      yield* exigirNoNegativo(
        `hijos.${hijo.identificador}.gastosCustodia.gastoEfectivoNoSubvencionado`,
        gastos.gastoEfectivoNoSubvencionado
      )
    }
  }
})

const fechaDe = (valor: string): FechaCivil =>
  Option.getOrElse(leerFechaIso(valor), () => ({ anio: 0, mes: 1, dia: 1 }))

const calcularHijo = (
  entrada: EntradaDeduccionMaternidad,
  hijo: HijoMaternidad
): DeduccionMaternidadHijo => {
  const anio = entrada.anio
  const fecha = fechaDe(hijo.fechaNacimientoOInscripcion)
  const ventana = hijo.derechoMinimoDescendientes
    ? mesesDentroDeTresAnios(anio, fecha)
    : []
  const regimen2023 = anio >= 2023
  const inicioRequisito = regimen2023
    ? mesInicioRequisito2023(anio, hijo, fecha)
    : Option.none<number>()
  const sinComplemento = (mes: number) =>
    hijo.derechoTransitorioComplemento2022 ||
    !hijo.mesesConComplementoAyudaInfancia.includes(mes)
  const cumpleRequisitoMadre = (mes: number) =>
    regimen2023
      ? Option.match(inicioRequisito, {
          onNone: () => false,
          onSome: (inicio) => mes >= inicio,
        }) && sinComplemento(mes)
      : entrada.mesesConAltaSeguridadSocial.includes(mes)
  const mesesConDerecho = ventana.filter(cumpleRequisitoMadre)
  const mesAltaPosterior =
    regimen2023 && hijo.requisitoDesde2023._tag === "AltaPosterior"
      ? Option.filter(
          leerFechaIso(hijo.requisitoDesde2023.fechaTreintaDiasCotizados),
          (fechaRequisito) => fechaRequisito.anio === anio
        ).pipe(Option.map(({ mes }) => mes))
      : Option.none<number>()
  const incrementoAltaPosterior = Option.match(mesAltaPosterior, {
    onNone: () => CERO,
    onSome: (mes) => (mesesConDerecho.includes(mes) ? d(150) : CERO),
  })
  const contribuyentes = d(hijo.contribuyentesConDerecho)
  const importeAntesDeLimite = MENSUAL.mul(mesesConDerecho.length)
    .plus(incrementoAltaPosterior)
    .div(contribuyentes)
  const limiteCotizaciones = regimen2023
    ? Option.none<Decimal>()
    : Option.some(hijo.cotizacionesPosterioresAlNacimiento)
  const deduccion = Option.match(limiteCotizaciones, {
    onNone: () => importeAntesDeLimite,
    onSome: (limite) => Decimal.min(importeAntesDeLimite, limite),
  })

  const custodia = Option.map(hijo.gastosCustodia, (gastos) => {
    const fechaNacimientoReal =
      hijo.vinculo === "adopcion_o_acogimiento" &&
      hijo.fechaNacimientoMenor !== undefined
        ? fechaDe(hijo.fechaNacimientoMenor)
        : fecha
    const mesesMenor3EdadReal =
      hijo.vinculo === "adopcion_o_acogimiento"
        ? mesesDentroDeTresAnios(anio, fechaNacimientoReal)
        : ventana
    const tercerAniversario = aniversario(fechaNacimientoReal, 3)
    // La ampliación del art. 81.2 también exige el derecho al mínimo por el menor
    // y edad real inferior a tres años (o hasta el inicio del segundo ciclo infantil).
    const ampliacion =
      hijo.derechoMinimoDescendientes && tercerAniversario.anio === anio
        ? MESES_DEL_ANIO.filter(
            (mes) =>
              mes >= tercerAniversario.mes &&
              mes < gastos.mesInicioSegundoCiclo &&
              cumpleRequisitoMadre(mes) &&
              (hijo.vinculo !== "adopcion_o_acogimiento" ||
                ventana.includes(mes))
          )
        : []
    const meses = MESES_DEL_ANIO.filter(
      (mes) =>
        ((mesesConDerecho.includes(mes) && mesesMenor3EdadReal.includes(mes)) ||
          ampliacion.includes(mes)) &&
        gastos.mesesConGastoMesCompleto.includes(mes)
    )
    const limites = [
      gastos.gastoEfectivoNoSubvencionado,
      ...Option.toArray(limiteCotizaciones),
    ]

    return {
      meses,
      importe: Decimal.min(
        MENSUAL_CUSTODIA.mul(meses.length).div(contribuyentes),
        ...limites
      ),
    }
  })

  return {
    identificador: hijo.identificador,
    mesesConDerecho,
    incrementoAltaPosterior,
    importeAntesDeLimite,
    limiteCotizaciones,
    deduccion,
    mesesIncrementoCustodia: Option.match(custodia, {
      onNone: () => [],
      onSome: ({ meses }) => meses,
    }),
    incrementoCustodia: Option.match(custodia, {
      onNone: () => CERO,
      onSome: ({ importe }) => importe,
    }),
  }
}

const procedenciaMaternidad = (anio: AnioFiscal): ProcedenciaPaso =>
  anio <= 2017
    ? procedencia([
        REFERENCIAS.lirpfArt81Hasta2017,
        REFERENCIAS.rirpfArt60Hasta2017,
      ])
    : anio <= 2022
      ? procedencia([
          REFERENCIAS.lirpfArt81Desde2018,
          REFERENCIAS.rirpfArt60Desde2018,
          comoPendiente(
            REFERENCIAS.lirpfArt81Desde2018,
            "En el año en que el menor cumple tres años, la ampliación del incremento cuenta el propio mes del cumpleaños."
          ),
        ])
      : procedencia(
          [
            REFERENCIAS.lirpfArt81Desde2023,
            REFERENCIAS.rirpfArt60Desde2023,
            comoPendiente(
              REFERENCIAS.lirpfArt81Desde2023,
              "En el año en que el menor cumple tres años, la ampliación del incremento cuenta el propio mes del cumpleaños."
            ),
          ],
          [TESTIGOS.manualRenta2025]
        )

export const calcularDeduccionMaternidad = Effect.fn(
  "CuotaDiferencial.deduccionMaternidad"
)(function* (entrada: EntradaDeduccionMaternidad) {
  yield* validar(entrada)

  const hijos = entrada.hijos.map((hijo) => calcularHijo(entrada, hijo))

  return {
    _tag: "DeduccionMaternidad",
    anio: entrada.anio,
    hijos,
    deduccion: liquidarHalfUp(
      hijos.reduce((total, hijo) => total.plus(hijo.deduccion), CERO)
    ),
    incrementoCustodia: liquidarHalfUp(
      hijos.reduce((total, hijo) => total.plus(hijo.incrementoCustodia), CERO)
    ),
    abonoAnticipado: entrada.abonoAnticipadoPercibido,
    procedencia: procedenciaMaternidad(entrada.anio),
  } satisfies DeduccionMaternidad
})
