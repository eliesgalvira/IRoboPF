import Decimal from "decimal.js"
import { Effect, Option } from "effect"

import type { AnioFiscal } from "../../normativa/anio-fiscal"
import {
  DEFINICIONES_CASILLAS,
  numeroCasilla,
  ordenModelo100,
  type IdCasilla,
  type OrdenModelo100,
} from "./casillas-modelo-100"
import {
  calcularDeduccionMaternidad,
  type DeduccionMaternidad,
  type EntradaDeduccionMaternidad,
} from "./deduccion-maternidad"
import {
  calcularDeduccionArt80Bis,
  calcularDeduccionDa61,
  calcularDeduccionImputacion,
  type DeduccionArt80Bis,
  type DeduccionDa61,
  type DeduccionImputacionDeclarada,
  type EntradaDeduccionArt80Bis,
  type EntradaDeduccionDa61,
} from "./deducciones-cuota-liquida"
import {
  calcularDeduccionesArt81Bis,
  type DeduccionArt81BisDeclarada,
  type DeduccionesArt81Bis,
  type TipoDeduccionArt81Bis,
} from "./deducciones-familia-discapacidad"
import {
  calcularDeduccionDobleImposicionInternacional,
  type DeduccionDobleImposicionInternacional,
  type EntradaDobleImposicionInternacional,
} from "./doble-imposicion-internacional"
import { entradaInvalida, exigirImporteDeclarado } from "./errores"
import {
  aceptarPagosACuenta,
  type PagoACuentaDeclarado,
  type PagosACuentaAceptados,
} from "./pagos-a-cuenta"
import {
  combinarEstados,
  comoPasoPendiente,
  procedencia,
  REFERENCIAS,
  TESTIGOS,
  type EstadoVerificacion,
  type ProcedenciaPaso,
  type ReferenciaNormativa,
} from "./procedencia"
import type { ImporteLiquidado, PoliticaRedondeoCasilla } from "./redondeo"

/**
 * Cierre de la autoliquidación: de la cuota líquida incrementada a la cuota
 * resultante, la cuota diferencial (art. 79 LIRPF) y el resultado de la
 * declaración tras las deducciones de los arts. 81 y 81 bis y sus abonos
 * anticipados. Las operaciones siguen el orden y las fórmulas impresas del
 * Modelo 100 de cada ejercicio, casilla a casilla: cada casilla calculada se
 * liquida al céntimo y las siguientes operan sobre importes ya liquidados.
 */

export interface AtrasosMaternidad2020y2021En2022 {
  /** Deducción por maternidad pendiente de 2020 (casilla 1912 en Modelo 100 de 2022, DT 37.ª LIRPF). */
  readonly importe2020: Decimal
  /** Deducción por maternidad pendiente de 2021 (casilla 1913 en Modelo 100 de 2022, DT 37.ª LIRPF). */
  readonly importe2021: Decimal
  /** Incremento de custodia 2020 no aplicado (casilla 1914). */
  readonly incrementoCustodia2020?: Decimal
  /** Incremento de custodia 2021 no aplicado (casilla 1915). */
  readonly incrementoCustodia2021?: Decimal
}

export interface EntradaCierreCuotaDiferencial {
  readonly anio: AnioFiscal
  readonly cuotaLiquidaEstatalIncrementada: Decimal
  readonly cuotaLiquidaAutonomicaIncrementada: Decimal
  readonly dobleImposicionInternacional: Option.Option<EntradaDobleImposicionInternacional>
  readonly deduccionArt80Bis: Option.Option<EntradaDeduccionArt80Bis>
  readonly deduccionObtencionRendimientosTrabajo: Option.Option<EntradaDeduccionDa61>
  readonly transparenciaFiscalInternacional: Option.Option<DeduccionImputacionDeclarada>
  readonly derechosImagen: Option.Option<DeduccionImputacionDeclarada>
  readonly compensacionFiscalCapitalMobiliario: Option.Option<Decimal>
  readonly retencionesRendimientosBonificados: Option.Option<Decimal>
  readonly pagosACuenta: ReadonlyArray<PagoACuentaDeclarado>
  readonly maternidad: Option.Option<EntradaDeduccionMaternidad>
  readonly deduccionesArt81Bis: ReadonlyArray<DeduccionArt81BisDeclarada>
  readonly regularizacionAbonosDescendientesSinMinimo: Decimal
  readonly regularizacionAbonosAscendientesSinMinimo: Decimal
  /** DT 37.ª LIRPF (solo ejercicio 2022): atrasos de maternidad y custodia de 2020-2021 (casillas 1912-1916). */
  readonly atrasosMaternidad2020y2021En2022?: Option.Option<AtrasosMaternidad2020y2021En2022>
  /** Casilla 0669: ajuste por discrepancia de criterio administrativo (positivo suma a ingresar, negativo minora). */
  readonly ajusteDiscrepanciaCriterio0669?: Decimal
}

