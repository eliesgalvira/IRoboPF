import Decimal from "decimal.js"
import { Effect, Option } from "effect"

import type { AnioFiscal } from "../../../normativa/anio-fiscal"
import { redondearHalfUp } from "../../../dinero/redondeo"
import { leerFechaIso, type MesDelAnio } from "../calendario"
import {
  entradaInvalida,
  exigirEnteroPositivo,
  exigirNoNegativo,
  supuestoNoSoportado,
  type ErrorCuotaDiferencial,
} from "../errores"
import {
  combinarEstados,
  comoPendiente,
  procedencia,
  REFERENCIAS,
  TESTIGOS,
  type EstadoVerificacion,
  type ProcedenciaPaso,
  type ReferenciaNormativa,
} from "../procedencia"
import {
  expresarTipoDosDecimales,
  liquidarHalfUp,
  redondearTipoPrevioEntero,
  type ImporteLiquidado,
  type TipoExpresado,
} from "../redondeo"
import {
  aplicarEscala,
  CORTES_DEVENGO_ENERO,
  periodoPorId,
  periodoRetencionTrabajo,
  periodosDelEjercicio,
  reduccionGeneralTrabajo,
  VENTANAS_DIFERIMIENTO,
  type CuadroLimitesExcluyentes,
  type EscalaRetencion,
  type ImportesMinimos,
  type PeriodoRetencionTrabajo,
  type RegimenProcedimiento,
} from "./parametros-retencion-trabajo"

export type SituacionFamiliarRetencion =
  | "situacion1"
  | "situacion2"
  | "situacion3"

export type TipoPerceptorRetencion = "activo" | "pensionista" | "desempleado"

export type GradoDiscapacidad =
  | "sin_discapacidad"
  | "desde_33_hasta_65"
  | "desde_65"

export interface DiscapacidadRetencion {
  readonly grado: GradoDiscapacidad
  readonly asistenciaOMovilidadReducida: boolean
}

export type ContratoRetencion =
  | "general"
  | "duracion_inferior_al_anio"
  | "relacion_laboral_especial"
  | "relacion_especial_artistas"
  | "relacion_especial_penados_o_discapacidad"

export interface DescendienteRetencion {
  /** Edad cumplida al 31 de diciembre; desde 25 años sólo computa con discapacidad (art. 58.1 LIRPF). */
  readonly edad: number
  readonly computoPorEntero: boolean
  /** Adopción o acogimiento dentro del plazo del art. 58.2 LIRPF (incremento con independencia de la edad). */
  readonly adopcionOAcogimientoConIncremento: boolean
  readonly discapacidad: DiscapacidadRetencion
}

export interface AscendienteRetencion {
  readonly edad: number
  /** Contribuyentes con derecho al mínimo por este ascendiente (prorrateo por partes iguales). */
  readonly contribuyentesConDerecho: number
  readonly discapacidad: DiscapacidadRetencion
}

export interface EntradaRetencionTrabajo {
  readonly anio: AnioFiscal
  /**
   * Fecha del pago. Obligatoria en los ejercicios cuyos parámetros cambian
   * dentro del año (2012, 2015, 2018, 2023 y 2024): nunca se supone el 31 de
   * diciembre.
   */
  readonly fechaPago: Option.Option<string>
  /** Mes al que corresponde el rendimiento; obligatorio en 2012 y 2023, cuyo corte de enero va por devengo. */
  readonly mesDevengo: Option.Option<MesDelAnio>
  /**
   * Si el pagador difiere el cambio normativo al mes siguiente (DA 31.ª.2 y
   * DA 47.ª.2 LIRPF, DT 21.ª RIRPF); obligatorio para pagos del 12 al 31 de
   * julio de 2015, del 5 al 31 de julio de 2018 y del 8 al 29 de febrero de 2024.
   */
  readonly diferimientoPagador: Option.Option<boolean>
  readonly retribucionesAnuales: Decimal
  readonly reduccionesIrregulares: Decimal
  readonly cotizaciones: Decimal
  readonly situacionFamiliar: SituacionFamiliarRetencion
  readonly tipoPerceptor: TipoPerceptorRetencion
  /** Edad cumplida al 31 de diciembre del ejercicio. */
  readonly edad: number
  readonly discapacidad: DiscapacidadRetencion
  readonly movilidadGeografica: boolean
  /** Trabajador activo mayor de 65 años que prolonga la actividad (art. 20.2.a LIRPF hasta 2014). */
  readonly prolongacionActividadLaboral: boolean
  readonly descendientes: ReadonlyArray<DescendienteRetencion>
  readonly ascendientes: ReadonlyArray<AscendienteRetencion>
  readonly pensionCompensatoriaConyuge: Decimal
  readonly anualidadesAlimentosHijos: Decimal
  readonly contrato: ContratoRetencion
  readonly pagosViviendaHabitualConFinanciacionAjena: boolean
  readonly rendimientosCeutaMelilla: boolean
  /** DA 57.ª LIRPF (2022–2026): rendimientos obtenidos en la isla de La Palma (reducción del 60 %). */
  readonly rendimientosLaPalma?: boolean
}

export type IdPasoRetencion =
  | "periodo_normativo"
  | "rendimiento_neto_previo"
  | "otros_gastos"
  | "reduccion_rendimientos_trabajo"
  | "reducciones_por_situacion"
  | "base_retencion"
  | "minimo_personal_familiar"
  | "limite_excluyente"
  | "cuota_escala"
  | "cuota_escala_complementaria"
  | "limite_cuota_art_85_3"
  | "tipo_previo_entero"
  | "deduccion_art_85_bis"
  | "tipo_retencion"
  | "minoracion_vivienda"
  | "reduccion_territorio_especial"
  | "tipo_minimo"
  | "importe_anual"

export interface PasoRetencion {
  readonly _tag: "PasoRetencion"
  readonly paso: IdPasoRetencion
  readonly formula: string
  readonly resultado: Decimal
  readonly procedencia: ProcedenciaPaso
}

export interface DesgloseMinimoRetencion {
  readonly contribuyente: Decimal
  readonly descendientes: Decimal
  readonly incrementoMenoresTresAnios: Decimal
  readonly ascendientes: Decimal
  readonly discapacidad: Decimal
  readonly total: Decimal
}

