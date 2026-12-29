/**
 * El caso que pinta la hoja: la entrada del motor tal cual (la misma que
 * aceptan la CLI y el MCP) más lo que la hoja añade encima.
 *
 * - `precargas`: la cotización del trabajador y las retenciones del trabajo
 *   nacen calculadas por el propio repositorio mientras el ciudadano no las
 *   escriba. Al escribirlas pasan a ser su dato.
 * - `actividad`: una actividad económica creada en la hoja se guarda con sus
 *   cifras anuales y se convierte en hechos del Corte 2 al liquidar. Una
 *   actividad que llega en un caso cargado vive ya dentro de la entrada.
 *
 * Todo importe es un hecho declarado en céntimos; ninguna regla fiscal se
 * reescribe aquí.
 */
import Decimal from "decimal.js"

import type { Residencia } from "@/lib/catalogo/esquema"
import { PROFESIONAL_SUJETA_IVA } from "@/lib/dominio/irpf/autonomos/perfiles-actividad"
import { sinDiscapacidad } from "@/lib/dominio/irpf/caso-fiscal-anual"
import type { PagoACuentaDeclarado } from "@/lib/dominio/irpf/cuota-diferencial/pagos-a-cuenta"
import type { EntradaLiquidacionAnualUnificada } from "@/lib/dominio/irpf/liquidar-anual-unificada"
import type { HechosCorte1 } from "@/lib/dominio/irpf/liquidar-corte1"
import type {
  HechosCorte2,
  PagosACuentaCorte2,
  TrimestreCorte2,
} from "@/lib/dominio/irpf/liquidar-corte2"
import type { DescendienteMinimo } from "@/lib/dominio/irpf/minimos/minimo-personal-familiar"
import type { AnioFiscal } from "@/lib/dominio/normativa/anio-fiscal"

import { decimalDeCentimos } from "./dinero"

export type IdCaso =
  | "sueldo"
  | "familia"
  | "plan"
  | "arquitecto-tecnico"
  | "sindical"
  | "dos-empleos"
  | "json"

/** Actividad económica creada en la hoja: tres cifras anuales. */
export interface ActividadHoja {
  readonly ingresosCentimos: bigint
  readonly gastosCentimos: bigint
  readonly cuotasRetaCentimos: bigint
}

export interface Caso {
  readonly id: IdCaso
  readonly entrada: EntradaLiquidacionAnualUnificada
  readonly actividad: ActividadHoja | null
  readonly precargas: {
    readonly cotizacion: boolean
    readonly retenciones: boolean
  }
  /**
   * Los hijos con que se cargó el caso. Al cambiar su número la hoja conserva
   * los primeros y añade los suyos detrás: el caso de partida y un número
   * dicen siempre los mismos hijos, que es lo que viaja en la URL.
   */
  readonly hijosDePartida: ReadonlyArray<DescendienteMinimo>
}

/** Un caso recién cargado: sin actividad de la hoja y con sus hijos como punto de partida. */
export const casoCargado = (
  id: IdCaso,
  entrada: EntradaLiquidacionAnualUnificada,
  precargas: boolean
): Caso => ({
  id,
  entrada,
  actividad: null,
  precargas: { cotizacion: precargas, retenciones: precargas },
  hijosDePartida: entrada.declaracion.hechos.descendientes,
})

export const hechosDe = (
  entrada: EntradaLiquidacionAnualUnificada
): HechosCorte1 => entrada.declaracion.hechos

/** Aplica `cambio` a los hechos comunes del Corte 1 sin tocar los del Corte 2. */
export const conHechos = (
  caso: Caso,
  cambio: (hechos: HechosCorte1) => HechosCorte1
): Caso => {
  const { declaracion } = caso.entrada
  return {
    ...caso,
    entrada: {
      ...caso.entrada,
      declaracion:
        declaracion._tag === "General"
          ? { ...declaracion, hechos: cambio(declaracion.hechos) }
          : {
              ...declaracion,
              hechos: { ...declaracion.hechos, ...cambio(declaracion.hechos) },
            },
    },
  }
}

export const ejercicioDe = (caso: Caso): AnioFiscal =>
  hechosDe(caso.entrada).ejercicio
export const residenciaDe = (caso: Caso): Residencia =>
  hechosDe(caso.entrada).residencia

const esCiudadAutonoma = (r: Residencia) => r === "ceuta" || r === "melilla"