export interface OpcionesCierreCuotaDiferencial {
  readonly dobleImposicionInternacional?: EntradaDobleImposicionInternacional
  readonly deduccionArt80Bis?: EntradaDeduccionArt80Bis
  readonly deduccionObtencionRendimientosTrabajo?: EntradaDeduccionDa61
  readonly transparenciaFiscalInternacional?: DeduccionImputacionDeclarada
  readonly derechosImagen?: DeduccionImputacionDeclarada
  readonly compensacionFiscalCapitalMobiliario?: Decimal
  readonly retencionesRendimientosBonificados?: Decimal
  readonly maternidad?: EntradaDeduccionMaternidad
  readonly deduccionesArt81Bis?: ReadonlyArray<DeduccionArt81BisDeclarada>
  readonly regularizacionAbonosDescendientesSinMinimo?: Decimal
  readonly regularizacionAbonosAscendientesSinMinimo?: Decimal
  readonly atrasosMaternidad2020y2021En2022?: AtrasosMaternidad2020y2021En2022
  readonly ajusteDiscrepanciaCriterio0669?: Decimal
}

/**
 * Construye `EntradaCierreCuotaDiferencial` a partir de las cuotas líquidas
 * (en céntimos) y los pagos a cuenta efectivamente soportados.
 */
export const entradaCierreDesdeCuotaLiquida = ({
  anio,
  cuotaLiquidaEstatalCentimos,
  cuotaLiquidaAutonomicaCentimos,
  pagosACuenta,
  opciones = {},
}: {
  readonly anio: AnioFiscal
  readonly cuotaLiquidaEstatalCentimos: number
  readonly cuotaLiquidaAutonomicaCentimos: number
  readonly pagosACuenta: ReadonlyArray<PagoACuentaDeclarado>
  readonly opciones?: OpcionesCierreCuotaDiferencial
}): EntradaCierreCuotaDiferencial => ({
  anio,
  cuotaLiquidaEstatalIncrementada: new Decimal(cuotaLiquidaEstatalCentimos).div(
    100
  ),
  cuotaLiquidaAutonomicaIncrementada: new Decimal(
    cuotaLiquidaAutonomicaCentimos
  ).div(100),
  dobleImposicionInternacional: Option.fromNullishOr(
    opciones.dobleImposicionInternacional
  ),
  deduccionArt80Bis: Option.fromNullishOr(opciones.deduccionArt80Bis),
  deduccionObtencionRendimientosTrabajo: Option.fromNullishOr(
    opciones.deduccionObtencionRendimientosTrabajo
  ),
  transparenciaFiscalInternacional: Option.fromNullishOr(
    opciones.transparenciaFiscalInternacional
  ),
  derechosImagen: Option.fromNullishOr(opciones.derechosImagen),
  compensacionFiscalCapitalMobiliario: Option.fromNullishOr(
    opciones.compensacionFiscalCapitalMobiliario
  ),
  retencionesRendimientosBonificados: Option.fromNullishOr(
    opciones.retencionesRendimientosBonificados
  ),
  pagosACuenta,
  maternidad: Option.fromNullishOr(opciones.maternidad),
  deduccionesArt81Bis: opciones.deduccionesArt81Bis ?? [],
  regularizacionAbonosDescendientesSinMinimo:
    opciones.regularizacionAbonosDescendientesSinMinimo ?? CERO,
  regularizacionAbonosAscendientesSinMinimo:
    opciones.regularizacionAbonosAscendientesSinMinimo ?? CERO,
  atrasosMaternidad2020y2021En2022: Option.fromNullishOr(
    opciones.atrasosMaternidad2020y2021En2022
  ),
  ajusteDiscrepanciaCriterio0669:
    opciones.ajusteDiscrepanciaCriterio0669 ?? CERO,
})

export interface CasillaCalculada {
  readonly _tag: "CasillaCalculada"
  readonly id: IdCasilla
  readonly descripcion: string
  readonly numero: Option.Option<string>
  readonly orden: Option.Option<OrdenModelo100>
  readonly politica: PoliticaRedondeoCasilla
  readonly exacto: Decimal
  readonly liquidado: Decimal
  readonly empateMedioCentimo: boolean
  readonly formula: string
  readonly avisos: ReadonlyArray<string>
  /** Procedencia del importe: norma sustantiva y, si existe, orden del modelo. */
  readonly procedencia: ProcedenciaPaso
  /** Procedencia de la política de redondeo aplicada a la casilla. */
  readonly procedenciaRedondeo: ProcedenciaPaso
}