export interface SimulacionRetencionTrabajo {
  readonly _tag: "SimulacionRetencionTrabajo"
  readonly anio: AnioFiscal
  readonly fechaPago: Option.Option<string>
  readonly mesDevengo: Option.Option<MesDelAnio>
  readonly periodo: string
  /** El pago cae en una ventana de diferimiento y el pagador aplica la normativa anterior. */
  readonly diferimientoAplicado: boolean
  readonly regimen: RegimenProcedimiento
  readonly retribuciones: Decimal
  readonly rendimientoNetoPrevio: Decimal
  readonly otrosGastos: Decimal
  readonly reduccionRendimientosTrabajo: Decimal
  readonly rendimientoNetoReducido: Decimal
  readonly reduccionesPorSituacion: Decimal
  readonly baseRetencion: Decimal
  readonly minimo: DesgloseMinimoRetencion
  readonly limiteExcluyente: Option.Option<Decimal>
  readonly exentoPorLimiteExcluyente: boolean
  readonly cuotaEscala: Decimal
  readonly cuotaEscalaComplementaria: Option.Option<Decimal>
  readonly limiteCuota: Option.Option<Decimal>
  readonly cuotaRetencion: Decimal
  readonly tipoPrevioEntero: Option.Option<Decimal>
  readonly importePrevio: Option.Option<Decimal>
  readonly deduccionArt85Bis: Option.Option<Decimal>
  readonly tipoCalculado: TipoExpresado
  readonly minoracionVivienda: boolean
  readonly tipoMinimoAplicado: Option.Option<Decimal>
  readonly tipoRetencion: Decimal
  readonly importeAnual: ImporteLiquidado
  readonly traza: ReadonlyArray<PasoRetencion>
  readonly estadoVerificacion: EstadoVerificacion
}

const d = (valor: Decimal.Value) => new Decimal(valor)
const CERO = d(0)
const CIEN = d(100)
const redondear1 = (valor: Decimal) => redondearHalfUp(valor, 2)

const paso = (
  id: IdPasoRetencion,
  formula: string,
  resultado: Decimal,
  procedenciaPaso: ProcedenciaPaso
): PasoRetencion => ({
  _tag: "PasoRetencion",
  paso: id,
  formula,
  resultado,
  procedencia: procedenciaPaso,
})

const multiplicadorDescendiente = (descendiente: DescendienteRetencion) =>
  descendiente.computoPorEntero ? d(1) : d("0.5")

const tieneDiscapacidad = ({ grado }: DiscapacidadRetencion) =>
  grado !== "sin_discapacidad"

/**
 * Descendientes que dan derecho al mínimo: menores de 25 años o, a cualquier
 * edad, con discapacidad (art. 58.1 LIRPF). Sólo ellos cuentan para el mínimo,
 * para el cuadro excluyente del art. 81 y para la minoración por más de dos
 * descendientes del art. 83.3 RIRPF.
 */
const descendientesComputables = (
  entrada: EntradaRetencionTrabajo
): ReadonlyArray<DescendienteRetencion> =>
  entrada.descendientes.filter(
    (descendiente) =>
      descendiente.edad < 25 || tieneDiscapacidad(descendiente.discapacidad)
  )

const minimoDiscapacidad = (
  discapacidad: DiscapacidadRetencion,
  minimos: ImportesMinimos
) =>
  discapacidad.grado === "desde_65"
    ? minimos.discapacidadIgualOSuperior65
    : discapacidad.grado === "desde_33_hasta_65"
      ? minimos.discapacidad
      : CERO

const asistencia = (
  discapacidad: DiscapacidadRetencion,
  minimos: ImportesMinimos
) =>
  discapacidad.grado === "desde_65" ||
  (discapacidad.grado === "desde_33_hasta_65" &&
    discapacidad.asistenciaOMovilidadReducida)
    ? minimos.asistencia
    : CERO

/** Mínimo para calcular el tipo (art. 84 RIRPF y título V LIRPF); subtotales redondeados como el algoritmo AEAT. */
const calcularMinimo = (
  entrada: EntradaRetencionTrabajo,
  minimos: ImportesMinimos
): DesgloseMinimoRetencion => {
  const contribuyente = minimos.contribuyente
    .plus(entrada.edad >= 65 ? minimos.incrementoMayor65 : CERO)
    .plus(entrada.edad >= 75 ? minimos.incrementoMayor75 : CERO)
  const descendientesOrdenados = [...descendientesComputables(entrada)].sort(
    (a, b) => b.edad - a.edad
  )
  const descendientes = redondear1(
    descendientesOrdenados.reduce(
      (total, descendiente, indice) =>
        total.plus(
          minimos.descendientes[Math.min(indice, 3)].mul(
            multiplicadorDescendiente(descendiente)
          )
        ),
      CERO
    )
  )
  const incrementoMenoresTresAnios = redondear1(
    descendientesOrdenados.reduce(
      (total, descendiente) =>
        descendiente.edad < 3 || descendiente.adopcionOAcogimientoConIncremento
          ? total.plus(
              minimos.incrementoMenor3.mul(
                multiplicadorDescendiente(descendiente)
              )
            )
          : total,
      CERO
    )
  )
  const ascendientesConDerecho = entrada.ascendientes.filter(
    (ascendiente) =>
      ascendiente.edad >= 65 || tieneDiscapacidad(ascendiente.discapacidad)
  )
  const ascendientes = redondear1(
    ascendientesConDerecho.reduce(
      (total, ascendiente) =>
        total.plus(
          minimos.ascendiente.div(ascendiente.contribuyentesConDerecho)
        ),
      CERO
    )
  ).plus(
    redondear1(
      ascendientesConDerecho.reduce(
        (total, ascendiente) =>
          ascendiente.edad >= 75
            ? total.plus(
                minimos.incrementoAscendienteMayor75.div(
                  ascendiente.contribuyentesConDerecho
                )
              )
            : total,
        CERO
      )
    )
  )
  const discapacidad = minimoDiscapacidad(entrada.discapacidad, minimos)
    .plus(asistencia(entrada.discapacidad, minimos))
    .plus(
      redondear1(
        descendientesOrdenados.reduce(
          (total, descendiente) =>
            total.plus(
              minimoDiscapacidad(descendiente.discapacidad, minimos).mul(
                multiplicadorDescendiente(descendiente)
              )
            ),
          CERO
        )
      )
    )
    .plus(
      redondear1(
        ascendientesConDerecho.reduce(
          (total, ascendiente) =>
            total.plus(
              minimoDiscapacidad(ascendiente.discapacidad, minimos).div(
                ascendiente.contribuyentesConDerecho
              )
            ),
          CERO
        )
      )
    )
    .plus(
      redondear1(
        descendientesOrdenados.reduce(
          (total, descendiente) =>
            total.plus(
              asistencia(descendiente.discapacidad, minimos).mul(
                multiplicadorDescendiente(descendiente)
              )
            ),
          CERO
        )
      )
    )
    .plus(
      redondear1(
        ascendientesConDerecho.reduce(
          (total, ascendiente) =>
            total.plus(
              asistencia(ascendiente.discapacidad, minimos).div(
                ascendiente.contribuyentesConDerecho
              )
            ),
          CERO
        )
      )
    )

  return {
    contribuyente,
    descendientes,
    incrementoMenoresTresAnios,
    ascendientes,
    discapacidad,
    total: contribuyente
      .plus(descendientes)
      .plus(incrementoMenoresTresAnios)
      .plus(ascendientes)
      .plus(discapacidad),
  }
}

