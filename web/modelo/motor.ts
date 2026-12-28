/**
 * Un caso de la hoja pasado por el motor: precargas, liquidación anual,
 * grafo de procedencia y la segunda liquidación del tipo marginal.
 *
 * Todo error tipado del motor vuelve como `MotivoNoLiquidada`, con su
 * etiqueta y sus campos tal cual, para que la interfaz lo explique. Nada se
 * convierte en cero ni en excepción.
 */
import Decimal from "decimal.js"
import { Cause, Effect, Exit, Option } from "effect"

import type { EdicionBoe } from "@/lib/dominio/irpf/autonomos/evidencia"
import {
  ORDEN_COTIZACION_2022,
  ORDEN_COTIZACION_2023,
  ORDEN_COTIZACION_2024,
  ORDEN_COTIZACION_2025,
  ORDEN_COTIZACION_2026,
} from "@/lib/dominio/irpf/autonomos/ediciones"
import type { DiscapacidadFiscal } from "@/lib/dominio/irpf/caso-fiscal-anual"
import { liquidarHalfUp } from "@/lib/dominio/irpf/cuota-diferencial/redondeo"
import {
  type DiscapacidadRetencion,
  type EntradaRetencionTrabajo,
  type SimulacionRetencionTrabajo,
  simularRetencionTrabajo,
} from "@/lib/dominio/irpf/cuota-diferencial/retencion-trabajo/simulador-retencion-trabajo"
import {
  type GrafoProcedencia,
  construirGrafoProcedencia,
} from "@/lib/dominio/irpf/auditoria/grafo-procedencia"
import {
  type EntradaLiquidacionAnualUnificada,
  type LiquidacionAnualUnificada,
  liquidarAnualUnificada,
} from "@/lib/dominio/irpf/liquidar-anual-unificada"
import { calcularDesgloseCotizacionesSociales } from "@/lib/dominio/laboral/cotizaciones-sociales"
import type { AnioFiscal } from "@/lib/dominio/normativa/anio-fiscal"

import {
  type Caso,
  conHechos,
  conPrecargaRetenciones,
  conSalario,
  entradaConActividad,
  hechosDe,
  salarioDe,
} from "./caso"
import {
  type DeduccionTrabajo,
  conDeduccionTrabajo,
  pedirArt80Bis,
  pedirDeduccionTrabajo,
} from "./deduccion-trabajo"
import { centimosDeDecimal, decimalDeCentimos } from "./dinero"

// ─── Errores del motor como estado explicable ───────────────────────────────

export interface MotivoNoLiquidada {
  /** Etiqueta del error del motor (`ReglaPendienteCorte1`, `SinCobertura`…). */
  readonly codigo: string
  /** Campos del error tal como los devuelve el motor. */
  readonly campos: ReadonlyArray<{
    readonly clave: string
    readonly valor: string
  }>
  /** Error que no es de dominio: el motor falló al ejecutar. */
  readonly interno: boolean
}

const textoDeCampo = (valor: unknown): string | null => {
  if (typeof valor === "string") return valor
  if (
    typeof valor === "number" ||
    typeof valor === "bigint" ||
    typeof valor === "boolean"
  )
    return String(valor)
  if (Array.isArray(valor))
    return valor
      .map(textoDeCampo)
      .filter((t) => t !== null)
      .join(", ")
  if (valor !== null && typeof valor === "object") {
    const fecha = valor as { anio?: unknown; mes?: unknown; dia?: unknown }
    if (
      typeof fecha.anio === "number" &&
      typeof fecha.mes === "number" &&
      typeof fecha.dia === "number"
    ) {
      return `${String(fecha.dia).padStart(2, "0")}-${String(fecha.mes).padStart(2, "0")}-${fecha.anio}`
    }
    const conMensaje = valor as { mensaje?: unknown; detalle?: unknown }
    if (typeof conMensaje.mensaje === "string") return conMensaje.mensaje
    if (typeof conMensaje.detalle === "string") return conMensaje.detalle
  }
  return null
}