export type SentidoResultado = "a_ingresar" | "a_devolver" | "sin_importe"

export interface CierreCuotaDiferencial {
  readonly _tag: "CierreCuotaDiferencial"
  readonly anio: AnioFiscal
  readonly casillas: ReadonlyArray<CasillaCalculada>
  readonly cuotaLiquidaIncrementadaTotal: Decimal
  readonly cuotaResultanteAutoliquidacion: Decimal
  readonly totalPagosACuenta: Decimal
  readonly cuotaDiferencial: Decimal
  readonly resultadoDeclaracion: Decimal
  readonly sentido: SentidoResultado
  readonly limiteDevolucionArt103: Decimal
  readonly empatesMedioCentimo: ReadonlyArray<IdCasilla>
  readonly estadoVerificacion: EstadoVerificacion
  readonly dobleImposicionInternacional: Option.Option<DeduccionDobleImposicionInternacional>
  readonly deduccionArt80Bis: Option.Option<DeduccionArt80Bis>
  readonly deduccionObtencionRendimientosTrabajo: Option.Option<DeduccionDa61>
  readonly pagosACuenta: PagosACuentaAceptados
  readonly maternidad: Option.Option<DeduccionMaternidad>
  readonly deduccionesArt81Bis: DeduccionesArt81Bis
}

const CERO = new Decimal(0)

const referenciaOrden = (orden: OrdenModelo100): ReferenciaNormativa => ({
  _tag: "ReferenciaNormativa",
  norma: orden.orden,
  precepto: `Modelo 100, ejercicio ${orden.ejercicio}: número y fórmula impresa de la casilla`,
  idBoe: orden.idBoe,
  bloque: "anexo",
  redaccion: orden.idBoe,
  efectosDesde: `${orden.ejercicio}-01-01`,
  estado: "verificado_boe",
  nota: "Leído en el PDF original publicado en el BOE.",
})

interface ContextoCasillas {
  readonly anio: AnioFiscal
}

const casilla = (
  contexto: ContextoCasillas,
  id: IdCasilla,
  importe: ImporteLiquidado,
  formula: string,
  procedenciaBase: ProcedenciaPaso,
  avisos: ReadonlyArray<string> = []
): CasillaCalculada => {
  const definicion = DEFINICIONES_CASILLAS[id]
  const numero = numeroCasilla(contexto.anio, id)
  const orden = Option.map(numero, ({ orden: ordenModelo }) =>
    referenciaOrden(ordenModelo)
  )
  // Sin número en una orden publicada no hay fórmula impresa que cotejar: la
  // casilla queda pendiente aunque la norma sustantiva esté verificada.
  const avisoSinOrden = Option.isSome(numero)
    ? []
    : [
        Option.match(ordenModelo100(contexto.anio), {
          onNone: () =>
            `Sin orden del Modelo 100 publicada para ${contexto.anio}: número y fórmula impresa sin cotejar.`,
          onSome: ({ orden: ordenModelo }) =>
            `La casilla no figura en el modelo de ${contexto.anio} (${ordenModelo}): fórmula impresa sin cotejar.`,
        }),
      ]
  const procedenciaSustantiva = procedencia(
    [...procedenciaBase.referencias, ...Option.toArray(orden)],
    procedenciaBase.testigos
  )
  const procedenciaCasilla =
    avisoSinOrden.length === 0
      ? procedenciaSustantiva
      : comoPasoPendiente(procedenciaSustantiva)
  // Liquidar al céntimo es analogía con la Ley 46/1998; operar sobre casillas
  // ya liquidadas lo fijan las fórmulas impresas de la orden; un importe
  // declarado no se redondea.
  const procedenciaRedondeo =
    definicion.politica === "liquidada_half_up"
      ? procedencia(
          [REFERENCIAS.ley46De1998Art11],
          [TESTIGOS.algoritmoRetenciones2026]
        )
      : procedencia(Option.toArray(orden))

  return {
    _tag: "CasillaCalculada",
    id,
    descripcion: definicion.descripcion,
    numero: Option.map(numero, ({ numero: valor }) => valor),
    orden: Option.map(numero, ({ orden }) => orden),
    politica: definicion.politica,
    exacto: importe.exacto,
    liquidado: importe.liquidado,
    empateMedioCentimo:
      definicion.politica === "liquidada_half_up" && importe.empateMedioCentimo,
    formula,
    avisos: [...avisos, ...avisoSinOrden],
    procedencia: procedenciaCasilla,
    procedenciaRedondeo,
  }
}