const incrementoPorSituacionPerceptor = (
  tipoPerceptor: TipoPerceptorRetencion
): Decimal =>
  tipoPerceptor === "pensionista"
    ? d(600)
    : tipoPerceptor === "desempleado"
      ? d(1200)
      : CERO

const limiteExcluyente = (
  periodo: PeriodoRetencionTrabajo,
  entrada: EntradaRetencionTrabajo
): Option.Option<Decimal> => {
  const cuadro: CuadroLimitesExcluyentes =
    entrada.tipoPerceptor === "activo"
      ? periodo.cuadroGeneral
      : Option.getOrElse(
          periodo.cuadroPrestaciones,
          () => periodo.cuadroGeneral
        )
  const filaSituacion = cuadro[entrada.situacionFamiliar]
  const numero = descendientesComputables(entrada).length
  const importe =
    numero === 0
      ? filaSituacion.sinDescendientes
      : Option.some(
          numero === 1
            ? filaSituacion.unDescendiente
            : filaSituacion.dosOMasDescendientes
        )

  return Option.map(importe, (valor) =>
    valor.plus(incrementoPorSituacionPerceptor(entrada.tipoPerceptor))
  )
}

const cuotaPorEscala = ({
  anualidades,
  base,
  escala,
  incrementoAnualidades,
  minimo,
}: {
  readonly anualidades: Decimal
  readonly base: Decimal
  readonly escala: EscalaRetencion
  readonly incrementoAnualidades: Decimal
  readonly minimo: Decimal
}): Decimal => {
  const separaAnualidades = anualidades.gt(0) && base.minus(anualidades).gt(0)
  const cuota1 = separaAnualidades
    ? aplicarEscala(escala, base.minus(anualidades)).plus(
        aplicarEscala(escala, anualidades)
      )
    : aplicarEscala(escala, base)
  const cuota2 = separaAnualidades
    ? aplicarEscala(escala, minimo.plus(incrementoAnualidades))
    : aplicarEscala(escala, minimo)

  return Decimal.max(CERO, cuota1.minus(cuota2))
}

/** Art. 80 bis.1 LIRPF con la base de retención en lugar de la base imponible (art. 85 bis RIRPF). */
export const deduccionArt85Bis = (base: Decimal): Decimal =>
  base.lte(8000)
    ? d(400)
    : base.lt(12000)
      ? d(400).minus(base.minus(8000).mul("0.1"))
      : CERO

/** 2023 exige fecha de pago (cambia de período), así que el corte del 26 de enero siempre la tiene. */
const tipoMinimoContrato = (
  contrato: ContratoRetencion,
  anio: AnioFiscal,
  fechaPago: Option.Option<string>
): Option.Option<Decimal> => {
  switch (contrato) {
    case "duracion_inferior_al_anio":
      return Option.some(d(2))
    case "relacion_laboral_especial":
      return Option.some(d(15))
    case "relacion_especial_artistas":
      return Option.some(
        anio > 2023 ||
          (anio === 2023 &&
            Option.exists(fechaPago, (fecha) => fecha >= "2023-01-26"))
          ? d(2)
          : d(15)
      )
    case "general":
    case "relacion_especial_penados_o_discapacidad":
      return Option.none()
  }
}

/** Redacción del art. 86.2 RIRPF vigente en la fecha que decide el tipo mínimo. */
const referenciaTipoMinimo = (
  anio: AnioFiscal,
  fechaPago: Option.Option<string>
) =>
  anio <= 2014
    ? REFERENCIAS.rirpfArt86Hasta2014
    : anio <= 2018
      ? REFERENCIAS.rirpfArt86Minimos2015
      : anio < 2023 ||
          (anio === 2023 &&
            !Option.exists(fechaPago, (fecha) => fecha >= "2023-01-26"))
        ? REFERENCIAS.rirpfArt86Minimos2019
        : REFERENCIAS.rirpfArt86Desde2015

const validarEntrada = Effect.fn("RetencionTrabajo.validarEntrada")(function* (
  entrada: EntradaRetencionTrabajo
) {
  if (entrada.rendimientosCeutaMelilla && entrada.rendimientosLaPalma === true) {
    return yield* Effect.fail(
      entradaInvalida(
        "rendimientosLaPalma",
        "No pueden aplicarse simultáneamente la reducción de Ceuta/Melilla y la de La Palma sobre el mismo rendimiento."
      )
    )
  }
  if (entrada.rendimientosLaPalma === true && entrada.anio < 2022) {
    return yield* Effect.fail(
      entradaInvalida(
        "rendimientosLaPalma",
        "La deducción de la isla de La Palma (DA 57.ª LIRPF) rige desde el ejercicio 2022."
      )
    )
  }
  if (
    entrada.rendimientosLaPalma === true &&
    entrada.anio === 2025 &&
    Option.isNone(entrada.fechaPago)
  ) {
    return yield* Effect.fail(
      entradaInvalida(
        "fechaPago",
        "En 2025 la reducción del tipo de retención en La Palma (DA 57.ª.2 LIRPF, RDL 13/2025) sólo rige desde el 27 de noviembre de 2025: hace falta fechaPago."
      )
    )
  }
  const laPalma = REDUCCION_LA_PALMA[entrada.anio]
  if (
    entrada.rendimientosLaPalma === true &&
    laPalma !== undefined &&
    Option.exists(entrada.fechaPago, (f) => enVentanaLaPalma(laPalma, f)) &&
    Option.isNone(entrada.diferimientoPagador)
  ) {
    return yield* Effect.fail(
      entradaInvalida(
        "diferimientoPagador",
        `Para pagos en La Palma entre el ${laPalma.ventana} (${laPalma.norma}), debe indicarse si el pagador difiere la reducción al mes siguiente.`
      )
    )
  }
  if (
    entrada.rendimientosLaPalma === true &&
    entrada.anio === 2026 &&
    Option.isNone(entrada.fechaPago)
  ) {
    return yield* Effect.fail(
      entradaInvalida(
        "fechaPago",
        "En 2026 la reducción del tipo de retención en La Palma (DA 57.ª.2 LIRPF, RDL 23/2026 art. 1) sólo rige desde el 10 de septiembre de 2026: hace falta fechaPago."
      )
    )
  }

  yield* exigirNoNegativo("retribucionesAnuales", entrada.retribucionesAnuales)
  yield* exigirNoNegativo(
    "reduccionesIrregulares",
    entrada.reduccionesIrregulares
  )
  yield* exigirNoNegativo("cotizaciones", entrada.cotizaciones)
  yield* exigirNoNegativo(
    "pensionCompensatoriaConyuge",
    entrada.pensionCompensatoriaConyuge
  )
  yield* exigirNoNegativo(
    "anualidadesAlimentosHijos",
    entrada.anualidadesAlimentosHijos
  )

  for (const ascendiente of entrada.ascendientes) {
    yield* exigirEnteroPositivo(
      "ascendientes.contribuyentesConDerecho",
      ascendiente.contribuyentesConDerecho
    )
  }

  if (
    entrada.situacionFamiliar === "situacion1" &&
    descendientesComputables(entrada).length === 0
  ) {
    return yield* Effect.fail(
      entradaInvalida(
        "situacionFamiliar",
        "La situación 1 del art. 81 RIRPF exige descendientes con derecho al mínimo (unidad familiar monoparental)."
      )
    )
  }

  for (const fecha of Option.toArray(entrada.fechaPago)) {
    const leida = leerFechaIso(fecha)

    if (Option.isNone(leida) || leida.value.anio !== entrada.anio) {
      return yield* Effect.fail(
        entradaInvalida(
          "fechaPago",
          "Debe ser una fecha AAAA-MM-DD válida del propio ejercicio."
        )
      )
    }
  }

  return yield* elegirPeriodo(entrada)
})