const motivoDeError = (error: unknown): MotivoNoLiquidada => {
  if (error === null || typeof error !== "object") {
    return {
      codigo: "Desconocido",
      campos: [{ clave: "detalle", valor: String(error) }],
      interno: true,
    }
  }
  const registro = error as Record<string, unknown>
  const codigo =
    typeof registro._tag === "string" ? registro._tag : "Desconocido"
  const campos = Object.entries(registro)
    .filter(
      ([clave]) =>
        clave !== "_tag" &&
        clave !== "stack" &&
        clave !== "name" &&
        clave !== "message"
    )
    .flatMap(([clave, valor]) => {
      const texto = textoDeCampo(valor)
      return texto === null || texto === "" ? [] : [{ clave, valor: texto }]
    })
  // `campo` es el nombre que el motor da al dato rechazado («fechaPago»): si el error trae
  // además su explicación, a quien lee le basta con ella.
  const enProsa = campos.filter(({ clave }) => clave !== "campo")
  return {
    codigo,
    campos: enProsa.length > 0 ? enProsa : campos,
    interno: false,
  }
}

export const motivoDeFallo = <E>(cause: Cause.Cause<E>): MotivoNoLiquidada => {
  const error = Cause.findErrorOption(cause)
  if (Option.isSome(error)) return motivoDeError(error.value)
  const defecto = Cause.squash(cause)
  return {
    codigo: "FalloInterno",
    campos: [
      {
        clave: "detalle",
        valor: defecto instanceof Error ? defecto.message : String(defecto),
      },
    ],
    interno: true,
  }
}

// ─── Precarga de la cotización del trabajador ───────────────────────────────

/** Orden de cotización de cada ejercicio que el repositorio conserva sellada. */
export const ORDENES_COTIZACION: Partial<Record<AnioFiscal, EdicionBoe>> = {
  2022: ORDEN_COTIZACION_2022,
  2023: ORDEN_COTIZACION_2023,
  2024: ORDEN_COTIZACION_2024,
  2025: ORDEN_COTIZACION_2025,
  2026: ORDEN_COTIZACION_2026,
}

export interface PrecargaCotizacion {
  readonly centimos: bigint
  readonly exacto: Decimal
  readonly empateMedioCentimo: boolean
  readonly salario: Decimal
  readonly baseCotizacion: Decimal
  readonly ordinaria: Decimal
  readonly mei: Decimal
  readonly solidaridad: Decimal
  /** Orden de cotización del ejercicio que conserva el repositorio, si la hay. */
  readonly fuente: EdicionBoe | null
}

/**
 * Cotización del trabajador por contingencias comunes, desempleo, formación
 * profesional, MEI y solidaridad sobre el salario íntegro, con la base máxima
 * del ejercicio. Redondeo al céntimo por la mitad hacia arriba.
 */
export const precargarCotizacion = (
  salario: bigint,
  ejercicio: AnioFiscal
): PrecargaCotizacion => {
  const bruto = decimalDeCentimos(salario)
  const desglose = calcularDesgloseCotizacionesSociales({
    salarioBrutoAnual: bruto,
    anio: ejercicio,
  })
  const importe = liquidarHalfUp(desglose.cotizacionTrabajador)
  return {
    centimos: centimosDeDecimal(importe.liquidado),
    exacto: importe.exacto,
    empateMedioCentimo: importe.empateMedioCentimo,
    salario: bruto,
    baseCotizacion: desglose.baseOrdinaria,
    ordinaria: desglose.cotizacionTrabajadorOrdinaria,
    mei: desglose.meiTrabajador,
    solidaridad: desglose.solidaridadTrabajador,
    fuente: ORDENES_COTIZACION[ejercicio] ?? null,
  }
}

const conCotizacionPrecargada = (
  caso: Caso,
  precarga: PrecargaCotizacion
): Caso =>
  conHechos(caso, (h) =>
    h.trabajo === null
      ? h
      : {
          ...h,
          trabajo: {
            ...h.trabajo,
            gastos: {
              ...h.trabajo.gastos,
              cotizacionesSeguridadSocialCentimos: Number(precarga.centimos),
            },
          },
        }
  )

// ─── Precarga de las retenciones del trabajo ────────────────────────────────

export type PrecargaRetencion =
  | {
      readonly _tag: "Simulada"
      readonly centimos: bigint
      readonly simulacion: SimulacionRetencionTrabajo
    }
  | { readonly _tag: "NoSimulada"; readonly motivo: MotivoNoLiquidada }

const discapacidadRetencion = (
  discapacidad: DiscapacidadFiscal
): DiscapacidadRetencion => {
  switch (discapacidad._tag) {
    case "SinDiscapacidad":
      return { grado: "sin_discapacidad", asistenciaOMovilidadReducida: false }
    case "Discapacidad33a64":
      return {
        grado: "desde_33_hasta_65",
        asistenciaOMovilidadReducida:
          discapacidad.necesitaAyudaOMovilidadReducida,
      }
    case "Discapacidad65OMas":
      return { grado: "desde_65", asistenciaOMovilidadReducida: true }
  }
}