/**
 * Al elegir Ceuta o Melilla la hoja da por hecho que el empleo es allí, lo que
 * da derecho a su deducción; entre las dos ciudades se conserva la residencia
 * del caso. Al salir, el empleo deja de serlo y, si el caso declara otras
 * rentas obtenidas allí, las conserva como no residente.
 */
export const conResidencia = (caso: Caso, residencia: Residencia): Caso => {
  const { declaracion } = caso.entrada
  const actividadEnCiudad =
    declaracion._tag === "ConActividad" &&
    declaracion.hechos.actividad.obtenidaEnCeutaMelilla === true
  return conHechos(caso, (h) => {
    const enCiudad = esCiudadAutonoma(residencia)
    if (
      residencia === h.residencia ||
      (!enCiudad && !esCiudadAutonoma(h.residencia))
    )
      return { ...h, residencia }
    const rentasEnCiudad =
      actividadEnCiudad ||
      [...h.capitalInmobiliario, ...h.capitalMobiliario].some(
        (r) => r.obtenidoEnCeutaMelilla
      ) ||
      [...h.transmisiones, ...h.gananciasNoTransmision].some(
        (g) => g.obtenidaEnCeutaMelilla
      )
    return {
      ...h,
      residencia,
      ceutaMelilla: enCiudad
        ? h.ceutaMelilla !== null && h.ceutaMelilla._tag !== "NoResidente"
          ? h.ceutaMelilla
          : { _tag: "Residente" }
        : rentasEnCiudad
          ? { _tag: "NoResidente" }
          : null,
      trabajo:
        h.trabajo === null
          ? null
          : { ...h.trabajo, obtenidoEnCeutaMelilla: enCiudad },
    }
  })
}

/** El caso lleva el supuesto del menú: residente en la ciudad y con el empleo allí. */
export const conSupuestoDeCiudad = (caso: Caso): boolean => {
  const h = hechosDe(caso.entrada)
  return (
    h.trabajo?.obtenidoEnCeutaMelilla === true &&
    h.ceutaMelilla !== null &&
    h.ceutaMelilla._tag !== "NoResidente"
  )
}

// ─── Trabajo: salario, cotización y retenciones ─────────────────────────────

export const salarioDe = (caso: Caso): bigint | null => {
  const trabajo = hechosDe(caso.entrada).trabajo
  return trabajo === null ? null : BigInt(trabajo.rendimientoIntegroCentimos)
}

export const conSalario = (caso: Caso, centimos: bigint): Caso =>
  conHechos(caso, (h) =>
    h.trabajo === null
      ? h
      : {
          ...h,
          trabajo: {
            ...h.trabajo,
            rendimientoIntegroCentimos: Number(centimos),
          },
        }
  )

export const cotizacionDe = (caso: Caso): bigint | null => {
  const trabajo = hechosDe(caso.entrada).trabajo
  return trabajo === null
    ? null
    : BigInt(trabajo.gastos.cotizacionesSeguridadSocialCentimos)
}

/** La cotización escrita por el ciudadano deja de ser precarga. */
export const conCotizacion = (caso: Caso, centimos: bigint): Caso => ({
  ...conHechos(caso, (h) =>
    h.trabajo === null
      ? h
      : {
          ...h,
          trabajo: {
            ...h.trabajo,
            gastos: {
              ...h.trabajo.gastos,
              cotizacionesSeguridadSocialCentimos: Number(centimos),
            },
          },
        }
  ),
  precargas: { ...caso.precargas, cotizacion: false },
})

const esRetencionTrabajo = (pago: PagoACuentaDeclarado) =>
  pago.clase === "rendimientos_trabajo"

export const retencionesTrabajoDe = (caso: Caso): bigint => {
  const { declaracion } = caso.entrada
  if (declaracion._tag === "ConActividad") {
    return BigInt(declaracion.hechos.pagosACuenta.retencionesTrabajoCentimos)
  }
  return (declaracion.pagosACuenta ?? [])
    .filter(esRetencionTrabajo)
    .reduce((suma, pago) => suma + BigInt(pago.importe.mul(100).toFixed(0)), 0n)
}