interface PeriodoElegido {
  readonly periodo: PeriodoRetencionTrabajo
  readonly diferimientoAplicado: boolean
  /** Disposiciones que fijan el corte aplicado (devengo o diferimiento). */
  readonly referenciasCorte: ReadonlyArray<ReferenciaNormativa>
}

const periodoConocido = (id: string) =>
  Option.match(periodoPorId(id), {
    onNone: () =>
      Effect.fail(
        supuestoNoSoportado(
          `Período de retención ${id}`,
          "No figura en los parámetros del procedimiento general."
        )
      ),
    onSome: Effect.succeed,
  })

/**
 * Período de parámetros del pago. Donde la norma cambia dentro del año exige
 * los datos que deciden el corte (fecha, mes de devengo, opción del pagador)
 * y falla si faltan, en lugar de suponerlos.
 */
const elegirPeriodo = Effect.fn("RetencionTrabajo.elegirPeriodo")(function* (
  entrada: EntradaRetencionTrabajo
) {
  const anio = entrada.anio
  const periodos = periodosDelEjercicio(anio)

  if (Option.isNone(entrada.fechaPago)) {
    const [unico, ...otros] = periodos

    if (unico !== undefined && otros.length === 0) {
      return {
        periodo: unico,
        diferimientoAplicado: false,
        referenciasCorte: [],
      } satisfies PeriodoElegido
    }

    return yield* Effect.fail(
      entradaInvalida(
        "fechaPago",
        `En ${anio} los parámetros cambian dentro del ejercicio (${periodos
          .map(({ desde, hasta }) => `${desde} a ${hasta}`)
          .join(
            "; "
          )}): sin la fecha del pago no se puede elegir el período y no se supone el 31 de diciembre.`
      )
    )
  }

  const fechaPago = entrada.fechaPago.value
  const corte = CORTES_DEVENGO_ENERO.find(
    (candidato) => candidato.anio === anio
  )

  if (corte !== undefined) {
    if (Option.isNone(entrada.mesDevengo)) {
      return yield* Effect.fail(
        entradaInvalida(
          "mesDevengo",
          `En ${anio} los rendimientos correspondientes a enero siguen la normativa anterior aunque se paguen después: hace falta el mes de devengo.`
        )
      )
    }

    const deEnero = entrada.mesDevengo.value === 1

    if (!deEnero && fechaPago < `${anio}-02-01`) {
      return yield* Effect.fail(
        supuestoNoSoportado(
          "Rendimiento de un mes posterior a enero satisfecho en enero",
          "La disposición del ejercicio sólo regula los rendimientos de enero y los satisfechos desde febrero."
        )
      )
    }

    return {
      periodo: yield* periodoConocido(
        deEnero ? corte.periodoEnero : corte.periodoResto
      ),
      diferimientoAplicado: false,
      referenciasCorte: corte.referencias,
    } satisfies PeriodoElegido
  }

  const periodo = periodoRetencionTrabajo(anio, fechaPago)

  if (Option.isNone(periodo)) {
    return yield* Effect.fail(
      entradaInvalida(
        "fechaPago",
        "La fecha del pago no pertenece al ejercicio."
      )
    )
  }

  const ventana = VENTANAS_DIFERIMIENTO.find(
    (candidata) =>
      candidata.anio === anio &&
      fechaPago >= candidata.desde &&
      fechaPago <= candidata.hasta
  )

  if (ventana === undefined) {
    return {
      periodo: periodo.value,
      diferimientoAplicado: false,
      referenciasCorte: [],
    } satisfies PeriodoElegido
  }

  if (Option.isNone(entrada.diferimientoPagador)) {
    return yield* Effect.fail(
      entradaInvalida(
        "diferimientoPagador",
        `El pago del ${fechaPago} cae entre el ${ventana.desde} y el ${ventana.hasta}: el pagador puede diferir el cambio al mes siguiente y seguir con la normativa anterior. Hace falta saber si lo difiere.`
      )
    )
  }

  return {
    periodo: entrada.diferimientoPagador.value
      ? yield* periodoConocido(ventana.periodoDiferido)
      : periodo.value,
    diferimientoAplicado: entrada.diferimientoPagador.value,
    referenciasCorte: [ventana.referencia],
  } satisfies PeriodoElegido
})

const procedenciaAlgoritmo = (
  ...referencias: Parameters<typeof procedencia>[0]
) => procedencia(referencias, [TESTIGOS.algoritmoRetenciones2026])

/**
 * Simula el tipo y el importe anual de retención del procedimiento general
 * (arts. 82 a 86 RIRPF) con los parámetros vigentes en la fecha del pago.
 * No regulariza a lo largo del año (art. 87) ni aplica tipos fijos.
 */