/**
 * Lo que un pagador conoce del perceptor (art. 88 RIRPF) sacado de los
 * hechos: retribución anual, gastos de las letras a) a c) del art. 19.2,
 * edad, discapacidad, movilidad y descendientes. Situación familiar 3: la
 * hoja no recoge cónyuge.
 */
const entradaRetencion = (caso: Caso): EntradaRetencionTrabajo | null => {
  const h = hechosDe(caso.entrada)
  if (h.trabajo === null) return null
  const { gastos } = h.trabajo
  return {
    anio: h.ejercicio,
    fechaPago: Option.none(),
    mesDevengo: Option.none(),
    diferimientoPagador: Option.none(),
    retribucionesAnuales: decimalDeCentimos(
      BigInt(h.trabajo.rendimientoIntegroCentimos)
    ),
    reduccionesIrregulares: decimalDeCentimos(
      BigInt(h.trabajo.irregularConReduccionCentimos)
    ),
    cotizaciones: decimalDeCentimos(
      BigInt(
        gastos.cotizacionesSeguridadSocialCentimos +
          gastos.derechosPasivosCentimos +
          gastos.colegiosHuerfanosCentimos
      )
    ),
    situacionFamiliar: "situacion3",
    tipoPerceptor: "activo",
    edad: h.contribuyente.edad,
    discapacidad: discapacidadRetencion(h.contribuyente.discapacidad),
    movilidadGeografica: h.trabajo.movilidadGeografica._tag !== "SinMovilidad",
    prolongacionActividadLaboral: h.trabajo.prolongacionActividadLaboral,
    descendientes: h.descendientes.map((d) => ({
      edad: d.edad,
      computoPorEntero: d.titulares === 1,
      adopcionOAcogimientoConIncremento: false,
      discapacidad: discapacidadRetencion(d.discapacidad),
    })),
    ascendientes: [],
    pensionCompensatoriaConyuge: new Decimal(0),
    anualidadesAlimentosHijos: new Decimal(0),
    contrato: "general",
    pagosViviendaHabitualConFinanciacionAjena: false,
    rendimientosCeutaMelilla: h.trabajo.obtenidoEnCeutaMelilla,
  }
}

const precargarRetencion = Effect.fn("hoja.precargarRetencion")(function* (
  caso: Caso
) {
  const entrada = entradaRetencion(caso)
  if (entrada === null) return null
  const salida = yield* Effect.exit(simularRetencionTrabajo(entrada))
  if (Exit.isFailure(salida))
    return {
      _tag: "NoSimulada",
      motivo: motivoDeFallo(salida.cause),
    } satisfies PrecargaRetencion
  return {
    _tag: "Simulada",
    centimos: centimosDeDecimal(salida.value.importeAnual.liquidado),
    simulacion: salida.value,
  } satisfies PrecargaRetencion
})

// ─── Liquidación ─────────────────────────────────────────────────────────────

export interface Precargas {
  readonly cotizacion: PrecargaCotizacion | null
  readonly retencion: PrecargaRetencion | null
}

/** Segunda liquidación con 100 € más de salario para el tipo marginal. */
export type Marginal =
  | {
      readonly _tag: "Calculado"
      readonly incrementoCentimos: bigint
      readonly cuotaCentimos: bigint
      readonly cuotaIncrementadaCentimos: bigint
      readonly cotizacionIncrementadaCentimos: bigint | null
    }
  | { readonly _tag: "SinTrabajo" }
  | { readonly _tag: "NoCalculado"; readonly motivo: MotivoNoLiquidada }

export type Liquidado =
  | {
      readonly _tag: "Liquidada"
      readonly caso: Caso
      /** El caso con las precargas ya escritas: lo que de verdad liquida el motor. */
      readonly casoEfectivo: Caso
      readonly entrada: EntradaLiquidacionAnualUnificada
      readonly liquidacion: LiquidacionAnualUnificada
      readonly grafo: GrafoProcedencia
      readonly precargas: Precargas
      readonly marginal: Marginal
      /** La deducción de la DA 61.ª pedida al cierre; null si no se pide. */
      readonly deduccionTrabajo: DeduccionTrabajo | null
    }
  | {
      readonly _tag: "NoLiquidada"
      readonly caso: Caso
      readonly motivo: MotivoNoLiquidada
    }

export const INCREMENTO_MARGINAL = 10_000n

