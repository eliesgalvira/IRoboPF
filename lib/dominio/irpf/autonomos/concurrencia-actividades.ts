/**
 * Concurrencia de varias actividades económicas en el mismo ejercicio
 * (arts. 28, 30 y 32 LIRPF; arts. 28, 30 y 35 RIRPF).
 *
 * Reglas normativas aplicadas:
 * - Incompatibilidad entre estimación directa normal y simplificada (art. 28
 *   RIRPF) y entre estimación directa y objetiva (art. 35 RIRPF): falla en
 *   cerrado si se mezclan métodos incompatibles en el mismo contribuyente.
 * - Límite conjunto anual de gastos de difícil justificación (art. 30.2.4.ª
 *   LIRPF y art. 30.2.ª RIRPF): 2.000 € anuales en 2015-2025, 3.000 € en
 *   2026 (DA 67.ª), sin límite en 2012-2014, repartido proporcionalmente
 *   entre las actividades con rendimiento neto previo positivo.
 * - Integración única en el Corte 1 (`liquidarCorte1ConRentas`) y conciliación
 *   única de pagos a cuenta y retenciones en F9 (`cerrarCuotaDiferencial`),
 *   evitando cualquier doble cómputo de pagos fraccionados o retenciones.
 */
import Decimal from "decimal.js"
import { Effect, Option } from "effect"

import { centimosAEuros, IMPORTE_CERO } from "../../dinero/importe-monetario"
import {
  cerrarCuotaDiferencial,
  entradaCierreDesdeCuotaLiquida,
  type CierreCuotaDiferencial,
  type OpcionesCierreCuotaDiferencial,
} from "../cuota-diferencial/cierre-cuota-diferencial"
import type { PagoACuentaDeclarado } from "../cuota-diferencial/pagos-a-cuenta"
import {
  LiquidacionCorte2NoDeterminada,
  ReglaPendienteCorte2,
} from "../errores-corte2"
import type { ComponenteRenta } from "../integracion/bases-corte1"
import {
  type HechosCorte1,
  type LiquidacionCorte1,
  liquidarCorte1ConRentas,
} from "../liquidar-corte1"
import {
  type ActividadDirectaCorte2,
  type CotizacionRetaCorte2,
  type PagosACuentaCorte2,
  type PagosACuentaLiquidados,
  resolverOtrasRetenciones,
} from "../liquidar-corte2"
import { cuantizar } from "../trabajo/traza-normativa"
import { LIMITE_DIFICIL_JUSTIFICACION } from "./datos-rendimiento"
import { calcularModelo130, type Modelo130 } from "./modelo-130"
import { buscarParametro, valorDecimal } from "./parametro"
import {
  calcularRendimientoNeto,
  type Modalidad,
  type Territorio,
} from "./rendimiento-neto"
import type { Resultado } from "./traza"

export interface ActividadConcurrenteEntrada {
  readonly id: string
  readonly actividad: Omit<ActividadDirectaCorte2, "reta">
}

export interface HechosConcurrenciaActividadesCorte2 extends HechosCorte1 {
  /** Dos o más actividades económicas ejercidas en el mismo ejercicio. */
  readonly actividades: ReadonlyArray<ActividadConcurrenteEntrada>
  /** Cotización única del titular al RETA (asignada proporcionalmente o a la primera actividad). */
  readonly reta: CotizacionRetaCorte2
  /**
   * Pagos fraccionados consolidados del Modelo 130 (un único modelo por
   * contribuyente en estimación directa, art. 109.1 RIRPF) o null para sumar
   * las retenciones de cada actividad y el modelo 130 de la actividad principal.
   */
  readonly modelo130Consolidado?: ActividadDirectaCorte2["modelo130"]
  readonly pagosACuenta: PagosACuentaCorte2
  readonly cierreDiferencial?: OpcionesCierreCuotaDiferencial
}

export interface ActividadConcurrenteLiquidada {
  readonly id: string
  readonly ingresosCentimos: number
  readonly gastosDeduciblesCentimos: number
  readonly rendimientoNetoPrevioCentimos: number
  readonly dificilJustificacionBrutaCentimos: number
  readonly dificilJustificacionAplicadaCentimos: number
  readonly rendimientoNetoCentimos: number
  readonly retencionesActividadCentimos: number
  readonly obtenidaEnCeutaMelilla: boolean
}