export const simularRetencionTrabajo = Effect.fn("RetencionTrabajo.simular")(
  function* (entrada: EntradaRetencionTrabajo) {
    const elegido = yield* validarEntrada(entrada)
    const { periodo, referenciasCorte } = elegido
    const diferimientoAplicado =
      elegido.diferimientoAplicado || laPalmaDiferida(entrada)
    const fechaPago = entrada.fechaPago
    const masDeDosDescendientes = descendientesComputables(entrada).length > 2
    const esRegimen2012 = periodo.regimen === "tipo-previo-entero-2012-2014"
    const minimos = periodo.minimos
    const retribuciones = entrada.retribucionesAnuales
    const rendimientoNetoPrevio = Decimal.max(
      CERO,
      retribuciones
        .minus(entrada.reduccionesIrregulares)
        .minus(entrada.cotizaciones)
    )
    const esActivo = entrada.tipoPerceptor === "activo"
    const otrosGastos = periodo.otrosGastos
      ? Decimal.min(
          d(2000)
            .plus(entrada.movilidadGeografica ? d(2000) : CERO)
            .plus(
              !esActivo
                ? CERO
                : entrada.discapacidad.grado === "desde_65" ||
                    (entrada.discapacidad.grado === "desde_33_hasta_65" &&
                      entrada.discapacidad.asistenciaOMovilidadReducida)
                  ? d(7750)
                  : entrada.discapacidad.grado === "desde_33_hasta_65"
                    ? d(3500)
                    : CERO
            ),
          rendimientoNetoPrevio
        )
      : CERO
    const reduccionGeneral = redondear1(
      reduccionGeneralTrabajo(periodo.reduccionTrabajo, rendimientoNetoPrevio)
    )
    const incrementoDoble =
      esRegimen2012 &&
      ((esActivo && entrada.prolongacionActividadLaboral) ||
        entrada.movilidadGeografica)
    const incrementoDiscapacidad2012 =
      esRegimen2012 && esActivo
        ? entrada.discapacidad.grado === "desde_65" ||
          (entrada.discapacidad.grado === "desde_33_hasta_65" &&
            entrada.discapacidad.asistenciaOMovilidadReducida)
          ? d(7242)
          : entrada.discapacidad.grado === "desde_33_hasta_65"
            ? d(3264)
            : CERO
        : CERO
    const reduccionRendimientosTrabajo = Decimal.min(
      reduccionGeneral
        .mul(incrementoDoble ? 2 : 1)
        .plus(incrementoDiscapacidad2012),
      Decimal.max(CERO, rendimientoNetoPrevio.minus(otrosGastos))
    )
    const rendimientoNetoReducido = Decimal.max(
      CERO,
      rendimientoNetoPrevio
        .minus(otrosGastos)
        .minus(reduccionRendimientosTrabajo)
    )
    const reduccionesPorSituacion = incrementoPorSituacionPerceptor(
      entrada.tipoPerceptor
    )
      .plus(masDeDosDescendientes ? d(600) : CERO)
      .plus(entrada.pensionCompensatoriaConyuge)
    const baseRetencion = Decimal.max(
      CERO,
      rendimientoNetoReducido.minus(reduccionesPorSituacion)
    )
    const minimo = calcularMinimo(entrada, minimos)
    const limite = limiteExcluyente(periodo, entrada)
    const exentoPorLimiteExcluyente = Option.match(limite, {
      onNone: () => false,
      onSome: (valor) => retribuciones.lte(valor),
    })
    const sinCuota =
      exentoPorLimiteExcluyente || baseRetencion.lte(minimo.total)
    const cuotaEscala = sinCuota
      ? CERO
      : cuotaPorEscala({
          anualidades: entrada.anualidadesAlimentosHijos,
          base: baseRetencion,
          escala: periodo.escala,
          incrementoAnualidades: minimos.incrementoAnualidades,
          minimo: minimo.total,
        })
    const cuotaEscalaComplementaria = Option.map(
      periodo.escalaComplementaria,
      (escala) =>
        sinCuota
          ? CERO
          : cuotaPorEscala({
              anualidades: entrada.anualidadesAlimentosHijos,
              base: baseRetencion,
              escala,
              incrementoAnualidades: minimos.incrementoAnualidades,
              minimo: minimo.total,
            })
    )
    const cuotaAntesDeLimite = cuotaEscala.plus(
      Option.getOrElse(cuotaEscalaComplementaria, () => CERO)
    )
    const deduccion85Bis = esRegimen2012
      ? Option.some(deduccionArt85Bis(baseRetencion))
      : Option.none<Decimal>()
    const limiteCuota =
      !sinCuota && retribuciones.lte(periodo.umbralLimiteCuota)
        ? Option.map(limite, (valor) =>
            Decimal.max(CERO, retribuciones.minus(valor))
              .mul("0.43")
              .plus(Option.getOrElse(deduccion85Bis, () => CERO))
          )
        : Option.none<Decimal>()
    const cuotaRetencion = Option.match(limiteCuota, {
      onNone: () => cuotaAntesDeLimite,
      onSome: (valor) => Decimal.min(cuotaAntesDeLimite, valor),
    })
    const tipoPrevioEntero =
      esRegimen2012 && retribuciones.gt(0)
        ? Option.some(
            redondearTipoPrevioEntero(
              cuotaRetencion.div(retribuciones).mul(CIEN)
            )
          )
        : Option.none<Decimal>()
    const importePrevio = Option.map(tipoPrevioEntero, (tipo) =>
      retribuciones.mul(tipo).div(CIEN)
    )
    const cuotaParaTipo = esRegimen2012
      ? Decimal.max(
          CERO,
          Option.getOrElse(importePrevio, () => CERO).minus(
            Option.getOrElse(deduccion85Bis, () => CERO)
          )
        )
      : cuotaRetencion
    const tipoCalculado = expresarTipoDosDecimales(
      retribuciones.gt(0) ? cuotaParaTipo.div(retribuciones).mul(CIEN) : CERO
    )
    const minoracionVivienda =
      entrada.pagosViviendaHabitualConFinanciacionAjena &&
      retribuciones.lt(periodo.umbralVivienda)
    const tipoTrasVivienda = minoracionVivienda
      ? Decimal.max(CERO, tipoCalculado.tipo.minus(2))
      : tipoCalculado.tipo
    // Reducción territorial (art. 85.3 y 86.2 RIRPF para Ceuta/Melilla: 50 % hasta 4-7-2018,
    // 60 % desde 5-7-2018; DA 57.ª.2 LIRPF para La Palma: 60 % en 2023, desde 28-06-2024
    // por RDL 4/2024, desde 27-11-2025 por RDL 13/2025 y desde 10-09-2026 por RDL 23/2026 art. 1).
    const reduccionTerritorialPct = calcularReduccionTerritorialPct(
      entrada,
      periodo.anio,
      periodo.id
    )
    const esTerritorioEspecial = reduccionTerritorialPct > 0
    const factorTerritorial = new Decimal(100 - reduccionTerritorialPct).div(
      CIEN
    )
    const tipoTrasTerritorio = esTerritorioEspecial
      ? expresarTipoDosDecimales(tipoTrasVivienda.mul(factorTerritorial)).tipo
      : tipoTrasVivienda

    const tipoMinimoBruto = tipoMinimoContrato(
      entrada.contrato,
      entrada.anio,
      fechaPago
    )
    // Hasta 2018 el art. 86.2 RIRPF fija para Ceuta y Melilla el 1 % y el 8 %
    // en lugar de los mínimos de 2 % y 15 %; desde 2019, el 0,8 % y el 6 %.
    const tipoMinimo = Option.map(tipoMinimoBruto, (minimoContrato) =>
      !esTerritorioEspecial
        ? minimoContrato
        : entrada.rendimientosCeutaMelilla && periodo.anio < 2019
          ? minimoContrato.eq(2)
            ? d(1)
            : d(8)
          : expresarTipoDosDecimales(minimoContrato.mul(factorTerritorial)).tipo
    )
    const tipoMinimoAplicado = Option.filter(tipoMinimo, (minimoContrato) =>
      tipoTrasTerritorio.lt(minimoContrato)
    )
    const tipoRetencion = Option.getOrElse(
      tipoMinimoAplicado,
      () => tipoTrasTerritorio
    )
    const importeAnual = liquidarHalfUp(
      retribuciones.mul(tipoRetencion).div(CIEN)
    )

    const referenciasPeriodo = periodo.referencias
    const traza: ReadonlyArray<PasoRetencion> = [
      paso(
        "periodo_normativo",
        [
          Option.match(fechaPago, {
            onNone: () => "Pago sin fecha en un ejercicio de período único",
            onSome: (fecha) => `Pago del ${fecha}`,
          }),
          ...Option.toArray(
            Option.map(entrada.mesDevengo, (mes) => `devengo del mes ${mes}`)
          ),
          ...(diferimientoAplicado
            ? ["el pagador difiere el cambio al mes siguiente"]
            : []),
        ].join(", ") +
          `: período ${periodo.id} (${periodo.desde} a ${periodo.hasta})`,
        CERO,
        procedencia([...referenciasPeriodo, ...referenciasCorte])
      ),
      paso(
        "rendimiento_neto_previo",
        "retribuciones − reducciones art. 18.2-3 − cotizaciones (art. 83.3.a-b RIRPF)",
        rendimientoNetoPrevio,
        procedenciaAlgoritmo(REFERENCIAS.rirpfArt83)
      ),
      paso(
        "otros_gastos",
        periodo.otrosGastos
          ? "2.000 + 2.000 movilidad + 3.500 o 7.750 por discapacidad del activo, con el rendimiento neto como tope (art. 19.2.f LIRPF)"
          : "Sin gasto del art. 19.2.f antes de 2015",
        otrosGastos,
        procedenciaAlgoritmo(REFERENCIAS.lirpfArt19, REFERENCIAS.rirpfArt83)
      ),
      paso(
        "reduccion_rendimientos_trabajo",
        esRegimen2012
          ? "Art. 20 LIRPF 2011: reducción general (×2 por prolongación de actividad o movilidad) + 3.264 o 7.242 por discapacidad del activo"
          : `Art. 20 LIRPF, regla ${periodo.reduccionTrabajo}, redondeada al céntimo y con el rendimiento neto como tope`,
        reduccionRendimientosTrabajo,
        procedenciaAlgoritmo(
          ...(esRegimen2012
            ? [REFERENCIAS.lirpfArt20Hasta2014]
            : periodo.reduccionTrabajo === "art20-2018-da47"
              ? [REFERENCIAS.lirpfDa47]
              : []),
          ...(incrementoDoble &&
          entrada.prolongacionActividadLaboral &&
          entrada.movilidadGeografica
            ? [
                comoPendiente(
                  REFERENCIAS.lirpfArt20Hasta2014,
                  "Concurren prolongación de actividad y movilidad: se aplica un único incremento del 100 %."
                ),
              ]
            : []),
          REFERENCIAS.rirpfArt83
        )
      ),
      paso(
        "reducciones_por_situacion",
        "600 pensionista + 600 más de dos descendientes + 1.200 desempleo + pensión compensatoria (art. 83.3 RIRPF)",
        reduccionesPorSituacion,
        procedenciaAlgoritmo(
          entrada.tipoPerceptor === "pensionista" && masDeDosDescendientes
            ? comoPendiente(
                REFERENCIAS.rirpfArt83,
                "Pensionista con más de dos descendientes: se suman dos minoraciones de 600 euros como el algoritmo AEAT («estas reducciones son compatibles entre sí»)."
              )
            : REFERENCIAS.rirpfArt83
        )
      ),
      paso(
        "base_retencion",
        "rendimiento neto reducido − reducciones por situación, no negativa",
        baseRetencion,
        procedenciaAlgoritmo(REFERENCIAS.rirpfArt83)
      ),
      paso(
        "minimo_personal_familiar",
        "Contribuyente + descendientes (por mitad salvo derecho exclusivo) + ascendientes + discapacidad (art. 84 RIRPF)",
        minimo.total,
        procedenciaAlgoritmo(
          esRegimen2012
            ? REFERENCIAS.lirpfMinimosHasta2014
            : REFERENCIAS.lirpfMinimosDesde2015,
          REFERENCIAS.rirpfArt84
        )
      ),
      paso(
        "limite_excluyente",
        exentoPorLimiteExcluyente
          ? "Retribuciones no superiores al límite del art. 81 RIRPF: no se retiene"
          : "Límite del art. 81 RIRPF superado",
        Option.getOrElse(limite, () => CERO),
        procedencia(
          periodo.referencias.filter(
            (referenciaPeriodo) => referenciaPeriodo.bloque === "a81"
          )
        )
      ),
      paso(
        "cuota_escala",
        "Escala sobre la base − escala sobre el mínimo, no negativa (art. 85.1-2 RIRPF)",
        cuotaEscala,
        procedenciaAlgoritmo(
          REFERENCIAS.rirpfArt85,
          ...(periodo.anio === 2015
            ? [REFERENCIAS.lirpfDa31]
            : periodo.anio >= 2021
              ? [REFERENCIAS.lirpfArt101Desde2021]
              : esRegimen2012
                ? []
                : [REFERENCIAS.lirpfArt101Desde2015])
        )
      ),
      ...Option.match(cuotaEscalaComplementaria, {
        onNone: () => [],
        onSome: (valor) => [
          paso(
            "cuota_escala_complementaria",
            "Escala complementaria sobre la base − sobre el mínimo, no negativa (DA 35.ª.2 LIRPF)",
            valor,
            procedencia([REFERENCIAS.lirpfDa35])
          ),
        ],
      }),
      ...Option.match(limiteCuota, {
        onNone: () => [],
        onSome: (valor) => [
          paso(
            "limite_cuota_art_85_3",
            esRegimen2012
              ? "deducción art. 85 bis + 43 % × (retribuciones − límite excluyente)"
              : "43 % × (retribuciones − límite excluyente)",
            valor,
            procedenciaAlgoritmo(REFERENCIAS.rirpfArt85)
          ),
        ],
      }),
      ...Option.match(tipoPrevioEntero, {
        onNone: () => [],
        onSome: (valor) => [
          paso(
            "tipo_previo_entero",
            "cuota / retribuciones × 100, al entero por el primer decimal (art. 86.1 RIRPF 2011-2014)",
            valor,
            procedencia([REFERENCIAS.rirpfArt86Hasta2014])
          ),
        ],
      }),
      ...Option.match(deduccion85Bis, {
        onNone: () => [],
        onSome: (valor) => [
          paso(
            "deduccion_art_85_bis",
            "400 si la base no supera 8.000; 400 − 0,1 × (base − 8.000) hasta 12.000",
            valor,
            procedencia([REFERENCIAS.rirpfArt85Bis, REFERENCIAS.lirpfArt80Bis])
          ),
        ],
      }),
      paso(
        "tipo_retencion",
        esRegimen2012
          ? "(importe previo − deducción art. 85 bis) / retribuciones × 100, con dos decimales"
          : "cuota / retribuciones × 100, con dos decimales",
        tipoCalculado.tipo,
        procedenciaAlgoritmo(
          esRegimen2012
            ? REFERENCIAS.rirpfArt86Hasta2014
            : REFERENCIAS.rirpfArt86Desde2015,
          comoPendiente(
            esRegimen2012
              ? REFERENCIAS.rirpfArt86Hasta2014
              : REFERENCIAS.rirpfArt86Desde2015,
            "«Con dos decimales» se trunca, como el algoritmo AEAT; el BOE no fija el método."
          )
        )
      ),
      ...(minoracionVivienda
        ? [
            paso(
              "minoracion_vivienda",
              "Tipo − 2 enteros por financiación ajena de la vivienda, no negativo (art. 86.1 RIRPF)",
              tipoTrasVivienda,
              procedencia([
                esRegimen2012
                  ? REFERENCIAS.rirpfArt86Hasta2014
                  : REFERENCIAS.rirpfArt86Desde2015,
                ...(periodo.anio === 2012
                  ? [REFERENCIAS.lirpfDa23Vivienda2012]
                  : []),
              ])
            ),
          ]
        : []),
      ...(esTerritorioEspecial
        ? [
            paso(
              "reduccion_territorio_especial",
              entrada.rendimientosLaPalma === true
                ? `Reducción del 60 % por rendimientos obtenidos en La Palma (DA 57.ª LIRPF)`
                : `Reducción del ${reduccionTerritorialPct} % por rendimientos obtenidos en Ceuta o Melilla (arts. 85.3 y 86.2 RIRPF)`,
              tipoTrasTerritorio,
              procedencia([
                esRegimen2012
                  ? REFERENCIAS.rirpfArt86Hasta2014
                  : REFERENCIAS.rirpfArt86Desde2015,
              ])
            ),
          ]
        : []),
      ...Option.match(tipoMinimoAplicado, {
        onNone: () => [],
        onSome: (valor) => [
          paso(
            "tipo_minimo",
            "Tipo mínimo del art. 86.2 RIRPF por la clase de contrato",
            valor,
            procedencia([referenciaTipoMinimo(entrada.anio, fechaPago)])
          ),
        ],
      }),
      paso(
        "importe_anual",
        "retribuciones × tipo / 100, redondeado al céntimo",
        importeAnual.liquidado,
        procedencia([REFERENCIAS.rirpfArt82, REFERENCIAS.ley46De1998Art11])
      ),
    ]

    return {
      _tag: "SimulacionRetencionTrabajo",
      anio: entrada.anio,
      fechaPago,
      mesDevengo: entrada.mesDevengo,
      periodo: periodo.id,
      diferimientoAplicado,
      regimen: periodo.regimen,
      retribuciones,
      rendimientoNetoPrevio,
      otrosGastos,
      reduccionRendimientosTrabajo,
      rendimientoNetoReducido,
      reduccionesPorSituacion,
      baseRetencion,
      minimo,
      limiteExcluyente: limite,
      exentoPorLimiteExcluyente,
      cuotaEscala,
      cuotaEscalaComplementaria,
      limiteCuota,
      cuotaRetencion,
      tipoPrevioEntero,
      importePrevio,
      deduccionArt85Bis: deduccion85Bis,
      tipoCalculado,
      minoracionVivienda,
      tipoMinimoAplicado,
      tipoRetencion,
      importeAnual,
      traza,
      estadoVerificacion: combinarEstados(
        traza.map(({ procedencia: procedenciaPaso }) => procedenciaPaso.estado)
      ),
    } satisfies SimulacionRetencionTrabajo
  }
)