/** Aplica las precargas que siguen vivas en el caso. */
const conPrecargas = Effect.fn("hoja.conPrecargas")(function* (caso: Caso) {
  const salario = salarioDe(caso)
  const cotizacion =
    caso.precargas.cotizacion && salario !== null
      ? precargarCotizacion(salario, hechosDe(caso.entrada).ejercicio)
      : null
  const conCotizacion =
    cotizacion === null ? caso : conCotizacionPrecargada(caso, cotizacion)
  const retencion = caso.precargas.retenciones
    ? yield* precargarRetencion(conCotizacion)
    : null
  const efectivo: Caso =
    retencion === null
      ? conCotizacion
      : {
          ...conCotizacion,
          entrada: conPrecargaRetenciones(
            conCotizacion.entrada,
            retencion._tag === "Simulada" ? retencion.centimos : 0n
          ),
        }
  const precargas: Precargas = { cotizacion, retencion }
  return { caso: efectivo, precargas }
})

type SalidaLiquidacion =
  | {
      readonly _tag: "Ok"
      /** Lo que de verdad liquida el motor, con la deducción del trabajo si se pide. */
      readonly entrada: EntradaLiquidacionAnualUnificada
      readonly liquidacion: LiquidacionAnualUnificada
      readonly deduccionTrabajo: DeduccionTrabajo | null
    }
  | { readonly _tag: "Error"; readonly motivo: MotivoNoLiquidada }

/**
 * Liquida la entrada del caso y, si le corresponde la deducción de la DA
 * 61.ª o, en 2012-2014, la del art. 80 bis, vuelve a liquidarla con sus
 * datos (`deduccion-trabajo.ts`). Toda liquidación de la hoja pasa por aquí:
 * la principal, la del tipo marginal y la de la referencia de Comparar.
 */
const liquidarEntrada = Effect.fn("hoja.liquidarEntrada")(function* (
  caso: Caso
) {
  const preparada = entradaConActividad(caso)
  if (preparada._tag === "PagoSinCasillaConActividad") {
    return {
      _tag: "Error",
      motivo: {
        codigo: "PagoSinCasillaConActividad",
        campos: [{ clave: "clase", valor: preparada.clase }],
        interno: false,
      },
    } satisfies SalidaLiquidacion
  }
  const salida = yield* Effect.exit(liquidarAnualUnificada(preparada.entrada))
  if (Exit.isFailure(salida))
    return {
      _tag: "Error",
      motivo: motivoDeFallo(salida.cause),
    } satisfies SalidaLiquidacion
  const pedido = yield* Effect.exit(
    pedirDeduccionTrabajo(preparada.entrada, salida.value)
  )
  if (Exit.isFailure(pedido))
    return {
      _tag: "Error",
      motivo: motivoDeFallo(pedido.cause),
    } satisfies SalidaLiquidacion
  switch (pedido.value._tag) {
    case "SinDeduccion": {
      const art80Bis = pedirArt80Bis(preparada.entrada, salida.value)
      if (art80Bis === null)
        return {
          _tag: "Ok",
          entrada: preparada.entrada,
          liquidacion: salida.value,
          deduccionTrabajo: null,
        } satisfies SalidaLiquidacion
      const entrada = conDeduccionTrabajo(preparada.entrada, {
        deduccionArt80Bis: art80Bis,
      })
      const conDeduccion = yield* Effect.exit(liquidarAnualUnificada(entrada))
      if (Exit.isFailure(conDeduccion))
        return {
          _tag: "Error",
          motivo: motivoDeFallo(conDeduccion.cause),
        } satisfies SalidaLiquidacion
      return {
        _tag: "Ok",
        entrada,
        liquidacion: conDeduccion.value,
        deduccionTrabajo: null,
      } satisfies SalidaLiquidacion
    }
    case "NoDeterminada":
      return {
        _tag: "Error",
        motivo: {
          codigo: "DeduccionTrabajoNoDeterminada",
          campos: [
            {
              clave: "detalle",
              valor: `La deducción por obtención de rendimientos del trabajo (DA 61.ª LIRPF) es de ${pedido.value.importes.map((i) => `${i} €`).join(" o ")} según qué rentas distintas del trabajo y qué rendimientos netos se cuenten, y la ley no lo fija.`,
            },
          ],
          interno: false,
        },
      } satisfies SalidaLiquidacion
    case "Pedir": {
      const { entrada: deduccion, otrasLecturas } = pedido.value
      const entrada = conDeduccionTrabajo(preparada.entrada, {
        deduccionObtencionRendimientosTrabajo: deduccion,
      })
      const conDeduccion = yield* Effect.exit(liquidarAnualUnificada(entrada))
      if (Exit.isFailure(conDeduccion))
        return {
          _tag: "Error",
          motivo: motivoDeFallo(conDeduccion.cause),
        } satisfies SalidaLiquidacion
      const liquidacion = conDeduccion.value
      return {
        _tag: "Ok",
        entrada,
        liquidacion,
        deduccionTrabajo: {
          entrada: deduccion,
          calculada: Option.getOrThrow(
            liquidacion.cierre.deduccionObtencionRendimientosTrabajo
          ),
          otrasLecturas,
        },
      } satisfies SalidaLiquidacion
    }
  }
})