/** Sustituye las retenciones del trabajo por un único importe certificado. */
const fijarRetencionesTrabajo = (
  entrada: EntradaLiquidacionAnualUnificada,
  centimos: bigint,
  origen: string
): EntradaLiquidacionAnualUnificada => {
  const { declaracion } = entrada
  if (declaracion._tag === "ConActividad") {
    return {
      ...entrada,
      declaracion: {
        ...declaracion,
        hechos: {
          ...declaracion.hechos,
          pagosACuenta: {
            ...declaracion.hechos.pagosACuenta,
            retencionesTrabajoCentimos: Number(centimos),
          },
        },
      },
    }
  }
  const otros = (declaracion.pagosACuenta ?? []).filter(
    (pago) => !esRetencionTrabajo(pago)
  )
  return {
    ...entrada,
    declaracion: {
      ...declaracion,
      pagosACuenta:
        centimos === 0n
          ? otros
          : [
              ...otros,
              {
                clase: "rendimientos_trabajo",
                importe: decimalDeCentimos(centimos),
                origen,
              },
            ],
    },
  }
}

export const conRetenciones = (caso: Caso, centimos: bigint): Caso => ({
  ...caso,
  entrada: fijarRetencionesTrabajo(
    caso.entrada,
    centimos,
    "declarado-en-la-hoja"
  ),
  precargas: { ...caso.precargas, retenciones: false },
})

export const conPrecargaRetenciones = (
  entrada: EntradaLiquidacionAnualUnificada,
  centimos: bigint
): EntradaLiquidacionAnualUnificada =>
  fijarRetencionesTrabajo(entrada, centimos, "simulacion-arts-82-a-86-rirpf")

// ─── Despliegues: hijos, alquiler, actividad, ahorro y plan de pensiones ────

export type Despliegue = "hijos" | "alquiler" | "actividad" | "ahorro" | "plan"

export const DESPLIEGUES: ReadonlyArray<Despliegue> = [
  "hijos",
  "alquiler",
  "actividad",
  "ahorro",
  "plan",
]

/** Hijo que convive todo el año, sin rentas, con el mínimo compartido con el otro progenitor. */
export const hijo = (
  edad: number,
  ejercicio: AnioFiscal,
  orden: number
): DescendienteMinimo => ({
  edad,
  discapacidad: sinDiscapacidad,
  rentasAnualesExcluidasExentasCentimos: 0,
  presentaDeclaracionConRentasSuperioresA1800: false,
  titulares: 2,
  convive: true,
  fallecidoEnElEjercicio: false,
  adopcionOAcogimiento: null,
  // Fechas distintas para que dos hijos de la misma edad tengan orden.
  fechaNacimiento: { anio: ejercicio - edad, mes: 1 + (orden % 12), dia: 15 },
})

export const ALQUILER_INICIAL = {
  ingresosCentimos: 1_080_000n,
  gastosCentimos: 235_000n,
}
export const ACTIVIDAD_INICIAL: ActividadHoja = {
  ingresosCentimos: 2_600_000n,
  gastosCentimos: 520_000n,
  cuotasRetaCentimos: 344_400n,
}
export const AHORRO_INICIAL = {
  interesesCentimos: 42_000n,
  dividendosCentimos: 78_000n,
}
export const PLAN_INICIAL = 150_000n

/** Qué despliegues tiene el caso ahora mismo. */
export const tieneDespliegue = (
  caso: Caso,
  despliegue: Despliegue
): boolean => {
  const h = hechosDe(caso.entrada)
  switch (despliegue) {
    case "hijos":
      return h.descendientes.length > 0
    case "alquiler":
      return h.capitalInmobiliario.length > 0
    case "actividad":
      return (
        caso.actividad !== null ||
        caso.entrada.declaracion._tag === "ConActividad"
      )
    case "ahorro":
      return h.capitalMobiliario.length > 0
    case "plan":
      return h.aportacionesPrevisionSocialCentimos > 0
  }
}

/** Un caso cargado con su propia actividad no la cambia la hoja. */
export const despliegueEditable = (
  caso: Caso,
  despliegue: Despliegue
): boolean =>
  despliegue !== "actividad" || caso.entrada.declaracion._tag === "General"

/**
 * El caso con `numero` hijos: los primeros son los de partida, y detrás van
 * los que añade la hoja (el primero de 6 años y los demás de 3).
 */
export const conNumeroDeHijos = (caso: Caso, numero: number): Caso =>
  conHechos(caso, (h) => ({
    ...h,
    descendientes: Array.from(
      { length: numero },
      (_, orden) =>
        caso.hijosDePartida[orden] ??
        hijo(orden === 0 ? 6 : 3, h.ejercicio, orden)
    ),
  }))