export interface LiquidacionConcurrenciaActividadesCorte2 {
  readonly actividades: ReadonlyArray<ActividadConcurrenteLiquidada>
  readonly limiteConjuntoDificilJustificacionCentimos: number | null
  readonly totalDificilJustificacionAplicadaCentimos: number
  readonly rendimientoNetoTotalCentimos: number
  readonly corte1: LiquidacionCorte1
  readonly modelo130: Modelo130 | null
  readonly pagosACuenta: PagosACuentaLiquidados
  readonly cuotaLiquidaTotalCentimos: number
  readonly cuotaDiferencialCentimos: number
  readonly resultadoDeclaracionCentimos: number
  readonly cierre: CierreCuotaDiferencial
}

const exigir = <A>(
  etapa: "actividad" | "pagos-a-cuenta",
  resultado: Resultado<A>
): Effect.Effect<
  Extract<Resultado<A>, { readonly _tag: "Calculado" }>,
  LiquidacionCorte2NoDeterminada | ReglaPendienteCorte2
> => {
  switch (resultado._tag) {
    case "Calculado":
      return Effect.succeed(resultado)
    case "Incompleto":
      return Effect.fail(
        new LiquidacionCorte2NoDeterminada({
          etapa,
          motivo: "DatosIncompletos",
          detalle: resultado.causas
            .map((c) => `${c.concepto}: ${c.motivo}`)
            .join(" "),
        })
      )
    case "FueraDeAlcance":
      return Effect.fail(
        new ReglaPendienteCorte2({
          etapa,
          regla: "SupuestoFueraDelModuloAutonomos",
          detalle: resultado.motivo,
        })
      )
  }
}

const modalidad = (
  m: ActividadDirectaCorte2["metodo"]
): Modalidad => (m === "directa-normal" ? "normal" : "simplificada")

const territorioDe = (
  a: Omit<ActividadDirectaCorte2, "reta">
): Territorio => (a.obtenidaEnCeutaMelilla === true ? "ceuta-melilla" : "general")

/**
 * Liquida dos o más actividades económicas concurrentes en estimación directa
 * aplicando el límite anual conjunto de gastos de difícil justificación
 * (art. 30.2.4.ª LIRPF / art. 30.2.ª RIRPF) y conciliando una sola vez los
 * pagos fraccionados y las retenciones en el cierre diferencial (F9).
 */