const cuotaResultante = (liquidacion: LiquidacionAnualUnificada): bigint =>
  centimosDeDecimal(liquidacion.cierre.cuotaResultanteAutoliquidacion)

const calcularMarginal = Effect.fn("hoja.calcularMarginal")(function* (
  caso: Caso,
  efectivo: Caso,
  liquidacion: LiquidacionAnualUnificada
) {
  const salario = salarioDe(caso)
  if (salario === null) return { _tag: "SinTrabajo" } satisfies Marginal
  const masCien = conSalario(efectivo, salario + INCREMENTO_MARGINAL)
  const cotizacion = caso.precargas.cotizacion
    ? precargarCotizacion(
        salario + INCREMENTO_MARGINAL,
        hechosDe(caso.entrada).ejercicio
      )
    : null
  const salida = yield* liquidarEntrada(
    cotizacion === null ? masCien : conCotizacionPrecargada(masCien, cotizacion)
  )
  if (salida._tag === "Error")
    return { _tag: "NoCalculado", motivo: salida.motivo } satisfies Marginal
  return {
    _tag: "Calculado",
    incrementoCentimos: INCREMENTO_MARGINAL,
    cuotaCentimos: cuotaResultante(liquidacion),
    cuotaIncrementadaCentimos: cuotaResultante(salida.liquidacion),
    cotizacionIncrementadaCentimos: cotizacion?.centimos ?? null,
  } satisfies Marginal
})

/** Liquida un caso entero. Nunca falla: todo error vuelve como `NoLiquidada`. */
export const liquidarCaso = Effect.fn("hoja.liquidarCaso")(function* (
  caso: Caso
) {
  const { caso: efectivo, precargas } = yield* conPrecargas(caso)
  const salida = yield* liquidarEntrada(efectivo)
  if (salida._tag === "Error")
    return {
      _tag: "NoLiquidada",
      caso,
      motivo: salida.motivo,
    } satisfies Liquidado
  const grafo = construirGrafoProcedencia(salida.liquidacion)
  const marginal = yield* calcularMarginal(caso, efectivo, salida.liquidacion)
  return {
    _tag: "Liquidada",
    caso,
    casoEfectivo: efectivo,
    entrada: salida.entrada,
    liquidacion: salida.liquidacion,
    grafo,
    precargas,
    marginal,
    deduccionTrabajo: salida.deduccionTrabajo,
  } satisfies Liquidado as Liquidado
})

export type LiquidadoSinMarginal =
  | {
      readonly _tag: "Liquidada"
      readonly casoEfectivo: Caso
      readonly liquidacion: LiquidacionAnualUnificada
      readonly grafo: GrafoProcedencia
      readonly precargas: Precargas
      readonly deduccionTrabajo: DeduccionTrabajo | null
    }
  | { readonly _tag: "NoLiquidada"; readonly motivo: MotivoNoLiquidada }

/** Sólo la liquidación, sin marginal: la usa la comparación. */
export const liquidarSinMarginal = Effect.fn("hoja.liquidarSinMarginal")(
  function* (caso: Caso) {
    const { caso: efectivo, precargas } = yield* conPrecargas(caso)
    const salida = yield* liquidarEntrada(efectivo)
    if (salida._tag === "Error")
      return {
        _tag: "NoLiquidada",
        motivo: salida.motivo,
      } satisfies LiquidadoSinMarginal
    return {
      _tag: "Liquidada",
      casoEfectivo: efectivo,
      liquidacion: salida.liquidacion,
      grafo: construirGrafoProcedencia(salida.liquidacion),
      precargas,
      deduccionTrabajo: salida.deduccionTrabajo,
    } satisfies LiquidadoSinMarginal as LiquidadoSinMarginal
  }
)