export const alternarDespliegue = (
  caso: Caso,
  despliegue: Despliegue
): Caso => {
  const presente = tieneDespliegue(caso, despliegue)
  switch (despliegue) {
    case "hijos":
      return conNumeroDeHijos(caso, presente ? 0 : 1)
    case "alquiler":
      return conHechos(caso, (h) => ({
        ...h,
        capitalInmobiliario: presente
          ? []
          : [
              {
                _tag: "IngresosYGastos",
                ingresosIntegrosCentimos: Number(
                  ALQUILER_INICIAL.ingresosCentimos
                ),
                gastosDeduciblesCentimos: Number(
                  ALQUILER_INICIAL.gastosCentimos
                ),
                irregularConReduccionCentimos: 0,
                obtenidoEnCeutaMelilla: false,
              },
            ],
      }))
    case "actividad":
      return { ...caso, actividad: presente ? null : ACTIVIDAD_INICIAL }
    case "ahorro":
      return conHechos(caso, (h) => ({
        ...h,
        capitalMobiliario: presente
          ? []
          : [
              {
                rendimientoIntegroCentimos: Number(
                  AHORRO_INICIAL.interesesCentimos
                ),
                gastosDeduciblesCentimos: 0,
                origen: { _tag: "CesionCapitales", entidadVinculada: false },
                obtenidoEnCeutaMelilla: false,
              },
              {
                rendimientoIntegroCentimos: Number(
                  AHORRO_INICIAL.dividendosCentimos
                ),
                gastosDeduciblesCentimos: 0,
                origen: { _tag: "FondosPropios" },
                obtenidoEnCeutaMelilla: false,
              },
            ],
      }))
    case "plan":
      return conHechos(caso, (h) => ({
        ...h,
        aportacionesPrevisionSocialCentimos: presente
          ? 0
          : Number(PLAN_INICIAL),
      }))
  }
}

// ─── Actividad creada en la hoja → hechos del Corte 2 ───────────────────────

/**
 * Cuatro trimestres iguales del modelo 130, acumulados desde el 1 de enero:
 * la hoja solo conoce las cifras del año, así que reparte ingresos, gastos y
 * cuotas a partes iguales. Ningún pagador retiene (actividad sin retención).
 */
const trimestre = (
  actividad: ActividadHoja,
  numero: 1 | 2 | 3 | 4
): TrimestreCorte2 => {
  const fraccion = new Decimal(numero).div(4)
  return {
    rendimiento: {
      ingresos: decimalDeCentimos(actividad.ingresosCentimos).mul(fraccion),
      gastos: [
        {
          concepto: "gastos de la actividad",
          base: decimalDeCentimos(actividad.gastosCentimos).mul(fraccion),
          cuotaIva: new Decimal(0),
        },
      ],
      cuotasSeguridadSocial: decimalDeCentimos(
        actividad.cuotasRetaCentimos
      ).mul(fraccion),
      primasSeguroEnfermedad: [],
      suministrosVivienda: null,
      manutencion: [],
      amortizaciones: [],
    },
    rendimientoIrregularAcumulado: new Decimal(0),
    retencionesAcumuladas: new Decimal(0),
    ingresosConRetencionAcumulados: new Decimal(0),
  }
}

/** Retenciones de la declaración General repartidas en los campos del Corte 2. */
const pagosCorte2 = (
  pagos: ReadonlyArray<PagoACuentaDeclarado>
): PagosACuentaCorte2 | string => {
  const suma = (clase: PagoACuentaDeclarado["clase"]) =>
    pagos
      .filter((pago) => pago.clase === clase)
      .reduce(
        (total, pago) => total + Number(pago.importe.mul(100).toFixed(0)),
        0
      )
  const conocidas: ReadonlyArray<PagoACuentaDeclarado["clase"]> = [
    "rendimientos_trabajo",
    "capital_mobiliario",
    "arrendamientos_inmuebles_urbanos",
    "ganancias_patrimoniales_y_premios",
  ]
  const otra = pagos.find((pago) => !conocidas.includes(pago.clase))
  if (otra !== undefined) return otra.clase
  return {
    retencionesTrabajoCentimos: suma("rendimientos_trabajo"),
    desgloseOtrasRetenciones: {
      capitalMobiliarioCentimos: suma("capital_mobiliario"),
      arrendamientosInmueblesUrbanosCentimos: suma(
        "arrendamientos_inmuebles_urbanos"
      ),
      gananciasPatrimonialesYPremiosCentimos: suma(
        "ganancias_patrimoniales_y_premios"
      ),
    },
  }
}