export type ErrorSimulacionRetencionTrabajo = ErrorCuotaDiferencial

// ---------------------------------------------------------------------------
// Regularización del tipo de retención a lo largo del ejercicio (art. 87 RIRPF).

export interface EntradaRegularizacionRetencion {
  /** Nueva situación anual del perceptor (con las retribuciones totales actualizadas del año). */
  readonly nuevaSituacion: EntradaRetencionTrabajo
  /** Retenciones e ingresos a cuenta ya practicados con anterioridad en el ejercicio. */
  readonly retencionesYaPracticadas: Decimal
  /** Retribuciones pendientes de satisfacer hasta fin de ejercicio (> 0). */
  readonly retribucionesPendientes: Decimal
}

export interface RegularizacionRetencionTrabajo {
  readonly _tag: "RegularizacionRetencionTrabajo"
  readonly simulacionActualizada: SimulacionRetencionTrabajo
  readonly nuevaCuotaAnual: Decimal
  readonly retencionesYaPracticadas: Decimal
  readonly cuotaRestante: Decimal
  readonly retribucionesPendientes: Decimal
  readonly tipoMaximoAplicable: Decimal
  readonly tipoRegularizado: TipoExpresado
  readonly importeRestante: ImporteLiquidado
}

/**
 * DA 57.ª.2 LIRPF: desde cuándo rige la reducción en La Palma y hasta qué día
 * puede el pagador aplicarla desde el mes siguiente.
 */