/** Importe que ya viene en céntimos o que resulta de operar casillas liquidadas. */
const exactoEnCentimos = (valor: Decimal): ImporteLiquidado => ({
  exacto: valor,
  liquidado: valor,
  empateMedioCentimo: false,
})

const procedenciaArt79 = (anio: AnioFiscal) =>
  procedencia([
    anio <= 2014
      ? REFERENCIAS.lirpfArt79Hasta2014
      : REFERENCIAS.lirpfArt79Desde2015,
  ])

const validarEjercicio = Effect.fn("Cierre.validarEjercicio")(function* (
  entrada: EntradaCierreCuotaDiferencial
) {
  yield* exigirImporteDeclarado(
    "cuotaLiquidaEstatalIncrementada",
    entrada.cuotaLiquidaEstatalIncrementada
  )
  yield* exigirImporteDeclarado(
    "cuotaLiquidaAutonomicaIncrementada",
    entrada.cuotaLiquidaAutonomicaIncrementada
  )
  yield* exigirImporteDeclarado(
    "regularizacionAbonosDescendientesSinMinimo",
    entrada.regularizacionAbonosDescendientesSinMinimo
  )
  yield* exigirImporteDeclarado(
    "regularizacionAbonosAscendientesSinMinimo",
    entrada.regularizacionAbonosAscendientesSinMinimo
  )

  if (
    Option.isSome(entrada.compensacionFiscalCapitalMobiliario) &&
    entrada.anio > 2014
  ) {
    return yield* Effect.fail(
      entradaInvalida(
        "compensacionFiscalCapitalMobiliario",
        "La compensación fiscal por capital mobiliario sólo figura en los modelos de 2012 a 2014."
      )
    )
  }

  if (
    entrada.anio < 2015 &&
    (entrada.regularizacionAbonosDescendientesSinMinimo.gt(0) ||
      entrada.regularizacionAbonosAscendientesSinMinimo.gt(0))
  ) {
    return yield* Effect.fail(
      entradaInvalida(
        "regularizacionAbonos",
        "Las regularizaciones de abonos del art. 81 bis existen desde 2015."
      )
    )
  }

  if (
    Option.isSome(entrada.maternidad) &&
    entrada.maternidad.value.anio !== entrada.anio
  ) {
    return yield* Effect.fail(
      entradaInvalida(
        "maternidad.anio",
        "Debe coincidir con el ejercicio del cierre."
      )
    )
  }

  for (const declarada of Option.toArray(
    entrada.compensacionFiscalCapitalMobiliario
  )) {
    yield* exigirImporteDeclarado(
      "compensacionFiscalCapitalMobiliario",
      declarada
    )
  }

  for (const declarada of Option.toArray(
    entrada.retencionesRendimientosBonificados
  )) {
    yield* exigirImporteDeclarado(
      "retencionesRendimientosBonificados",
      declarada
    )
  }
})

interface DeduccionCuota {
  readonly id: IdCasilla
  readonly calculada: ImporteLiquidado
  readonly formula: string
  readonly procedencia: ProcedenciaPaso
}

const CASILLAS_ART_81_BIS: Readonly<
  Record<
    TipoDeduccionArt81Bis,
    { readonly deduccion: IdCasilla; readonly abono: IdCasilla }
  >
> = {
  descendiente_discapacidad: {
    deduccion: "deduccion_descendientes_discapacidad",
    abono: "abono_anticipado_descendientes_discapacidad",
  },
  ascendiente_discapacidad: {
    deduccion: "deduccion_ascendientes_discapacidad",
    abono: "abono_anticipado_ascendientes_discapacidad",
  },
  conyuge_discapacidad: {
    deduccion: "deduccion_conyuge_discapacidad",
    abono: "abono_anticipado_conyuge_discapacidad",
  },
  familia_numerosa: {
    deduccion: "deduccion_familia_numerosa",
    abono: "abono_anticipado_familia_numerosa",
  },
  ascendiente_separado_dos_hijos: {
    deduccion: "deduccion_ascendiente_separado_dos_hijos",
    abono: "abono_anticipado_ascendiente_separado_dos_hijos",
  },
}