export type EntradaDelCaso =
  | {
      readonly _tag: "Lista"
      readonly entrada: EntradaLiquidacionAnualUnificada
    }
  /** Retenciones de una clase que el Corte 2 no recibe junto a una actividad creada en la hoja. */
  | { readonly _tag: "PagoSinCasillaConActividad"; readonly clase: string }

/** La entrada que recibe el motor: la del caso con su actividad de la hoja, si la hay. */
export const entradaConActividad = (caso: Caso): EntradaDelCaso => {
  const { declaracion } = caso.entrada
  if (caso.actividad === null || declaracion._tag === "ConActividad") {
    return { _tag: "Lista", entrada: caso.entrada }
  }
  const pagos = pagosCorte2(declaracion.pagosACuenta ?? [])
  if (typeof pagos === "string")
    return { _tag: "PagoSinCasillaConActividad", clase: pagos }
  const actividad = caso.actividad
  const anual = trimestre(actividad, 4).rendimiento
  const { cuotasSeguridadSocial, ...datos } = anual
  const rendimientoPrevio = decimalDeCentimos(
    actividad.ingresosCentimos -
      actividad.gastosCentimos -
      actividad.cuotasRetaCentimos
  )
  const hechos: HechosCorte2 = {
    ...declaracion.hechos,
    actividad: {
      perfil: PROFESIONAL_SUJETA_IVA,
      metodo: "directa-simplificada",
      enAtribucionRentas: false,
      // La hoja supone el empleo, no la actividad, en Ceuta o Melilla.
      obtenidaEnCeutaMelilla: false,
      datos: { ...datos, optaReduccionArt32_2: false },
      reta: { cuotasPagadas: cuotasSeguridadSocial, basesProvisionales: null },
      reducciones: {
        rendimientoIrregular: new Decimal(0),
        irregularObtenidoDeFormaHabitual: false,
        hechosDependiente: {
          clienteUnicoOTrade: false,
          obligacionesFormales: true,
        },
        inicioActividad: null,
      },
      modelo130: {
        trimestres: [
          trimestre(actividad, 1),
          trimestre(actividad, 2),
          trimestre(actividad, 3),
          trimestre(actividad, 4),
        ],
        referenciaDispensa: {
          _tag: "EjercicioAnterior",
          ingresos: decimalDeCentimos(actividad.ingresosCentimos),
          ingresosConRetencion: new Decimal(0),
        },
        rendimientoEjercicioAnterior: {
          _tag: "Conocido",
          importe: rendimientoPrevio,
        },
      },
    },
    pagosACuenta: pagos,
  }
  return {
    _tag: "Lista",
    entrada: { ...caso.entrada, declaracion: { _tag: "ConActividad", hechos } },
  }
}

export const conActividad = (
  caso: Caso,
  cambio: Partial<ActividadHoja>
): Caso =>
  caso.actividad === null
    ? caso
    : { ...caso, actividad: { ...caso.actividad, ...cambio } }

// ─── Hechos que la hoja deja escribir ────────────────────────────────────────

export type Campo =
  | "salario"
  | "cotizacion"
  | "retenciones"
  | "actividad.ingresos"
  | "actividad.gastos"
  | "actividad.reta"
  | "alquiler.ingresos"
  | "alquiler.gastos"
  | "ahorro.intereses"
  | "ahorro.dividendos"
  | "plan"
  | "hijos"

const alquilerDe = (caso: Caso) => {
  const inmuebles = hechosDe(caso.entrada).capitalInmobiliario
  const unico = inmuebles[0]
  return inmuebles.length === 1 && unico?._tag === "IngresosYGastos"
    ? unico
    : null
}

const mobiliarioDe = (
  caso: Caso,
  origen: "CesionCapitales" | "FondosPropios"
) => {
  const rendimientos = hechosDe(caso.entrada).capitalMobiliario.filter(
    (r) => r.origen._tag === origen
  )
  return rendimientos.length === 1 ? rendimientos[0]! : null
}

/**
 * El hecho sigue saliendo de una precarga: su valor es el de la liquidación,
 * no el que hay escrito en el caso, y se pierde al escribirlo.
 */
export const esPrecarga = (caso: Caso, campo: Campo): boolean =>
  (campo === "cotizacion" && caso.precargas.cotizacion) ||
  (campo === "retenciones" && caso.precargas.retenciones)