export const liquidarConcurrenciaActividadesCorte2 = Effect.fn(
  "LiquidacionCorte2.concurrenciaActividades"
)(function* (hechos: HechosConcurrenciaActividadesCorte2) {
  const {
    actividades,
    reta,
    modelo130Consolidado,
    pagosACuenta,
    cierreDiferencial,
    ...hechosCorte1
  } = hechos
  const { ejercicio } = hechos

  if (actividades.length < 2) {
    return yield* new LiquidacionCorte2NoDeterminada({
      etapa: "hechos",
      motivo: "HechosContradictorios",
      detalle:
        "La liquidación de concurrencia exige al menos dos actividades económicas.",
    })
  }

  const metodos = new Set(actividades.map((a) => a.actividad.metodo))
  if (metodos.size > 1) {
    return yield* new LiquidacionCorte2NoDeterminada({
      etapa: "hechos",
      motivo: "HechosContradictorios",
      detalle:
        "Incompatibilidad de modalidades (art. 28 RIRPF): un mismo contribuyente no puede simultanear estimación directa normal y directa simplificada en el mismo ejercicio.",
    })
  }

  const metodoComun = actividades[0]!.actividad.metodo
  const optaArt32_2Alguno = actividades.some(
    (a) => a.actividad.datos.optaReduccionArt32_2
  )
  const optaArt32_2Todos = actividades.every(
    (a) => a.actividad.datos.optaReduccionArt32_2
  )
  if (optaArt32_2Alguno && !optaArt32_2Todos) {
    return yield* new LiquidacionCorte2NoDeterminada({
      etapa: "hechos",
      motivo: "HechosContradictorios",
      detalle:
        "La opción por la reducción del art. 32.2.1.º (que excluye la difícil justificación) aplica al conjunto de actividades del contribuyente.",
    })
  }

  // Validación previa de atribución de rentas (arts. 86 a 90 y 32.2.2.º g LIRPF)
  // y de otras retenciones (art. 79.e LIRPF) antes de liquidar.
  for (const entrada of actividades) {
    const { actividad } = entrada
    if (actividad.enAtribucionRentas) {
      if (actividad.atribucionRentas === undefined) {
        return yield* new ReglaPendienteCorte2({
          etapa: "hechos",
          regla: "AtribucionRentas",
          detalle: `Actividad ${entrada.id}: los rendimientos en atribución de rentas (arts. 86 a 90 LIRPF) requieren informar \`atribucionRentas.porcentajeParticipacion\`.`,
        })
      }
      const pct = actividad.atribucionRentas.porcentajeParticipacion
      if (pct.lte(0) || pct.gt(100)) {
        return yield* new LiquidacionCorte2NoDeterminada({
          etapa: "hechos",
          motivo: "HechosContradictorios",
          detalle: `Actividad ${entrada.id}: el porcentaje de participación en atribución de rentas (${pct.toFixed()} %) debe estar en el intervalo (0, 100].`,
        })
      }
      if (optaArt32_2Todos) {
        return yield* new LiquidacionCorte2NoDeterminada({
          etapa: "hechos",
          motivo: "HechosContradictorios",
          detalle:
            "La reducción del art. 32.2.1.º LIRPF no procede si alguna actividad se ejerce en régimen de atribución de rentas (art. 32.2.2.º g LIRPF).",
        })
      }
    }
  }
  const otrasRetenciones = yield* resolverOtrasRetenciones(hechos)

  // Cuota RETA única del contribuyente: se imputa íntegra a la primera actividad
  // directa (o a nivel personal del socio en la primera atribuida si todas están
  // en atribución) para evitar doble deducción entre actividades concurrentes.
  const indiceRetaDirecta = actividades.findIndex(
    (a) => !a.actividad.enAtribucionRentas
  )
  const indiceReta = indiceRetaDirecta >= 0 ? indiceRetaDirecta : 0
  const resultadosParciales: Array<{
    readonly id: string
    readonly actividad: Omit<ActividadDirectaCorte2, "reta">
    readonly ingresos: Decimal
    readonly gastos: Decimal
    readonly previo: Decimal
    readonly dificilIndividual: Decimal
    readonly retencionesActividadCentimos: number
  }> = []

  for (let i = 0; i < actividades.length; i++) {
    const entrada = actividades[i]!
    const { actividad } = entrada
    const factorAtribucion =
      actividad.enAtribucionRentas && actividad.atribucionRentas !== undefined
        ? actividad.atribucionRentas.porcentajeParticipacion.div(100)
        : null
    const cuotasEnEntidad =
      factorAtribucion === null && i === indiceReta
        ? reta.cuotasPagadas
        : IMPORTE_CERO
    const calculado = yield* exigir(
      "actividad",
      calcularRendimientoNeto({
        ...actividad.datos,
        ejercicio,
        periodo: { _tag: "Anual" },
        territorio: territorioDe(actividad),
        modalidad: modalidad(actividad.metodo),
        regimenIva: actividad.perfil.regimenIva,
        cuotasSeguridadSocial: cuotasEnEntidad,
      })
    )
    const rEntidad = calculado.valor
    const cuotasSocio =
      factorAtribucion !== null && i === indiceReta
        ? reta.cuotasPagadas
        : IMPORTE_CERO
    const ingresos =
      factorAtribucion === null
        ? rEntidad.ingresos
        : rEntidad.ingresos.mul(factorAtribucion)
    const gastos =
      factorAtribucion === null
        ? rEntidad.gastosDeducibles
        : rEntidad.gastosDeducibles.mul(factorAtribucion).plus(cuotasSocio)
    const previo =
      factorAtribucion === null
        ? rEntidad.rendimientoNetoPrevio
        : rEntidad.rendimientoNetoPrevio
            .mul(factorAtribucion)
            .minus(cuotasSocio)
    const dificilIndividual =
      factorAtribucion === null
        ? rEntidad.dificilJustificacion
        : rEntidad.dificilJustificacion.mul(factorAtribucion)

    const retT4 = actividad.modelo130.trimestres[3].retencionesAcumuladas
    const retCent = retT4.mul(100)
    if (!retCent.isInteger()) {
      return yield* new LiquidacionCorte2NoDeterminada({
        etapa: "pagos-a-cuenta",
        motivo: "ImporteConFraccionDeCentimo",
        detalle: `Retenciones de actividad ${entrada.id} con fracción de céntimo.`,
      })
    }
    resultadosParciales.push({
      id: entrada.id,
      actividad,
      ingresos,
      gastos,
      previo,
      dificilIndividual,
      retencionesActividadCentimos: retCent.toNumber(),
    })
  }

  // Límite conjunto anual de gastos de difícil justificación (art. 30.2.4.ª LIRPF).
  const limiteParam =
    metodoComun === "directa-simplificada" && !optaArt32_2Todos
      ? buscarParametro(LIMITE_DIFICIL_JUSTIFICACION, ejercicio)
      : Option.none()
  const limiteConjuntoEuros = Option.isSome(limiteParam)
    ? valorDecimal(limiteParam.value)
    : null
  const limiteConjuntoCentimos =
    limiteConjuntoEuros === null
      ? null
      : limiteConjuntoEuros.mul(100).toNumber()

  const sumaDificilBruta = resultadosParciales.reduce(
    (acc, r) => acc.plus(r.dificilIndividual),
    IMPORTE_CERO
  )
  const excedeLimiteConjunto =
    limiteConjuntoEuros !== null && sumaDificilBruta.gt(limiteConjuntoEuros)

  const liquidadas: Array<ActividadConcurrenteLiquidada> = []
  let dificilRestanteCentimos = limiteConjuntoCentimos ?? 0

  for (let i = 0; i < resultadosParciales.length; i++) {
    const r = resultadosParciales[i]!
    const ingresosCent = cuantizar(r.ingresos, "mitadArriba").centimos
    const gastosCent = cuantizar(r.gastos, "mitadArriba").centimos
    const previoCent = ingresosCent - gastosCent
    const dificilBrutaCent = cuantizar(
      r.dificilIndividual,
      "mitadArriba"
    ).centimos

    let dificilAplicadaCent: number
    if (!excedeLimiteConjunto) {
      dificilAplicadaCent = dificilBrutaCent
    } else if (i === resultadosParciales.length - 1) {
      // Última actividad absorbe el resto exacto del tope conjunto en céntimos.
      dificilAplicadaCent = Math.max(0, dificilRestanteCentimos)
    } else {
      const proporcion = r.dificilIndividual
        .div(sumaDificilBruta)
        .mul(limiteConjuntoEuros!)
      dificilAplicadaCent = Math.min(
        dificilRestanteCentimos,
        cuantizar(proporcion, "mitadArriba").centimos
      )
      dificilRestanteCentimos -= dificilAplicadaCent
    }

    liquidadas.push({
      id: r.id,
      ingresosCentimos: ingresosCent,
      gastosDeduciblesCentimos: gastosCent,
      rendimientoNetoPrevioCentimos: previoCent,
      dificilJustificacionBrutaCentimos: dificilBrutaCent,
      dificilJustificacionAplicadaCentimos: dificilAplicadaCent,
      rendimientoNetoCentimos: previoCent - dificilAplicadaCent,
      retencionesActividadCentimos: r.retencionesActividadCentimos,
      obtenidaEnCeutaMelilla: r.actividad.obtenidaEnCeutaMelilla === true,
    })
  }

  const totalDificilAplicada = liquidadas.reduce(
    (acc, a) => acc + a.dificilJustificacionAplicadaCentimos,
    0
  )
  const rendimientoNetoTotal = liquidadas.reduce(
    (acc, a) => acc + a.rendimientoNetoCentimos,
    0
  )

  const componentes: ReadonlyArray<ComponenteRenta> = liquidadas.map((a) => ({
    concepto: `actividadEconomica:${a.id}`,
    base: "general" as const,
    clase: "rendimiento" as const,
    centimos: a.rendimientoNetoCentimos,
    rendimientoNetoSinReduccionCentimos: a.rendimientoNetoCentimos,
    obtenidaEnCeutaMelilla: a.obtenidaEnCeutaMelilla,
    parrafoCeutaMelilla: a.obtenidaEnCeutaMelilla ? ("c" as const) : null,
    pasos: [],
  }))

  const corte1 = yield* liquidarCorte1ConRentas(hechosCorte1, componentes)

  // Modelo 130 único consolidado (si se aporta) para no duplicar pagos fraccionados.
  let modelo130Calculado: Modelo130 | null = null
  let pagosFraccionadosCentimos = 0
  if (modelo130Consolidado !== undefined) {
    const primera = actividades[0]!.actividad
    const [t1, t2, t3, t4] = modelo130Consolidado.trimestres
    const toAcum = (tr: typeof t1) => ({
      ...tr,
      rendimiento: {
        ...tr.rendimiento,
        territorio: territorioDe(primera),
        modalidad: modalidad(primera.metodo),
        regimenIva: primera.perfil.regimenIva,
        optaReduccionArt32_2: primera.datos.optaReduccionArt32_2,
      },
    })
    const m130 = yield* exigir(
      "pagos-a-cuenta",
      calcularModelo130({
        ejercicio,
        naturaleza: primera.perfil.naturaleza,
        trimestres: [toAcum(t1), toAcum(t2), toAcum(t3), toAcum(t4)],
        referenciaDispensa: modelo130Consolidado.referenciaDispensa,
        rendimientoEjercicioAnterior:
          modelo130Consolidado.rendimientoEjercicioAnterior,
        irregularObtenidoDeFormaHabitual:
          primera.reducciones.irregularObtenidoDeFormaHabitual,
      })
    )
    modelo130Calculado = m130.valor
    pagosFraccionadosCentimos = m130.valor.trimestres.reduce(
      (acc, tr) => acc + cuantizar(tr.aIngresar, "mitadArriba").centimos,
      0
    )
  }

  // Retenciones de actividades: si hay Modelo 130 consolidado, toma las
  // retenciones acumuladas de su T4; si no, suma las de cada actividad sin duplicar.
  const retencionesActividadCentimos =
    modelo130Consolidado !== undefined
      ? cuantizar(
          modelo130Consolidado.trimestres[3].retencionesAcumuladas,
          "mitadArriba"
        ).centimos
      : liquidadas.reduce((acc, a) => acc + a.retencionesActividadCentimos, 0)

  const otrasRetencionesCentimos = otrasRetenciones.totalCentimos
  const pagos: PagosACuentaLiquidados = {
    retencionesTrabajoCentimos: pagosACuenta.retencionesTrabajoCentimos,
    retencionesActividadCentimos,
    otrasRetencionesCentimos,
    pagosFraccionadosCentimos,
    totalCentimos:
      pagosACuenta.retencionesTrabajoCentimos +
      retencionesActividadCentimos +
      otrasRetencionesCentimos +
      pagosFraccionadosCentimos,
  }

  const pagosDeclaradosF9: Array<PagoACuentaDeclarado> = [
    ...(pagos.retencionesTrabajoCentimos > 0
      ? [
          {
            clase: "rendimientos_trabajo" as const,
            importe: centimosAEuros(pagos.retencionesTrabajoCentimos),
            origen: "certificado-retenciones-trabajo",
          },
        ]
      : []),
    ...(pagos.retencionesActividadCentimos > 0
      ? [
          {
            clase: "actividades_economicas" as const,
            importe: centimosAEuros(pagos.retencionesActividadCentimos),
            origen: "retenciones-actividades-concurrentes",
          },
        ]
      : []),
    ...otrasRetenciones.declarados,
    ...(pagos.pagosFraccionadosCentimos > 0
      ? [
          {
            clase: "pagos_fraccionados_actividades" as const,
            importe: centimosAEuros(pagos.pagosFraccionadosCentimos),
            origen: "modelo-130-consolidado",
          },
        ]
      : []),
  ]

  const cierre = yield* cerrarCuotaDiferencial(
    entradaCierreDesdeCuotaLiquida({
      anio: ejercicio,
      cuotaLiquidaEstatalCentimos: corte1.cuotaLiquida.estatal.centimos,
      cuotaLiquidaAutonomicaCentimos: corte1.cuotaLiquida.autonomico.centimos,
      pagosACuenta: pagosDeclaradosF9,
      ...(cierreDiferencial === undefined
        ? {}
        : { opciones: cierreDiferencial }),
    })
  ).pipe(
    Effect.mapError(
      (error) =>
        new LiquidacionCorte2NoDeterminada({
          etapa: "cuota-diferencial",
          motivo: "EntradaCuotaDiferencialInvalida",
          detalle: `${error.campo}: ${error.motivo}`,
        })
    )
  )

  return {
    actividades: liquidadas,
    limiteConjuntoDificilJustificacionCentimos: limiteConjuntoCentimos,
    totalDificilJustificacionAplicadaCentimos: totalDificilAplicada,
    rendimientoNetoTotalCentimos: rendimientoNetoTotal,
    corte1,
    modelo130: modelo130Calculado,
    pagosACuenta: pagos,
    cuotaLiquidaTotalCentimos: corte1.cuotaLiquidaTotalCentimos,
    cuotaDiferencialCentimos: cierre.cuotaDiferencial.mul(100).toNumber(),
    resultadoDeclaracionCentimos: cierre.resultadoDeclaracion
      .mul(100)
      .toNumber(),
    cierre,
  } satisfies LiquidacionConcurrenciaActividadesCorte2
})