export const cerrarCuotaDiferencial = Effect.fn("CuotaDiferencial.cerrar")(
  function* (entrada: EntradaCierreCuotaDiferencial) {
    yield* validarEjercicio(entrada)

    const anio = entrada.anio
    const contexto: ContextoCasillas = { anio }
    const art79 = procedenciaArt79(anio)

    const dobleImposicion = yield* Effect.forEach(
      Option.toArray(entrada.dobleImposicionInternacional),
      calcularDeduccionDobleImposicionInternacional
    )
    const art80Bis = yield* Effect.forEach(
      Option.toArray(entrada.deduccionArt80Bis),
      (entradaArt80Bis) =>
        entradaArt80Bis.anio === anio
          ? calcularDeduccionArt80Bis(entradaArt80Bis)
          : Effect.fail(
              entradaInvalida(
                "deduccionArt80Bis.anio",
                "Debe coincidir con el ejercicio del cierre."
              )
            )
    )
    const da61 = yield* Effect.forEach(
      Option.toArray(entrada.deduccionObtencionRendimientosTrabajo),
      (entradaDa61) =>
        entradaDa61.anio === anio
          ? calcularDeduccionDa61(entradaDa61)
          : Effect.fail(
              entradaInvalida(
                "deduccionObtencionRendimientosTrabajo.anio",
                "Debe coincidir con el ejercicio del cierre."
              )
            )
    )
    const transparencia = yield* Effect.forEach(
      Option.toArray(entrada.transparenciaFiscalInternacional),
      (declarada) =>
        calcularDeduccionImputacion(
          "transparenciaFiscalInternacional",
          declarada
        )
    )
    const imagen = yield* Effect.forEach(
      Option.toArray(entrada.derechosImagen),
      (declarada) => calcularDeduccionImputacion("derechosImagen", declarada)
    )
    const pagos = yield* aceptarPagosACuenta(anio, entrada.pagosACuenta)
    const maternidad = yield* Effect.forEach(
      Option.toArray(entrada.maternidad),
      calcularDeduccionMaternidad
    )
    const art81Bis = yield* calcularDeduccionesArt81Bis(
      anio,
      entrada.deduccionesArt81Bis
    )

    const casillaEstatal = casilla(
      contexto,
      "cuota_liquida_estatal_incrementada",
      exactoEnCentimos(entrada.cuotaLiquidaEstatalIncrementada),
      "Dato de la etapa anterior (cuota líquida estatal más incrementos por pérdida de deducciones)",
      art79
    )
    const casillaAutonomica = casilla(
      contexto,
      "cuota_liquida_autonomica_incrementada",
      exactoEnCentimos(entrada.cuotaLiquidaAutonomicaIncrementada),
      "Dato de la etapa anterior (cuota líquida autonómica más incrementos por pérdida de deducciones)",
      art79
    )
    const cuotaLiquidaIncrementadaTotal =
      entrada.cuotaLiquidaEstatalIncrementada.plus(
        entrada.cuotaLiquidaAutonomicaIncrementada
      )
    const casillaTotal = casilla(
      contexto,
      "cuota_liquida_incrementada_total",
      exactoEnCentimos(cuotaLiquidaIncrementadaTotal),
      "estatal incrementada + autonómica incrementada",
      art79
    )

    const deduccionesCuota: ReadonlyArray<DeduccionCuota> = [
      ...dobleImposicion.map(
        (calculada): DeduccionCuota => ({
          id: "deduccion_doble_imposicion_internacional",
          calculada: calculada.deduccion,
          formula:
            "Σ por grupo (general, rendimientos y ganancias del ahorro) de min(impuesto extranjero, tipo medio efectivo × base gravada fuera)",
          procedencia: calculada.procedencia,
        })
      ),
      ...art80Bis.map(
        (calculada): DeduccionCuota => ({
          id: "deduccion_rendimientos_trabajo_actividades_art_80_bis",
          calculada: calculada.deduccion,
          formula:
            "min(400 − 0,1 × (base imponible − 8.000) acotado a [0, 400], tipo medio × rendimientos netos reducidos)",
          procedencia: calculada.procedencia,
        })
      ),
      ...da61.map(
        (calculada): DeduccionCuota => ({
          id: "deduccion_obtencion_rendimientos_trabajo_da_61",
          calculada: calculada.deduccion,
          formula:
            "min(importe por rendimientos íntegros del trabajo, cuota íntegra general × rendimientos netos / base liquidable general)",
          procedencia: calculada.procedencia,
        })
      ),
      ...transparencia.map(
        (calculada): DeduccionCuota => ({
          id: "deduccion_transparencia_fiscal_internacional",
          calculada,
          formula:
            "min(impuesto satisfecho, cuota íntegra española por la renta imputada)",
          procedencia: art79,
        })
      ),
      ...imagen.map(
        (calculada): DeduccionCuota => ({
          id: "deduccion_derechos_imagen",
          calculada,
          formula:
            "min(impuestos deducibles, cuota íntegra española por la renta imputada)",
          procedencia: art79,
        })
      ),
      ...Option.toArray(entrada.compensacionFiscalCapitalMobiliario).map(
        (declarada): DeduccionCuota => ({
          id: "compensacion_fiscal_capital_mobiliario",
          calculada: exactoEnCentimos(declarada),
          formula: "Importe declarado (compensación fiscal de 2012 a 2014)",
          procedencia: art79,
        })
      ),
      ...Option.toArray(entrada.retencionesRendimientosBonificados).map(
        (declarada): DeduccionCuota => ({
          id: "retenciones_rendimientos_bonificados",
          calculada: exactoEnCentimos(declarada),
          formula: "Importe declarado; deducible sin generar devolución",
          procedencia: art79,
        })
      ),
    ]

    const { casillasDeducciones, cuotaResultante } = deduccionesCuota.reduce(
      (estado, deduccion) => {
        const aplicada = Decimal.min(
          deduccion.calculada.liquidado,
          estado.cuotaResultante
        )
        const topada = aplicada.lt(deduccion.calculada.liquidado)

        return {
          cuotaResultante: estado.cuotaResultante.minus(aplicada),
          casillasDeducciones: [
            ...estado.casillasDeducciones,
            casilla(
              contexto,
              deduccion.id,
              { ...deduccion.calculada, liquidado: aplicada },
              deduccion.formula,
              deduccion.procedencia,
              topada
                ? [
                    `Calculada ${deduccion.calculada.liquidado.toFixed(2)}; limitada a la cuota restante para que la cuota resultante no sea negativa.`,
                  ]
                : []
            ),
          ],
        }
      },
      {
        cuotaResultante: cuotaLiquidaIncrementadaTotal,
        casillasDeducciones: [] as ReadonlyArray<CasillaCalculada>,
      }
    )
    const casillaCuotaResultante = casilla(
      contexto,
      "cuota_resultante_autoliquidacion",
      exactoEnCentimos(cuotaResultante),
      "cuota líquida incrementada total − deducciones de la cuota líquida total (nunca negativa)",
      procedencia([
        ...art79.referencias,
        anio <= 2014
          ? REFERENCIAS.lirpfArt103Hasta2014
          : REFERENCIAS.lirpfArt103Desde2015,
      ])
    )

    const procedenciaPagos = procedencia([
      ...art79.referencias,
      anio <= 2014
        ? REFERENCIAS.lirpfArt101Hasta2014
        : REFERENCIAS.lirpfArt101Desde2015,
    ])
    const casillasPagos = pagos.porCasilla.map((enCasilla) =>
      casilla(
        contexto,
        enCasilla.casilla,
        exactoEnCentimos(enCasilla.importe),
        enCasilla.casilla === "pagos_atribucion_rentas"
          ? `Suma de retenciones atribuidas (${enCasilla.clases.join(", ")}): una sola casilla hasta 2018`
          : `Importe certificado o ingresado, sin recalcular: ${enCasilla.pagos
              .map(
                ({ importe, origen }) =>
                  `${origen.trim()} (${importe.toFixed(2)})`
              )
              .join(" + ")}`,
        procedenciaPagos
      )
    )
    const casillaTotalPagos = casilla(
      contexto,
      "total_pagos_a_cuenta",
      exactoEnCentimos(pagos.total),
      "Suma de las casillas de retenciones, ingresos a cuenta y pagos fraccionados",
      procedenciaPagos
    )
    const cuotaDiferencial = cuotaResultante.minus(pagos.total)
    const casillaCuotaDiferencial = casilla(
      contexto,
      "cuota_diferencial",
      exactoEnCentimos(cuotaDiferencial),
      "cuota resultante de la autoliquidación − total pagos a cuenta",
      art79
    )

    const casillasMaternidad = maternidad.flatMap((calculada) => [
      casilla(
        contexto,
        "deduccion_maternidad",
        calculada.deduccion,
        "Σ por hijo de 100 euros por mes con derecho (+150 en el mes de los 30 días cotizados desde 2023), prorrateado y con los límites del ejercicio",
        calculada.procedencia
      ),
      casilla(
        contexto,
        "abono_anticipado_maternidad",
        exactoEnCentimos(calculada.abonoAnticipado),
        "Importe percibido de forma anticipada (no minora la cuota diferencial: se suma)",
        calculada.procedencia
      ),
      ...(anio >= 2018
        ? [
            casilla(
              contexto,
              "incremento_maternidad_gastos_custodia",
              calculada.incrementoCustodia,
              "Σ por hijo de 1.000 / 12 por mes completo de custodia con derecho, con los límites del ejercicio",
              calculada.procedencia
            ),
          ]
        : []),
    ])
    const casillasArt81Bis = art81Bis.porTipo.flatMap((total) => [
      casilla(
        contexto,
        CASILLAS_ART_81_BIS[total.tipo].deduccion,
        total.deduccion,
        "Σ mensual de 1.200 / 12 entre contribuyentes con derecho, más incrementos; límite de cotizaciones sólo en meses de alta",
        art81Bis.procedencia
      ),
      casilla(
        contexto,
        CASILLAS_ART_81_BIS[total.tipo].abono,
        exactoEnCentimos(total.abonoAnticipado),
        "Importe percibido de forma anticipada (se suma al resultado)",
        art81Bis.procedencia
      ),
    ])
    const casillasRegularizacion =
      anio >= 2015
        ? [
            ...(entrada.regularizacionAbonosDescendientesSinMinimo.gt(0)
              ? [
                  casilla(
                    contexto,
                    "regularizacion_abono_descendientes_sin_minimo",
                    exactoEnCentimos(
                      entrada.regularizacionAbonosDescendientesSinMinimo
                    ),
                    "Cobro anticipado sin derecho al mínimo por descendientes, a reintegrar",
                    art81Bis.procedencia
                  ),
                ]
              : []),
            ...(entrada.regularizacionAbonosAscendientesSinMinimo.gt(0)
              ? [
                  casilla(
                    contexto,
                    "regularizacion_abono_ascendientes_sin_minimo",
                    exactoEnCentimos(
                      entrada.regularizacionAbonosAscendientesSinMinimo
                    ),
                    "Cobro anticipado sin derecho al mínimo por ascendientes, a reintegrar",
                    art81Bis.procedencia
                  ),
                ]
              : []),
          ]
        : []

    const sumaDe = (
      casillas: ReadonlyArray<CasillaCalculada>,
      ids: ReadonlyArray<IdCasilla>
    ) =>
      casillas
        .filter(({ id }) => ids.includes(id))
        .reduce((total, { liquidado }) => total.plus(liquidado), CERO)
    const deduccionesResultado = sumaDe(
      [...casillasMaternidad, ...casillasArt81Bis],
      [
        "deduccion_maternidad",
        "incremento_maternidad_gastos_custodia",
        ...Object.values(CASILLAS_ART_81_BIS).map(({ deduccion }) => deduccion),
      ]
    )
    const abonosResultado = sumaDe(
      [...casillasMaternidad, ...casillasArt81Bis],
      [
        "abono_anticipado_maternidad",
        ...Object.values(CASILLAS_ART_81_BIS).map(({ abono }) => abono),
      ]
    )
    const regularizaciones = sumaDe(casillasRegularizacion, [
      "regularizacion_abono_descendientes_sin_minimo",
      "regularizacion_abono_ascendientes_sin_minimo",
    ])
    const atrasosOpt =
      entrada.atrasosMaternidad2020y2021En2022 ?? Option.none()
    let totalAtrasosMaternidad = CERO
    const casillasAtrasosMaternidad: Array<CasillaCalculada> = []
    if (Option.isSome(atrasosOpt)) {
      if (anio !== 2022) {
        return yield* Effect.fail(
          entradaInvalida(
            "atrasosMaternidad2020y2021En2022",
            "Los atrasos de deducción por maternidad de 2020 y 2021 (DT 37.ª LIRPF, casillas 1912-1916) solo se declaran en el ejercicio 2022."
          )
        )
      }
      const atrasos = atrasosOpt.value
      const partes = [
        atrasos.importe2020,
        atrasos.importe2021,
        atrasos.incrementoCustodia2020 ?? CERO,
        atrasos.incrementoCustodia2021 ?? CERO,
      ]
      for (const parte of partes) {
        yield* exigirImporteDeclarado("atrasosMaternidad2020y2021En2022", parte)
      }
      totalAtrasosMaternidad = partes.reduce((a, b) => a.plus(b), CERO)
      if (totalAtrasosMaternidad.gt(0)) {
        casillasAtrasosMaternidad.push(
          casilla(
            contexto,
            "atrasos_maternidad_2020_2021",
            exactoEnCentimos(totalAtrasosMaternidad),
            "Atrasos de maternidad y custodia 2020-2021 aplicados en 2022 (DT 37.ª LIRPF, casillas 1912-1916)",
            procedencia([REFERENCIAS.lirpfArt81Desde2023])
          )
        )
      }
    }

    const ajuste0669 = entrada.ajusteDiscrepanciaCriterio0669 ?? CERO
    if (!ajuste0669.isZero() && anio < 2024) {
      return yield* Effect.fail(
        entradaInvalida(
          "ajusteDiscrepanciaCriterio0669",
          "La casilla 0669 por discrepancia de criterio administrativo (Orden HAC/242/2025) sólo existe a partir del ejercicio 2024."
        )
      )
    }
    const casillasDiscrepancia: Array<CasillaCalculada> = ajuste0669.isZero()
      ? []
      : [
          casilla(
            contexto,
            "discrepancia_criterio",
            exactoEnCentimos(ajuste0669),
            "Ajuste por discrepancia de criterio administrativo (casilla 0669)",
            art79
          ),
        ]

    const resultadoDeclaracion = cuotaDiferencial
      .minus(deduccionesResultado)
      .minus(totalAtrasosMaternidad)
      .plus(abonosResultado)
      .plus(regularizaciones)
      .plus(ajuste0669)
    const casillaResultado = casilla(
      contexto,
      "resultado_declaracion",
      exactoEnCentimos(resultadoDeclaracion),
      "cuota diferencial − deducciones de los arts. 81 y 81 bis − atrasos maternidad + abonos anticipados + regularizaciones + discrepancia criterio",
      procedencia([
        ...art79.referencias,
        ...maternidad.flatMap((calculada) => calculada.procedencia.referencias),
        ...art81Bis.procedencia.referencias.filter(
          () => art81Bis.porTipo.length > 0
        ),
      ])
    )

    // Art. 103 LIRPF: los pagos a cuenta más lo que las deducciones de los
    // arts. 81 y 81 bis dejan pendiente tras sus abonos, compensados entre sí:
    // el suelo de cero se aplica una vez a la suma, no a cada deducción.
    const netoDeducciones = maternidad
      .reduce(
        (total, calculada) =>
          total
            .plus(calculada.deduccion.liquidado)
            .plus(calculada.incrementoCustodia.liquidado)
            .minus(calculada.abonoAnticipado),
        CERO
      )
      .plus(totalAtrasosMaternidad)
      .plus(
        art81Bis.porTipo.reduce(
          (total, deduccion) =>
            total
              .plus(deduccion.deduccion.liquidado)
              .minus(deduccion.abonoAnticipado),
          CERO
        )
      )
    const limiteDevolucionArt103 = pagos.total.plus(
      Decimal.max(CERO, netoDeducciones)
    )

    const casillas = [
      casillaEstatal,
      casillaAutonomica,
      casillaTotal,
      ...casillasDeducciones,
      casillaCuotaResultante,
      ...casillasPagos,
      casillaTotalPagos,
      casillaCuotaDiferencial,
      ...casillasMaternidad,
      ...casillasAtrasosMaternidad,
      ...casillasArt81Bis,
      ...casillasRegularizacion,
      ...casillasDiscrepancia,
      casillaResultado,
    ]

    return {
      _tag: "CierreCuotaDiferencial",
      anio,
      casillas,
      cuotaLiquidaIncrementadaTotal,
      cuotaResultanteAutoliquidacion: cuotaResultante,
      totalPagosACuenta: pagos.total,
      cuotaDiferencial,
      resultadoDeclaracion,
      sentido: resultadoDeclaracion.gt(0)
        ? "a_ingresar"
        : resultadoDeclaracion.lt(0)
          ? "a_devolver"
          : "sin_importe",
      limiteDevolucionArt103,
      empatesMedioCentimo: casillas
        .filter(({ empateMedioCentimo }) => empateMedioCentimo)
        .map(({ id }) => id),
      estadoVerificacion: combinarEstados(
        casillas.flatMap(({ procedencia: importe, procedenciaRedondeo }) => [
          importe.estado,
          procedenciaRedondeo.estado,
        ])
      ),
      dobleImposicionInternacional: Option.fromNullishOr(dobleImposicion[0]),
      deduccionArt80Bis: Option.fromNullishOr(art80Bis[0]),
      deduccionObtencionRendimientosTrabajo: Option.fromNullishOr(da61[0]),
      pagosACuenta: pagos,
      maternidad: Option.fromNullishOr(maternidad[0]),
      deduccionesArt81Bis: art81Bis,
    } satisfies CierreCuotaDiferencial
  }
)