/** Valor del hecho en el caso; null si el caso no lo tiene en una forma que la hoja sepa escribir. */
export const leerCampo = (caso: Caso, campo: Campo): bigint | null => {
  const h = hechosDe(caso.entrada)
  switch (campo) {
    case "salario":
      return salarioDe(caso)
    case "cotizacion":
      return cotizacionDe(caso)
    case "retenciones":
      return h.trabajo === null &&
        caso.entrada.declaracion._tag === "ConActividad"
        ? null
        : retencionesTrabajoDe(caso)
    case "actividad.ingresos":
      return caso.actividad?.ingresosCentimos ?? null
    case "actividad.gastos":
      return caso.actividad?.gastosCentimos ?? null
    case "actividad.reta":
      return caso.actividad?.cuotasRetaCentimos ?? null
    case "alquiler.ingresos": {
      const alquiler = alquilerDe(caso)
      return alquiler === null
        ? null
        : BigInt(alquiler.ingresosIntegrosCentimos)
    }
    case "alquiler.gastos": {
      const alquiler = alquilerDe(caso)
      return alquiler === null
        ? null
        : BigInt(alquiler.gastosDeduciblesCentimos)
    }
    case "ahorro.intereses": {
      const r = mobiliarioDe(caso, "CesionCapitales")
      return r === null ? null : BigInt(r.rendimientoIntegroCentimos)
    }
    case "ahorro.dividendos": {
      const r = mobiliarioDe(caso, "FondosPropios")
      return r === null ? null : BigInt(r.rendimientoIntegroCentimos)
    }
    case "plan":
      return BigInt(h.aportacionesPrevisionSocialCentimos)
    case "hijos":
      return BigInt(h.descendientes.length)
  }
}

export const escribirCampo = (
  caso: Caso,
  campo: Campo,
  valor: bigint
): Caso => {
  switch (campo) {
    case "salario":
      return conSalario(caso, valor)
    case "cotizacion":
      return conCotizacion(caso, valor)
    case "retenciones":
      return conRetenciones(caso, valor)
    case "actividad.ingresos":
      return conActividad(caso, { ingresosCentimos: valor })
    case "actividad.gastos":
      return conActividad(caso, { gastosCentimos: valor })
    case "actividad.reta":
      return conActividad(caso, { cuotasRetaCentimos: valor })
    case "alquiler.ingresos":
    case "alquiler.gastos":
      return conHechos(caso, (h) => ({
        ...h,
        capitalInmobiliario: h.capitalInmobiliario.map((inmueble) =>
          inmueble._tag !== "IngresosYGastos"
            ? inmueble
            : campo === "alquiler.ingresos"
              ? { ...inmueble, ingresosIntegrosCentimos: Number(valor) }
              : { ...inmueble, gastosDeduciblesCentimos: Number(valor) }
        ),
      }))
    case "ahorro.intereses":
    case "ahorro.dividendos": {
      const origen =
        campo === "ahorro.intereses" ? "CesionCapitales" : "FondosPropios"
      return conHechos(caso, (h) => ({
        ...h,
        capitalMobiliario: h.capitalMobiliario.map((r) =>
          r.origen._tag === origen
            ? { ...r, rendimientoIntegroCentimos: Number(valor) }
            : r
        ),
      }))
    }
    case "plan":
      return conHechos(caso, (h) => ({
        ...h,
        aportacionesPrevisionSocialCentimos: Number(valor),
      }))
    case "hijos":
      return conNumeroDeHijos(caso, Number(valor))
  }
}

/** Otro ejercicio con los mismos hechos: los hijos conservan su edad. */
export const conEjercicio = (caso: Caso, ejercicio: AnioFiscal): Caso => {
  const salto = ejercicio - ejercicioDe(caso)
  const conLaMismaEdad = (d: DescendienteMinimo): DescendienteMinimo =>
    d.fechaNacimiento === null
      ? d
      : {
          ...d,
          fechaNacimiento: {
            ...d.fechaNacimiento,
            anio: d.fechaNacimiento.anio + salto,
          },
        }
  return {
    ...conHechos(caso, (h) => ({
      ...h,
      ejercicio,
      descendientes: h.descendientes.map(conLaMismaEdad),
    })),
    hijosDePartida: caso.hijosDePartida.map(conLaMismaEdad),
  }
}