const REDUCCION_LA_PALMA: Partial<
  Record<
    AnioFiscal,
    {
      readonly desde: string
      readonly finDeMes: string
      readonly ventana: string
      readonly norma: string
    }
  >
> = {
  2024: {
    desde: "2024-06-28",
    finDeMes: "2024-06-30",
    ventana: "28 y el 30 de junio de 2024",
    norma: "RDL 4/2024",
  },
  2025: {
    desde: "2025-11-27",
    finDeMes: "2025-11-30",
    ventana: "27 y el 30 de noviembre de 2025",
    norma: "RDL 13/2025",
  },
  2026: {
    desde: "2026-09-10",
    finDeMes: "2026-09-30",
    ventana: "10 y el 30 de septiembre de 2026",
    norma: "RDL 23/2026",
  },
}

const enVentanaLaPalma = (
  laPalma: { readonly desde: string; readonly finDeMes: string },
  fecha: string
) => fecha >= laPalma.desde && fecha <= laPalma.finDeMes

/** El pago cae en la ventana de La Palma y el pagador difiere la reducción al mes siguiente. */
const laPalmaDiferida = (entrada: EntradaRetencionTrabajo): boolean => {
  const laPalma = REDUCCION_LA_PALMA[entrada.anio]
  return (
    entrada.rendimientosLaPalma === true &&
    laPalma !== undefined &&
    Option.exists(entrada.fechaPago, (f) => enVentanaLaPalma(laPalma, f)) &&
    Option.exists(entrada.diferimientoPagador, (difiere) => difiere)
  )
}

const calcularReduccionTerritorialPct = (
  entrada: EntradaRetencionTrabajo,
  anio: AnioFiscal,
  periodoId: string
): number => {
  if (entrada.rendimientosLaPalma === true) {
    if (anio === 2023) return 60
    const laPalma = REDUCCION_LA_PALMA[anio]
    if (laPalma === undefined || Option.isNone(entrada.fechaPago)) return 0
    const fecha = entrada.fechaPago.value
    if (fecha < laPalma.desde) return 0
    return laPalmaDiferida(entrada) ? 0 : 60
  }
  if (!entrada.rendimientosCeutaMelilla) return 0
  return anio > 2018 ||
    (anio === 2018 && periodoId === "2018-desde-5-julio-da47")
    ? 60
    : 50
}

const tipoMaximoRegularizacion = (
  anio: AnioFiscal,
  periodoId: string,
  territorioEspecialPct: number
): Decimal => {
  if (territorioEspecialPct === 0) {
    return anio <= 2014
      ? d(52)
      : anio === 2015 && periodoId === "2015-hasta-11-julio"
        ? d(47)
        : anio <= 2020
          ? d(45)
          : d(47)
  }
  // Art. 87.5 RIRPF: límites máximos legales expresos para Ceuta, Melilla y
  // territorio equiparado (26 % en 2012-2014, 24 % en 1.º sem. 2015, 23 % hasta
  // 4-7-2018, 18 % desde 5-7-2018 a 2020, y 19 % desde 2021).
  if (anio <= 2014) return d(26)
  if (anio === 2015 && periodoId === "2015-hasta-11-julio") return d(24)
  if (
    anio <= 2017 ||
    (anio === 2018 && periodoId !== "2018-desde-5-julio-da47")
  ) {
    return d(23)
  }
  return anio <= 2020 ? d(18) : d(19)
}

/**
 * Art. 87 RIRPF: regularización del tipo de retención ante variación de
 * retribuciones o circunstancias personales/familiares durante el ejercicio.
 * Tipo = min(tope art. 87.5, max(0, (nuevaCuota - retencionesYaPracticadas) / retribucionesPendientes × 100)).
 */
export const regularizarRetencionTrabajo = Effect.fn(
  "RetencionTrabajo.regularizar"
)(function* (entrada: EntradaRegularizacionRetencion) {
  yield* exigirNoNegativo(
    "retencionesYaPracticadas",
    entrada.retencionesYaPracticadas
  )
  if (entrada.retribucionesPendientes.lte(0)) {
    return yield* Effect.fail(
      entradaInvalida(
        "retribucionesPendientes",
        "Las retribuciones pendientes de satisfacer deben ser positivas para regularizar el tipo (art. 87 RIRPF)."
      )
    )
  }
  const sim = yield* simularRetencionTrabajo(entrada.nuevaSituacion)
  const nuevaCuotaAnual = sim.importeAnual.liquidado
  const cuotaRestante = Decimal.max(
    CERO,
    nuevaCuotaAnual.minus(entrada.retencionesYaPracticadas)
  )
  const pctTerritorio = calcularReduccionTerritorialPct(
    entrada.nuevaSituacion,
    sim.anio,
    sim.periodo
  )
  const tipoMaximo = tipoMaximoRegularizacion(
    sim.anio,
    sim.periodo,
    pctTerritorio
  )
  const tipoSinTope = cuotaRestante
    .div(entrada.retribucionesPendientes)
    .mul(CIEN)
  const tipoAcotado = Decimal.min(tipoMaximo, tipoSinTope)
  const tipoRegularizado = expresarTipoDosDecimales(tipoAcotado)
  const importeRestante = liquidarHalfUp(
    entrada.retribucionesPendientes.mul(tipoRegularizado.tipo).div(CIEN)
  )
  return {
    _tag: "RegularizacionRetencionTrabajo",
    simulacionActualizada: sim,
    nuevaCuotaAnual,
    retencionesYaPracticadas: entrada.retencionesYaPracticadas,
    cuotaRestante,
    retribucionesPendientes: entrada.retribucionesPendientes,
    tipoMaximoAplicable: tipoMaximo,
    tipoRegularizado,
    importeRestante,
  } satisfies RegularizacionRetencionTrabajo
})

// ---------------------------------------------------------------------------
// Procedimiento especial para perceptores de pensiones de dos o más pagadores (art. 89 RIRPF).

export interface PagadorPension {
  readonly identificador: string
  readonly importeAnual: Decimal
}

export interface EntradaRetencionEspecialPensiones {
  readonly base: Omit<
    EntradaRetencionTrabajo,
    "retribucionesAnuales" | "tipoPerceptor"
  >
  readonly pagadores: ReadonlyArray<PagadorPension>
}

export interface RetencionPorPagadorPension {
  readonly identificador: string
  readonly importeAnual: Decimal
  readonly retencionAnual: ImporteLiquidado
}

export interface SimulacionRetencionEspecialPensiones {
  readonly _tag: "SimulacionRetencionEspecialPensiones"
  readonly sumaPensiones: Decimal
  readonly tipoUnico: Decimal
  readonly retencionTotalAnual: ImporteLiquidado
  readonly porPagador: ReadonlyArray<RetencionPorPagadorPension>
  readonly simulacionConjunta: SimulacionRetencionTrabajo
}

/**
 * Art. 89 RIRPF (Modelo 146): tipo único de retención calculado sobre la suma
 * de pensiones y haberes pasivos de varios pagadores y aplicado por cada uno.
 */
export const simularRetencionEspecialPensiones = Effect.fn(
  "RetencionTrabajo.especialPensiones"
)(function* (entrada: EntradaRetencionEspecialPensiones) {
  if (entrada.pagadores.length < 2) {
    return yield* Effect.fail(
      entradaInvalida(
        "pagadores",
        "El procedimiento especial de pensiones (art. 89 RIRPF) exige al menos dos pagadores."
      )
    )
  }
  for (const p of entrada.pagadores) {
    yield* exigirNoNegativo(`pagadores.${p.identificador}`, p.importeAnual)
  }
  const sumaPensiones = entrada.pagadores.reduce(
    (acc, p) => acc.plus(p.importeAnual),
    CERO
  )
  if (sumaPensiones.gt(22000)) {
    return yield* Effect.fail(
      entradaInvalida(
        "pagadores",
        "El procedimiento especial para perceptores de pensiones de varios pagadores (art. 89.A.1.b RIRPF) sólo procede cuando la suma anual de pensiones no excede de 22.000 euros."
      )
    )
  }
  const sim = yield* simularRetencionTrabajo({
    ...entrada.base,
    retribucionesAnuales: sumaPensiones,
    tipoPerceptor: "pensionista",
  })
  const porPagador = entrada.pagadores.map((p) => ({
    identificador: p.identificador,
    importeAnual: p.importeAnual,
    retencionAnual: liquidarHalfUp(
      p.importeAnual.mul(sim.tipoRetencion).div(CIEN)
    ),
  }))
  return {
    _tag: "SimulacionRetencionEspecialPensiones",
    sumaPensiones,
    tipoUnico: sim.tipoRetencion,
    retencionTotalAnual: sim.importeAnual,
    porPagador,
    simulacionConjunta: sim,
  } satisfies SimulacionRetencionEspecialPensiones
})
