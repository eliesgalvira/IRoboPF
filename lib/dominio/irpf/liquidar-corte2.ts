import Decimal from "decimal.js"
import { Effect } from "effect"

import { centimosAEuros, IMPORTE_CERO } from "../dinero/importe-monetario"
import type { AnioFiscal } from "../normativa/anio-fiscal"
import type { EjercicioIngresosReales } from "./autonomos/datos-reta"
import type { EstadoVerificacion } from "./autonomos/evidencia"
import {
  calcularModelo130,
  type Modelo130,
  type ReferenciaDispensa,
  type RendimientoEjercicioAnterior,
  type TrimestreAcumulado,
} from "./autonomos/modelo-130"
import {
  calcularModelo131,
  calcularRendimientoModulos,
  type DatosAgricolaAnexoI,
  type DatosAutotaxis721_2,
  type DatosCafesBares673_2,
  type DatosModelo131,
  type Modelo131,
} from "./autonomos/modulos"
import type { PerfilActividad } from "./autonomos/perfiles-actividad"
import {
  calcularReducciones,
  type DatosReducciones,
  type Discapacidad,
  type HechosDependiente,
  type InicioActividad,
  type Reducciones,
  requisitosReduccionDependiente,
} from "./autonomos/reducciones"
import { buscarFundamento } from "./autonomos/registro"
import {
  calcularRendimientoNeto,
  type DatosRendimiento,
  type Modalidad,
  type Territorio,
} from "./autonomos/rendimiento-neto"
import {
  calcularRegularizacion,
  type MesProvisional,
  type RegularizacionReta,
} from "./autonomos/reta"
import {
  estadoDePasos,
  type Paso as PasoAutonomos,
  type Resultado,
} from "./autonomos/traza"
import type { DiscapacidadFiscal } from "./caso-fiscal-anual"
import {
  cerrarCuotaDiferencial,
  entradaCierreDesdeCuotaLiquida,
  type CierreCuotaDiferencial,
  type OpcionesCierreCuotaDiferencial,
} from "./cuota-diferencial/cierre-cuota-diferencial"
import type {
  ClasePagoACuenta,
  PagoACuentaDeclarado,
} from "./cuota-diferencial/pagos-a-cuenta"
import {
  type EtapaCorte2,
  LiquidacionCorte2NoDeterminada,
  ReglaPendienteCorte2,
} from "./errores-corte2"
import type { EtapaCorte1 } from "./errores-corte1"
import {
  type ComponenteRenta,
  componentesRentas,
  rentasDistintasDelTrabajo,
} from "./integracion/bases-corte1"
import {
  type HechosCorte1,
  type LiquidacionCorte1,
  liquidarCorte1ConRentas,
  type PasoCorte1,
} from "./liquidar-corte1"
import {
  type CentimosCuantizados,
  cuantizar,
  type Desempate,
  euros,
} from "./trabajo/traza-normativa"

export {
  LiquidacionCorte2NoDeterminada,
  ReglaPendienteCorte2,
} from "./errores-corte2"
export type { EtapaCorte2 } from "./errores-corte2"

/** Método de determinación del rendimiento neto de la actividad (arts. 16 y 28 a 31). */
export type MetodoEstimacion =
  | "directa-simplificada"
  | "directa-normal"
  | "objetiva"

/**
 * Datos anuales de la actividad en estimación directa (normal o simplificada).
 * El régimen del IVA sale del perfil y las cuotas de la Seguridad Social del
 * titular, de `reta`, para que no se cuenten dos veces.
 */
export type DatosActividadCorte2 = Omit<
  DatosRendimiento,
  | "ejercicio"
  | "periodo"
  | "territorio"
  | "modalidad"
  | "regimenIva"
  | "cuotasSeguridadSocial"
>

/**
 * Cotización del titular al RETA. El gasto deducible es la cuota devengada
 * y pagada en el ejercicio (art. 28.1, regla general de gastos).
 */
export interface CotizacionRetaCorte2 {
  readonly cuotasPagadas: Decimal
  /**
   * 2023 a 2026: base provisional de cada mes de alta. Con ellas se comprueba
   * que las cuotas pagadas son las que dan las bases y se calcula la
   * regularización por ingresos reales (art. 308.1.c LGSS). La diferencia se
   * conoce y se liquida después del ejercicio, así que no es gasto de este:
   * la liquidación la devuelve a título informativo. null si no se aportan.
   */
  readonly basesProvisionales: ReadonlyArray<MesProvisional> | null
}

/**
 * Participación del contribuyente en una entidad en régimen de atribución
 * de rentas (arts. 86 a 90 LIRPF). Los importes de la actividad en `datos` o
 * `datosObjetiva` corresponden al 100 % de la entidad; el rendimiento neto
 * se atribuye según `porcentajeParticipacion` (0 < p <= 100) y las cuotas
 * del RETA del socio se deducen a nivel personal en estimación directa.
 */
export interface AtribucionRentasCorte2 {
  readonly porcentajeParticipacion: Decimal
}

/**
 * Hechos de las reducciones del art. 32 que no son importes. La ausencia de
 * rendimientos del trabajo y de atribución de rentas del art. 32.2.2.º e) y
 * g) se deducen de los propios hechos de la declaración.
 */
export interface HechosReduccionesActividad {
  readonly rendimientoIrregular: Decimal
  readonly irregularObtenidoDeFormaHabitual: boolean
  readonly hechosDependiente: Omit<
    HechosDependiente,
    "sinRendimientosTrabajo" | "sinAtribucionRentas"
  >
  /**
   * Desde 2015, el art. 32.2.2.º e) LIRPF permite la reducción del art. 32.2.1.º
   * si los rendimientos del trabajo percibidos son exclusivamente prestaciones
   * por desempleo o del art. 17.2.a) por importe <= 4.000 € anuales.
   * Si se omite con `trabajo !== null` y se opta por el art. 32.2.1.º, falla
   * en cerrado (`ReduccionDependienteConTrabajo`).
   */
  readonly prestacionesTrabajoCompatiblesArt32_2?: boolean
  readonly inicioActividad: InicioActividad | null
}

/**
 * Trimestre del modelo 130, acumulado desde el 1 de enero. Territorio,
 * modalidad, IVA, opción del art. 32.2.1.º y habitualidad de los
 * rendimientos irregulares son los de la actividad anual.
 */
export interface TrimestreCorte2 {
  readonly rendimiento: Omit<
    DatosRendimiento,
    | "ejercicio"
    | "periodo"
    | "territorio"
    | "modalidad"
    | "regimenIva"
    | "optaReduccionArt32_2"
  >
  /**
   * Parte del rendimiento neto acumulado del art. 32.1, que la casilla 03
   * computa previa aplicación de su reducción.
   */
  readonly rendimientoIrregularAcumulado: Decimal
  readonly retencionesAcumuladas: Decimal
  readonly ingresosConRetencionAcumulados: Decimal
}

/**
 * Los cuatro pagos fraccionados del ejercicio (arts. 109 y 110 RIRPF). El
 * cuarto trimestre acumula el año entero (art. 110.1.a): su rendimiento y su
 * parte irregular tienen que ser los de la actividad anual. Sus retenciones
 * e ingresos con retención son los del año: son las retenciones de la
 * actividad que resta la cuota diferencial y los ingresos con retención del
 * art. 32.2.2.º f).
 */
export interface Modelo130Corte2 {
  readonly trimestres: readonly [
    TrimestreCorte2,
    TrimestreCorte2,
    TrimestreCorte2,
    TrimestreCorte2,
  ]
  readonly referenciaDispensa: ReferenciaDispensa
  readonly rendimientoEjercicioAnterior: RendimientoEjercicioAnterior
}

/** Una única actividad económica del contribuyente en estimación directa. */
export interface ActividadDirectaCorte2 {
  readonly perfil: PerfilActividad
  readonly metodo: "directa-simplificada" | "directa-normal"
  /** Se ejerce a través de una entidad en atribución de rentas (art. 88). */
  readonly enAtribucionRentas: boolean
  /** Porcentaje de atribución del socio (arts. 86-90 LIRPF). Obligatorio para liquidar si `enAtribucionRentas` es `true`. */
  readonly atribucionRentas?: AtribucionRentasCorte2
  /** Indica si la actividad se ejerce efectivamente en Ceuta o Melilla (art. 68.4.3.º c LIRPF y arts. 95.1 / 110.2 RIRPF). */
  readonly obtenidaEnCeutaMelilla?: boolean
  readonly datos: DatosActividadCorte2
  readonly reta: CotizacionRetaCorte2
  readonly reducciones: HechosReduccionesActividad
  readonly modelo130: Modelo130Corte2
}

/** Datos anuales de estimación objetiva (módulos) sin ejercicio ni territorio. */
export type DatosObjetivaCorte2 =
  | Omit<DatosAutotaxis721_2, "ejercicio" | "territorio">
  | Omit<DatosCafesBares673_2, "ejercicio" | "territorio">
  | Omit<DatosAgricolaAnexoI, "ejercicio" | "territorio">

/** Pagos fraccionados trimestrales del modelo 131 (arts. 109 y 110 RIRPF). */
export type Modelo131Corte2 =
  | Omit<
      Extract<DatosModelo131, { readonly clase: "empresarial-modulos" }>,
      "ejercicio" | "territorio"
    >
  | Omit<
      Extract<DatosModelo131, { readonly clase: "agricola-modulos" }>,
      "ejercicio" | "territorio"
    >

/** Una única actividad económica del contribuyente en estimación objetiva (módulos). */
export interface ActividadObjetivaCorte2 {
  readonly perfil: PerfilActividad
  readonly metodo: "objetiva"
  /** Se ejerce a través de una entidad en atribución de rentas (art. 88). */
  readonly enAtribucionRentas: boolean
  /** Porcentaje de atribución del socio (arts. 86-90 LIRPF). Obligatorio para liquidar si `enAtribucionRentas` es `true`. */
  readonly atribucionRentas?: AtribucionRentasCorte2
  /** Indica si la actividad se ejerce efectivamente en Ceuta o Melilla (art. 68.4.3.º c LIRPF y art. 110.2 RIRPF). */
  readonly obtenidaEnCeutaMelilla?: boolean
  readonly datosObjetiva: DatosObjetivaCorte2
  readonly reta: CotizacionRetaCorte2
  readonly reducciones: {
    readonly rendimientoIrregular: Decimal
    readonly irregularObtenidoDeFormaHabitual: boolean
  }
  readonly modelo131: Modelo131Corte2
}

/** Una única actividad económica del contribuyente, ejercida directamente. */
export type ActividadCorte2 = ActividadDirectaCorte2 | ActividadObjetivaCorte2

/** Desglose explícito por origen de las retenciones del capital y ganancias, en céntimos. */
export interface DesgloseOtrasRetencionesCorte2 {
  /** Casilla 0597: retenciones por rendimientos del capital mobiliario. */
  readonly capitalMobiliarioCentimos?: number
  /** Casilla 0598: retenciones por arrendamientos de inmuebles urbanos. */
  readonly arrendamientosInmueblesUrbanosCentimos?: number
  /** Casilla 0603: retenciones por ganancias patrimoniales y premios. */
  readonly gananciasPatrimonialesYPremiosCentimos?: number
}

/** Pagos a cuenta que no son de la actividad, en céntimos. */
export interface PagosACuentaCorte2 {
  readonly retencionesTrabajoCentimos: number
  /**
   * Retenciones e ingresos a cuenta del capital y de las ganancias.
   * Si coexisten varios orígenes de renta (capital mobiliario, arrendamientos
   * o ganancias), debe aportarse `desgloseOtrasRetenciones` para consignar
   * cada importe en su casilla (0597, 0598, 0603).
   */
  readonly otrasRetencionesCentimos?: number
  readonly desgloseOtrasRetenciones?: DesgloseOtrasRetencionesCorte2
}

/** Declaración individual del Corte 1 con una actividad económica en EDS. */
export interface HechosCorte2 extends HechosCorte1 {
  readonly actividad: ActividadCorte2
  readonly pagosACuenta: PagosACuentaCorte2
  /** Deducciones posteriores a la cuota líquida y cierre diferencial (F9). */
  readonly cierreDiferencial?: OpcionesCierreCuotaDiferencial
}

/** Paso de la traza unificada: el del Corte 1 o uno propio del Corte 2. */
export interface PasoCorte2 extends Omit<PasoCorte1, "etapa"> {
  readonly etapa: EtapaCorte1 | EtapaCorte2
}

/** Importes de la actividad consignados al céntimo, en el orden del Modelo 100. */
export interface ActividadLiquidada {
  readonly ingresosCentimos: number
  /** Incluye las cuotas del RETA. */
  readonly gastosDeduciblesCentimos: number
  readonly cuotasRetaCentimos: number
  readonly rendimientoNetoPrevioCentimos: number
  readonly dificilJustificacionCentimos: number
  readonly rendimientoNetoCentimos: number
  readonly reduccionesCentimos: {
    readonly irregulares: number
    readonly dependiente: number
    readonly rentasBajas: number
    readonly inicioActividad: number
  }
  readonly rendimientoNetoReducidoCentimos: number
  /** Regularización del RETA del ejercicio, informativa; null sin bases. */
  readonly regularizacionReta: RegularizacionReta | null
  /** Traza del módulo de autónomos con los fundamentos de cada paso. */
  readonly pasos: ReadonlyArray<PasoAutonomos>
}

export interface PagosACuentaLiquidados {
  readonly retencionesTrabajoCentimos: number
  readonly retencionesActividadCentimos: number
  readonly otrasRetencionesCentimos: number
  readonly pagosFraccionadosCentimos: number
  readonly totalCentimos: number
}

export interface LiquidacionCorte2 {
  readonly hechos: HechosCorte2
  readonly catalogo: LiquidacionCorte1["catalogo"]
  readonly actividad: ActividadLiquidada
  /** Liquidación del Corte 1 con la actividad integrada en la base general. */
  readonly corte1: LiquidacionCorte1
  /** Modelo 130 en estimación directa; null en estimación objetiva. */
  readonly modelo130: Modelo130 | null
  /** Modelo 131 en estimación objetiva; null en estimación directa. */
  readonly modelo131: Modelo131 | null
  readonly pagosACuenta: PagosACuentaLiquidados
  readonly cuotaLiquidaTotalCentimos: number
  /**
   * Cuota diferencial del art. 79 calculada por el módulo de cierre (F9):
   * cuota resultante menos retenciones, ingresos a cuenta y pagos fraccionados
   * del modelo 130 conciliados una sola vez.
   */
  readonly cuotaDiferencialCentimos: number
  /** Resultado final de la declaración tras deducciones de los arts. 81 y 81 bis. */
  readonly resultadoDeclaracionCentimos: number
  /** Cierre completo casilla a casilla del Modelo 100 (F9). */
  readonly cierre: CierreCuotaDiferencial
  /**
   * `pendiente_verificacion` si algún paso de la actividad se apoya en una
   * regla sin literal del BOE localizado; `provisional` si usa un parámetro
   * de un ejercicio aún no devengado en la fecha de corte.
   */
  readonly procedencia: {
    readonly estado: EstadoVerificacion
    readonly provisional: boolean
  }
  readonly pasos: ReadonlyArray<PasoCorte2>
  /** Pasos cuyo céntimo decide el desempate de medio céntimo. */
  readonly empates: ReadonlyArray<PasoCorte2>
  /**
   * La misma liquidación con los medios céntimos de la actividad desempatados
   * hacia abajo; null si la actividad no tiene empates.
   */
  readonly desempateActividadALaBaja: LiquidacionCorte2 | null
}

type Calculado<A> = Extract<Resultado<A>, { readonly _tag: "Calculado" }>

/** Resultado del módulo de autónomos como fallo tipado del Corte 2. */
const exigirCalculado = <A>(
  etapa: EtapaCorte2,
  resultado: Resultado<A>
): Effect.Effect<
  Calculado<A>,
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

/** Importe que se consigna tal cual: no admite fracciones de céntimo. */
const centimosExactos = (
  etapa: EtapaCorte2,
  concepto: string,
  importe: Decimal
): Effect.Effect<number, LiquidacionCorte2NoDeterminada> => {
  const centimos = importe.mul(100)
  return centimos.isInteger()
    ? Effect.succeed(centimos.toNumber())
    : Effect.fail(
        new LiquidacionCorte2NoDeterminada({
          etapa,
          motivo: "ImporteConFraccionDeCentimo",
          detalle: `${concepto}: ${importe.toFixed()} € no es un importe en céntimos.`,
        })
      )
}

const esCentimoExacto = (importe: Decimal) => importe.mul(100).isInteger()

const esIngresosReales = (
  ejercicio: AnioFiscal
): ejercicio is EjercicioIngresosReales => ejercicio >= 2023

/** Incremento del art. 32.2.2.º b) según la discapacidad del contribuyente. */
const discapacidadActividad = (
  discapacidad: DiscapacidadFiscal
): Discapacidad => {
  switch (discapacidad._tag) {
    case "SinDiscapacidad":
      return "ninguna"
    case "Discapacidad33a64":
      return discapacidad.necesitaAyudaOMovilidadReducida
        ? "cualificada"
        : "general"
    case "Discapacidad65OMas":
      return "cualificada"
  }
}

const citas = (paso: PasoAutonomos | undefined): ReadonlyArray<string> =>
  paso === undefined
    ? []
    : [
        ...new Set(
          paso.fundamentos.map((id) => buscarFundamento(id)?.cita ?? id)
        ),
      ]

const pasoDe = (pasos: ReadonlyArray<PasoAutonomos>, id: string) =>
  pasos.find((p) => p.id === id)

const pasoConsignado = (
  etapa: EtapaCorte2,
  id: string,
  importe: CentimosCuantizados | number,
  operacion: string,
  fuentes: ReadonlyArray<string>
): PasoCorte2 => ({
  etapa,
  id,
  gravamen: null,
  casilla: null,
  centimos: typeof importe === "number" ? importe : importe.centimos,
  exacto: typeof importe === "number" ? null : importe.exacto.toFixed(),
  empateMedioCentimo:
    typeof importe === "number" ? false : importe.empateMedioCentimo,
  operacion,
  fuentes,
})

/**
 * La actividad se liquida en estimación directa (normal o simplificada) u
 * objetiva (módulos), ejercida directamente y sin la deducción del art. 68.4;
 * la reducción del art. 32.2.1.º exige no tener rendimientos del trabajo
 * (letra e), salvo prestaciones de desempleo de hasta 4.000 €, que el Corte 1
 * no separa).
 */
const territorioActividad = (actividad: ActividadCorte2): Territorio =>
  actividad.obtenidaEnCeutaMelilla === true ? "ceuta-melilla" : "general"

const validarAlcance = (
  hechos: HechosCorte2
): Effect.Effect<
  void,
  ReglaPendienteCorte2 | LiquidacionCorte2NoDeterminada
> => {
  const { actividad } = hechos
  const pendiente = (regla: ReglaPendienteCorte2["regla"], detalle: string) =>
    Effect.fail(new ReglaPendienteCorte2({ etapa: "hechos", regla, detalle }))
  if (actividad.enAtribucionRentas) {
    if (actividad.atribucionRentas === undefined) {
      return pendiente(
        "AtribucionRentas",
        "Los rendimientos de una actividad ejercida a través de una entidad en atribución de rentas (arts. 86 a 90) requieren informar `atribucionRentas.porcentajeParticipacion`."
      )
    }
    const pct = actividad.atribucionRentas.porcentajeParticipacion
    if (pct.lte(0) || pct.gt(100)) {
      return Effect.fail(
        contradiccion(
          "hechos",
          `El porcentaje de participación en atribución de rentas (${pct.toFixed()} %) debe estar en el intervalo (0, 100].`
        )
      )
    }
  }
  if (
    hechos.ceutaMelilla !== null &&
    actividad.obtenidaEnCeutaMelilla === undefined
  ) {
    return pendiente(
      "ActividadCeutaMelilla",
      "Con derecho a la deducción del art. 68.4, debe indicarse explícitamente `obtenidaEnCeutaMelilla` en la actividad (art. 68.4.3.º c LIRPF y arts. 95.1 / 110.2 RIRPF)."
    )
  }
  if (
    actividad.metodo !== "objetiva" &&
    hechos.trabajo !== null &&
    (actividad.datos.optaReduccionArt32_2 ||
      actividad.reducciones.hechosDependiente.clienteUnicoOTrade) &&
    actividad.reducciones.prestacionesTrabajoCompatiblesArt32_2 === undefined
  ) {
    return pendiente(
      "ReduccionDependienteConTrabajo",
      "La reducción del art. 32.2.1.º exige no percibir rendimientos del trabajo, salvo prestaciones por desempleo o del art. 17.2.a) de hasta 4.000 € (art. 32.2.2.º e): informe `prestacionesTrabajoCompatiblesArt32_2`."
    )
  }
  return Effect.void
}

const contradiccion = (etapa: EtapaCorte2, detalle: string) =>
  new LiquidacionCorte2NoDeterminada({
    etapa,
    motivo: "HechosContradictorios",
    detalle,
  })

export interface OtrasRetencionesResueltas {
  readonly totalCentimos: number
  readonly declarados: ReadonlyArray<PagoACuentaDeclarado>
}

export const resolverOtrasRetenciones = (
  hechos: Pick<
    HechosCorte2,
    | "pagosACuenta"
    | "capitalMobiliario"
    | "capitalInmobiliario"
    | "transmisiones"
    | "gananciasNoTransmision"
  >
): Effect.Effect<OtrasRetencionesResueltas, LiquidacionCorte2NoDeterminada> => {
  const { pagosACuenta } = hechos
  const desglose = pagosACuenta.desgloseOtrasRetenciones
  const tieneMobiliario = hechos.capitalMobiliario.length > 0
  const tieneInmobiliario = hechos.capitalInmobiliario.length > 0
  const tieneGanancias =
    hechos.transmisiones.length > 0 ||
    hechos.gananciasNoTransmision.length > 0

  if (desglose !== undefined) {
    const mobiliario = desglose.capitalMobiliarioCentimos ?? 0
    const arrendamientos =
      desglose.arrendamientosInmueblesUrbanosCentimos ?? 0
    const ganancias = desglose.gananciasPatrimonialesYPremiosCentimos ?? 0
    const totalCentimos = mobiliario + arrendamientos + ganancias

    const motivos = [
      ...(mobiliario < 0 || arrendamientos < 0 || ganancias < 0
        ? ["hay retenciones negativas en el desglose"]
        : []),
      ...(pagosACuenta.otrasRetencionesCentimos !== undefined &&
      pagosACuenta.otrasRetencionesCentimos !== totalCentimos
        ? [
            `el desglose de otras retenciones (${euros(totalCentimos)} €) no coincide con otrasRetencionesCentimos (${euros(pagosACuenta.otrasRetencionesCentimos)} €)`,
          ]
        : []),
      ...(mobiliario > 0 && !tieneMobiliario
        ? [
            `hay ${euros(mobiliario)} € de retenciones del capital mobiliario sin rendimientos del capital mobiliario`,
          ]
        : []),
      ...(arrendamientos > 0 && !tieneInmobiliario
        ? [
            `hay ${euros(arrendamientos)} € de retenciones de arrendamientos de inmuebles urbanos sin rendimientos del capital inmobiliario`,
          ]
        : []),
      ...(ganancias > 0 && !tieneGanancias
        ? [
            `hay ${euros(ganancias)} € de retenciones de ganancias patrimoniales sin ganancias declaradas`,
          ]
        : []),
    ]
    if (motivos.length > 0) {
      return Effect.fail(
        contradiccion(
          "pagos-a-cuenta",
          `Los pagos a cuenta se contradicen con la declaración: ${motivos.join("; ")}.`
        )
      )
    }

    const declarados: Array<PagoACuentaDeclarado> = [
      ...(mobiliario > 0
        ? [
            {
              clase: "capital_mobiliario" as const,
              importe: centimosAEuros(mobiliario),
              origen: "certificado-retenciones-capital-mobiliario",
            },
          ]
        : []),
      ...(arrendamientos > 0
        ? [
            {
              clase: "arrendamientos_inmuebles_urbanos" as const,
              importe: centimosAEuros(arrendamientos),
              origen: "certificado-retenciones-arrendamientos",
            },
          ]
        : []),
      ...(ganancias > 0
        ? [
            {
              clase: "ganancias_patrimoniales_y_premios" as const,
              importe: centimosAEuros(ganancias),
              origen: "certificado-retenciones-ganancias",
            },
          ]
        : []),
    ]
    return Effect.succeed({ totalCentimos, declarados })
  }

  const totalCentimos = pagosACuenta.otrasRetencionesCentimos ?? 0
  if (totalCentimos < 0) {
    return Effect.fail(
      contradiccion(
        "pagos-a-cuenta",
        "Los pagos a cuenta se contradicen con la declaración: hay retenciones negativas."
      )
    )
  }
  if (totalCentimos === 0) {
    return Effect.succeed({ totalCentimos: 0, declarados: [] })
  }

  const origenes: Array<ClasePagoACuenta> = [
    ...(tieneMobiliario ? ["capital_mobiliario" as const] : []),
    ...(tieneInmobiliario
      ? ["arrendamientos_inmuebles_urbanos" as const]
      : []),
    ...(tieneGanancias ? ["ganancias_patrimoniales_y_premios" as const] : []),
  ]
  if (origenes.length === 0) {
    return Effect.fail(
      contradiccion(
        "pagos-a-cuenta",
        `Los pagos a cuenta se contradicen con la declaración: hay ${euros(totalCentimos)} € de retenciones del capital o de las ganancias sin esas rentas.`
      )
    )
  }
  if (origenes.length > 1) {
    return Effect.fail(
      new LiquidacionCorte2NoDeterminada({
        etapa: "pagos-a-cuenta",
        motivo: "DatosIncompletos",
        detalle: `Hay ${euros(totalCentimos)} € de otras retenciones con varios orígenes de renta concurrentes (${origenes.join(", ")}) sin desglose explícito por origen (casillas 0597/0598/0603).`,
      })
    )
  }

  return Effect.succeed({
    totalCentimos,
    declarados: [
      {
        clase: origenes[0],
        importe: centimosAEuros(totalCentimos),
        origen: "certificado-otras-retenciones",
      },
    ],
  })
}

/**
 * Pagos a cuenta: cada retención tiene que corresponder a una renta
 * declarada (art. 79.e). En cada trimestre del modelo 130 las retenciones
 * acumuladas de la actividad no pueden superar a sus ingresos con retención,
 * ni estos a los ingresos acumulados del trimestre ni a los del año.
 */
const validarPagosACuenta = Effect.fnUntraced(function* (
  hechos: HechosCorte2
) {
  const { actividad, pagosACuenta } = hechos
  const motivosComunes = [
    ...(pagosACuenta.retencionesTrabajoCentimos < 0
      ? ["hay retenciones negativas"]
      : []),
    ...(pagosACuenta.retencionesTrabajoCentimos !== 0 && hechos.trabajo === null
      ? [
          `hay ${euros(pagosACuenta.retencionesTrabajoCentimos)} € de retenciones del trabajo sin rendimientos del trabajo`,
        ]
      : []),
  ]
  const motivos =
    actividad.metodo === "objetiva"
      ? [
          ...motivosComunes,
          ...actividad.modelo131.trimestres.flatMap((tr, indice) => [
            ...(tr.retencionesTrimestre.lt(0)
              ? [
                  `en el T${indice + 1} del modelo 131 hay retenciones negativas (${tr.retencionesTrimestre.toFixed()} €)`,
                ]
              : []),
            ...(actividad.modelo131.clase === "agricola-modulos" &&
            tr.retencionesTrimestre.gt(
              actividad.modelo131.trimestres[indice]!.ingresosTrimestre
            )
              ? [
                  `en el T${indice + 1} del modelo 131 las retenciones (${tr.retencionesTrimestre.toFixed()} €) superan los ingresos agrícolas del trimestre`,
                ]
              : []),
          ]),
        ]
      : (() => {
          const [, , , cuarto] = actividad.modelo130.trimestres
          return [
            ...motivosComunes,
            ...actividad.modelo130.trimestres.flatMap((acumulado, indice) => [
              ...(acumulado.retencionesAcumuladas.lt(0) ||
              acumulado.retencionesAcumuladas.gt(
                acumulado.ingresosConRetencionAcumulados
              )
                ? [
                    `en el T${indice + 1} las retenciones de la actividad (${acumulado.retencionesAcumuladas.toFixed()} €) no caben en sus ingresos con retención (${acumulado.ingresosConRetencionAcumulados.toFixed()} €)`,
                  ]
                : []),
              ...(acumulado.ingresosConRetencionAcumulados.gt(
                acumulado.rendimiento.ingresos
              )
                ? [
                    `en el T${indice + 1} los ingresos con retención (${acumulado.ingresosConRetencionAcumulados.toFixed()} €) superan a los ingresos del trimestre (${acumulado.rendimiento.ingresos.toFixed()} €)`,
                  ]
                : []),
            ]),
            ...(cuarto.ingresosConRetencionAcumulados.gt(actividad.datos.ingresos)
              ? [
                  `los ingresos con retención del año (${cuarto.ingresosConRetencionAcumulados.toFixed()} €) superan a los ingresos de la actividad (${actividad.datos.ingresos.toFixed()} €)`,
                ]
              : []),
            ...(cuarto.rendimientoIrregularAcumulado.eq(
              actividad.reducciones.rendimientoIrregular
            )
              ? []
              : [
                  `el rendimiento irregular acumulado del cuarto trimestre (${cuarto.rendimientoIrregularAcumulado.toFixed()} €) no es el del año (${actividad.reducciones.rendimientoIrregular.toFixed()} €)`,
                ]),
          ]
        })()
  if (motivos.length > 0) {
    return yield* contradiccion(
      "pagos-a-cuenta",
      `Los pagos a cuenta se contradicen con la declaración: ${motivos.join("; ")}.`
    )
  }
  return yield* resolverOtrasRetenciones(hechos)
})

/**
 * Inicio de actividad del art. 32.3: el historial que declara tiene que casar
 * con los datos del ejercicio anterior del modelo 130. Una actividad que
 * empieza en el ejercicio sin otra el año anterior no tiene rendimiento
 * anterior para la minoración del art. 110.3.c) ni ingresos anteriores para
 * la dispensa del art. 109.2, que se mide en el propio trimestre. Si la
 * actividad ya existía y el modelo 130 parte de un rendimiento positivo del
 * año anterior, el primer ejercicio positivo no puede ser posterior a ese año.
 */
const validarInicioActividad = (
  hechos: HechosCorte2
): Effect.Effect<void, LiquidacionCorte2NoDeterminada> => {
  const { ejercicio, actividad } = hechos
  if (actividad.metodo === "objetiva") return Effect.void
  const inicio = actividad.reducciones.inicioActividad
  if (inicio === null) return Effect.void
  const { referenciaDispensa, rendimientoEjercicioAnterior: anterior } =
    actividad.modelo130
  const empiezaEsteAnio = inicio.ejercicioInicio === ejercicio
  const motivos = [
    ...(inicio.ejercicioInicio > ejercicio
      ? [
          `la actividad empieza en ${inicio.ejercicioInicio}, después del ejercicio ${ejercicio}`,
        ]
      : []),
    ...(inicio.primerEjercicioPositivo < inicio.ejercicioInicio
      ? [
          `el primer rendimiento positivo (${inicio.primerEjercicioPositivo}) es anterior al inicio (${inicio.ejercicioInicio})`,
        ]
      : []),
    ...(inicio.ejercicioInicio < ejercicio &&
    anterior._tag === "Conocido" &&
    anterior.importe.gt(0) &&
    inicio.primerEjercicioPositivo >= ejercicio
      ? [
          `el modelo 130 declara un rendimiento positivo de ${anterior.importe.toFixed()} € en ${ejercicio - 1} y el primer rendimiento positivo declarado es el de ${inicio.primerEjercicioPositivo}`,
        ]
      : []),
    ...(inicio.ingresosDeAnteriorEmpleador.lt(0) ||
    inicio.ingresosDeAnteriorEmpleador.gt(actividad.datos.ingresos)
      ? [
          `los ingresos del anterior empleador (${inicio.ingresosDeAnteriorEmpleador.toFixed()} €) no caben en los de la actividad (${actividad.datos.ingresos.toFixed()} €)`,
        ]
      : []),
    ...(inicio.ejercicioInicio < ejercicio && anterior._tag === "SinActividad"
      ? [
          `la actividad empezó en ${inicio.ejercicioInicio} y el modelo 130 dice que no hubo actividad el año anterior`,
        ]
      : []),
    ...(empiezaEsteAnio &&
    inicio.actividadAnioAnterior === "ninguna" &&
    anterior._tag === "Conocido" &&
    !anterior.importe.isZero()
      ? [
          `sin actividad el año anterior, el modelo 130 parte de un rendimiento anterior de ${anterior.importe.toFixed()} €`,
        ]
      : []),
    ...(empiezaEsteAnio &&
    inicio.actividadAnioAnterior === "ninguna" &&
    actividad.perfil.naturaleza === "profesional" &&
    referenciaDispensa._tag === "EjercicioAnterior"
      ? [
          `sin actividad el año anterior, la dispensa del modelo 130 se mide con ${referenciaDispensa.ingresos.toFixed()} € de ingresos de ese año`,
        ]
      : []),
    ...(empiezaEsteAnio &&
    inicio.actividadAnioAnterior ===
      "solo-cesadas-sin-rendimientos-positivos" &&
    anterior._tag === "Conocido" &&
    anterior.importe.gt(0)
      ? [
          `las actividades del año anterior nunca dieron rendimientos positivos y el modelo 130 parte de ${anterior.importe.toFixed()} €`,
        ]
      : []),
  ]
  return motivos.length === 0
    ? Effect.void
    : Effect.fail(
        contradiccion(
          "reducciones-actividad",
          `El inicio de actividad del art. 32.3 no casa con los hechos: ${motivos.join("; ")}.`
        )
      )
}

interface ReduccionesConsignadas {
  readonly irregulares: CentimosCuantizados
  readonly dependiente: CentimosCuantizados
  readonly rentasBajas: CentimosCuantizados
  readonly inicioActividad: CentimosCuantizados
  readonly reducido: number
}

/**
 * Cada reducción del art. 32 se consigna al céntimo y las siguientes parten
 * del rendimiento que deja. Si una reducción con fracción de céntimo precede
 * a otra que se calcula sobre ese rendimiento, el Modelo 100 no fija si la
 * segunda parte del importe exacto o del consignado: no se liquida.
 */
const consignarReducciones = (
  reducciones: Reducciones,
  netoCentimos: number,
  desempate: Desempate
): Effect.Effect<ReduccionesConsignadas, LiquidacionCorte2NoDeterminada> => {
  const { irregulares, dependiente, rentasBajas, inicioActividad } = reducciones
  const apartado2 = dependiente.plus(rentasBajas)
  const encadenado =
    (!esCentimoExacto(irregulares) && apartado2.plus(inicioActividad).gt(0)) ||
    (!esCentimoExacto(apartado2) && inicioActividad.gt(0))
  if (encadenado) {
    return Effect.fail(
      new LiquidacionCorte2NoDeterminada({
        etapa: "reducciones-actividad",
        motivo: "RedondeoEncadenado",
        detalle: `Reducciones del art. 32 exactas: 32.1 ${irregulares.toFixed()} €, 32.2 ${apartado2.toFixed()} €, 32.3 ${inicioActividad.toFixed()} €. Una con fracción de céntimo precede a otra que se calcula sobre el rendimiento que deja, y el Modelo 100 no fija si esta parte del importe exacto o del consignado.`,
      })
    )
  }
  const consignadas = {
    irregulares: cuantizar(irregulares, desempate),
    dependiente: cuantizar(dependiente, desempate),
    rentasBajas: cuantizar(rentasBajas, desempate),
    inicioActividad: cuantizar(inicioActividad, desempate),
  }
  return Effect.succeed({
    ...consignadas,
    reducido:
      netoCentimos -
      consignadas.irregulares.centimos -
      consignadas.dependiente.centimos -
      consignadas.rentasBajas.centimos -
      consignadas.inicioActividad.centimos,
  })
}

const mismasReducciones = (
  a: ReduccionesConsignadas,
  b: ReduccionesConsignadas
) =>
  a.irregulares.centimos === b.irregulares.centimos &&
  a.dependiente.centimos === b.dependiente.centimos &&
  a.rentasBajas.centimos === b.rentasBajas.centimos &&
  a.inicioActividad.centimos === b.inicioActividad.centimos

const sumar = (importes: ReadonlyArray<number>) =>
  importes.reduce((total, importe) => total + importe, 0)

const modalidadDirecta = (metodo: MetodoEstimacion): Modalidad =>
  metodo === "directa-normal" ? "normal" : "simplificada"

const acumulado = (
  trimestre: TrimestreCorte2,
  actividad: ActividadDirectaCorte2
): TrimestreAcumulado => ({
  ...trimestre,
  rendimiento: {
    ...trimestre.rendimiento,
    territorio: territorioActividad(actividad),
    modalidad: modalidadDirecta(actividad.metodo),
    regimenIva: actividad.perfil.regimenIva,
    optaReduccionArt32_2: actividad.datos.optaReduccionArt32_2,
  },
})

/**
 * Regularización del RETA del ejercicio con su rendimiento neto antes de las
 * reducciones del art. 32. Las cuotas pagadas tienen que ser las que dan las
 * bases provisionales: si no, los hechos se contradicen.
 */
const regularizarReta = Effect.fnUntraced(function* (
  ejercicio: AnioFiscal,
  cuotasPagadas: Decimal,
  meses: ReadonlyArray<MesProvisional>,
  netoCentimos: number
) {
  if (!esIngresosReales(ejercicio)) {
    return yield* new ReglaPendienteCorte2({
      etapa: "reta",
      regla: "RegularizacionRetaFueraDeEjercicio",
      detalle: `La cotización por ingresos reales y su regularización rigen desde 2023 (RDL 13/2022), no en ${ejercicio}.`,
    })
  }
  const calculada = yield* exigirCalculado(
    "reta",
    calcularRegularizacion({
      ejercicio,
      rendimientoNeto: centimosAEuros(netoCentimos),
      cuotasSeguridadSocial: cuotasPagadas,
      meses,
    })
  )
  if (!calculada.valor.cuotaProvisional.eq(cuotasPagadas)) {
    return yield* new LiquidacionCorte2NoDeterminada({
      etapa: "reta",
      motivo: "HechosContradictorios",
      detalle: `Las cuotas pagadas (${cuotasPagadas.toFixed()} €) no son las que dan las bases provisionales por el tipo del ejercicio (${calculada.valor.cuotaProvisional.toFixed()} €).`,
    })
  }
  return calculada
})

/** Rendimiento de la actividad consignado al céntimo, en céntimos. */
interface RendimientoConsignado {
  readonly ingresos: number
  readonly gastos: number
  readonly previo: number
  readonly dificil: number
  readonly neto: number
}

const reducir = Effect.fnUntraced(function* (
  hechos: HechosCorte2,
  rendimiento: RendimientoConsignado,
  otrasRentasCentimos: number,
  desempate: Desempate
) {
  const { ejercicio, actividad } = hechos
  const esObjetiva = actividad.metodo === "objetiva"
  const ingresosSujetosARetencion = esObjetiva
    ? IMPORTE_CERO
    : actividad.modelo130.trimestres[3].ingresosConRetencionAcumulados
  const trabajoCompatibleArt32_2 =
    !esObjetiva &&
    hechos.trabajo !== null &&
    actividad.reducciones.prestacionesTrabajoCompatiblesArt32_2 === true &&
    ejercicio >= 2015 &&
    hechos.trabajo.rendimientoIntegroCentimos <= 400_000
  const datos: DatosReducciones = {
    ejercicio,
    rendimiento: {
      ingresos: centimosAEuros(rendimiento.ingresos),
      gastosDeducibles: centimosAEuros(rendimiento.gastos),
      rendimientoNetoPrevio: centimosAEuros(rendimiento.previo),
      dificilJustificacion: centimosAEuros(rendimiento.dificil),
      rendimientoNeto: centimosAEuros(rendimiento.neto),
    },
    rendimientoIrregular: actividad.reducciones.rendimientoIrregular,
    irregularObtenidoDeFormaHabitual:
      actividad.reducciones.irregularObtenidoDeFormaHabitual,
    ingresosSujetosARetencion,
    otrasRentasNoExentas: centimosAEuros(otrasRentasCentimos),
    discapacidad: discapacidadActividad(hechos.contribuyente.discapacidad),
    hechosDependiente: esObjetiva
      ? {
          clienteUnicoOTrade: false,
          obligacionesFormales: false,
          sinRendimientosTrabajo: hechos.trabajo === null,
          sinAtribucionRentas: !actividad.enAtribucionRentas,
        }
      : {
          ...actividad.reducciones.hechosDependiente,
          sinRendimientosTrabajo:
            hechos.trabajo === null || trabajoCompatibleArt32_2,
          sinAtribucionRentas: !actividad.enAtribucionRentas,
        },
    // Sin trabajo no hay reducción del art. 20; con trabajo, la del art.
    // 32.2.3.º solo se liquida si es cero (`reduccionesActividad`).
    reduccionArt20: IMPORTE_CERO,
    inicioActividad: esObjetiva ? null : actividad.reducciones.inicioActividad,
  }
  // La opción del art. 32.2.1.º suprime la difícil justificación a cambio de
  // la reducción: sin los requisitos del art. 32.2.2.º no cabe, y liquidar
  // sin una ni otra no es ninguna de las dos lecturas posibles.
  if (!esObjetiva && actividad.datos.optaReduccionArt32_2) {
    const requisitos = requisitosReduccionDependiente(datos)
    if (!requisitos.cumple) {
      return yield* contradiccion(
        "reducciones-actividad",
        `Se opta por la reducción del art. 32.2.1.º, que excluye la difícil justificación, sin cumplir los requisitos del art. 32.2.2.º (${requisitos.detalle}).`
      )
    }
  }
  const calculadas = yield* exigirCalculado(
    "reducciones-actividad",
    calcularReducciones(datos)
  )
  const consignadas = yield* consignarReducciones(
    calculadas.valor,
    rendimiento.neto,
    desempate
  )
  return { calculadas, consignadas }
})

/**
 * Reducciones del art. 32 de la actividad. Sin trabajo, las «rentas,
 * excluidas las exentas, distintas de las de actividades económicas» se leen
 * como en el art. 20 del Corte 1, y si la reducción cambia entre lecturas la
 * ley no fija el importe. Con trabajo, la del art. 32.2.3.º comparte con la
 * del art. 20 un límite de 3.700 € y cada una depende de la renta que deja la
 * otra: solo se liquida si es cero con la lectura más favorable, que cuenta
 * las rentas negativas y el trabajo por lo menos que puede quedar tras el
 * art. 20.
 */
const reduccionesActividad = Effect.fnUntraced(function* (
  hechos: HechosCorte2,
  otras: ReadonlyArray<ComponenteRenta>,
  rendimiento: RendimientoConsignado,
  desempate: Desempate
) {
  const trabajo = hechos.trabajo
  if (trabajo === null) {
    const lecturas = rentasDistintasDelTrabajo(otras)
    const porLectura = yield* Effect.forEach(lecturas, (otrasRentas) =>
      reducir(hechos, rendimiento, otrasRentas, desempate)
    )
    const primera = porLectura[0]!
    if (
      porLectura.some(
        (l) => !mismasReducciones(l.consignadas, primera.consignadas)
      )
    ) {
      return yield* new LiquidacionCorte2NoDeterminada({
        etapa: "reducciones-actividad",
        motivo: "RentasDistintasDeLaActividad",
        detalle: `Las reducciones del art. 32.2 dependen de si las ganancias patrimoniales o las rentas negativas cuentan como otras rentas (${lecturas.map(euros).join(" / ")} €), y la ley no lo fija.`,
      })
    }
    return primera
  }
  const previoTrabajo =
    trabajo.rendimientoIntegroCentimos - sumar(Object.values(trabajo.gastos))
  // Si el trabajo son prestaciones compatibles con el art. 32.2.1.º (<= 4.000 €,
  // art. 32.2.2.º e), deben computarse dentro de «otras rentas distintas de las
  // de actividades económicas» (límite 6.500 €).
  if (
    hechos.actividad.metodo !== "objetiva" &&
    hechos.actividad.reducciones.prestacionesTrabajoCompatiblesArt32_2 ===
      true &&
    hechos.ejercicio >= 2015 &&
    trabajo.rendimientoIntegroCentimos <= 400_000
  ) {
    const gastosGeneralesTrabajo = Math.min(200_000, Math.max(0, previoTrabajo))
    const netoTrabajoSinArt20 = previoTrabajo - gastosGeneralesTrabajo
    const lecturasBase = rentasDistintasDelTrabajo(otras)
    const lecturasConTrabajo = [
      ...new Set(
        lecturasBase.flatMap((base) => [
          base + previoTrabajo,
          base + netoTrabajoSinArt20,
        ])
      ),
    ]
    const porLectura = yield* Effect.forEach(lecturasConTrabajo, (otrasRentas) =>
      reducir(hechos, rendimiento, otrasRentas, desempate)
    )
    const primera = porLectura[0]!
    if (
      porLectura.some(
        (l) => !mismasReducciones(l.consignadas, primera.consignadas)
      )
    ) {
      return yield* new LiquidacionCorte2NoDeterminada({
        etapa: "reducciones-actividad",
        motivo: "RentasDistintasDeLaActividad",
        detalle: `Las reducciones del art. 32.2 con prestaciones compatibles dependen de la lectura de otras rentas (${lecturasConTrabajo.map(euros).join(" / ")} €).`,
      })
    }
    if (primera.consignadas.rentasBajas.centimos > 0) {
      return yield* new ReglaPendienteCorte2({
        etapa: "reducciones-actividad",
        regla: "ReduccionRentasBajasConTrabajo",
        detalle: `Con rendimientos del trabajo, la reducción del art. 32.2.3.º puede llegar a ${euros(primera.consignadas.rentasBajas.centimos)} € y comparte con la del art. 20 el límite de 3.700 €, mientras cada una depende de la renta que deja la otra: el Corte 2 no resuelve ese cálculo conjunto.`,
      })
    }
    return primera
  }
  const minimas =
    sumar(otras.map((c) => Math.min(0, c.centimos))) +
    Math.min(0, previoTrabajo)
  const unica = yield* reducir(hechos, rendimiento, minimas, desempate)
  if (unica.consignadas.rentasBajas.centimos > 0) {
    return yield* new ReglaPendienteCorte2({
      etapa: "reducciones-actividad",
      regla: "ReduccionRentasBajasConTrabajo",
      detalle: `Con rendimientos del trabajo, la reducción del art. 32.2.3.º puede llegar a ${euros(unica.consignadas.rentasBajas.centimos)} € y comparte con la del art. 20 el límite de 3.700 €, mientras cada una depende de la renta que deja la otra: el Corte 2 no resuelve ese cálculo conjunto.`,
    })
  }
  return unica
})

/** Liquidación con un desempate dado de los medios céntimos de la actividad. */
const liquidarConDesempate = Effect.fn("LiquidacionCorte2.desempate")(
  function* (
    hechos: HechosCorte2,
    desempate: Desempate,
    otrasRetenciones: OtrasRetencionesResueltas
  ) {
    const { actividad, pagosACuenta, ...hechosCorte1 } = hechos
    const { ejercicio } = hechos

    const cuotasRetaCentimos = yield* centimosExactos(
      "reta",
      "Cuotas del RETA pagadas en el ejercicio",
      actividad.reta.cuotasPagadas
    )

    let ingresos: CentimosCuantizados
    let gastos: CentimosCuantizados
    let previo: number
    let dificil: CentimosCuantizados
    let neto: number
    let pasosRendimiento: ReadonlyArray<PasoAutonomos>
    let pasosActividadCorte2: ReadonlyArray<PasoCorte2>

    const territorio = territorioActividad(actividad)
    const factorAtribucion =
      actividad.enAtribucionRentas && actividad.atribucionRentas !== undefined
        ? actividad.atribucionRentas.porcentajeParticipacion.div(100)
        : null

    if (actividad.metodo === "objetiva") {
      const modulos = yield* exigirCalculado(
        "actividad",
        calcularRendimientoModulos({
          ...actividad.datosObjetiva,
          ejercicio,
          territorio,
        })
      )
      const m = modulos.valor
      const escalar = (importe: Decimal) =>
        factorAtribucion === null ? importe : importe.mul(factorAtribucion)
      const previoQ = cuantizar(escalar(m.rendimientoNetoPrevio), desempate)
      const minoradoQ = cuantizar(escalar(m.rendimientoNetoMinorado), desempate)
      const modulosQ = cuantizar(escalar(m.rendimientoNetoModulos), desempate)
      const reduccionDa1Q = cuantizar(escalar(m.reduccionGeneral), desempate)
      const netoQ = cuantizar(escalar(m.rendimientoNetoActividad), desempate)
      ingresos =
        actividad.datosObjetiva.anexo === "anexo-i"
          ? cuantizar(
              escalar(actividad.datosObjetiva.ingresosComputables),
              desempate
            )
          : previoQ
      gastos = cuantizar(IMPORTE_CERO, desempate)
      previo = previoQ.centimos
      dificil = cuantizar(IMPORTE_CERO, desempate)
      neto = netoQ.centimos
      pasosRendimiento = modulos.pasos
      const deMod = (id: string) => citas(pasoDe(pasosRendimiento, id))
      pasosActividadCorte2 = [
        pasoConsignado(
          "actividad",
          "actividad.rendimiento-neto-previo",
          previoQ,
          pasoDe(pasosRendimiento, "rendimiento-neto-previo")?.formula ?? "",
          deMod("rendimiento-neto-previo")
        ),
        pasoConsignado(
          "actividad",
          "actividad.rendimiento-neto-minorado",
          minoradoQ,
          pasoDe(pasosRendimiento, "rendimiento-neto-minorado")?.formula ?? "",
          deMod("rendimiento-neto-minorado")
        ),
        pasoConsignado(
          "actividad",
          "actividad.rendimiento-neto-modulos",
          modulosQ,
          pasoDe(pasosRendimiento, "rendimiento-neto-modulos")?.formula ?? "",
          deMod("rendimiento-neto-modulos")
        ),
        pasoConsignado(
          "actividad",
          "actividad.reduccion-general-modulos",
          reduccionDa1Q,
          pasoDe(pasosRendimiento, "reduccion-general-da1")?.formula ?? "",
          deMod("reduccion-general-da1")
        ),
        pasoConsignado(
          "actividad",
          "actividad.rendimiento-neto",
          netoQ,
          pasoDe(pasosRendimiento, "rendimiento-neto-actividad")?.formula ?? "",
          deMod("rendimiento-neto-actividad")
        ),
      ]
    } else {
      const [, , , cuartoTrimestre] = actividad.modelo130.trimestres
      const modalidad = modalidadDirecta(actividad.metodo)
      const rendimiento = yield* exigirCalculado(
        "actividad",
        calcularRendimientoNeto({
          ...actividad.datos,
          ejercicio,
          periodo: { _tag: "Anual" },
          territorio,
          modalidad,
          regimenIva: actividad.perfil.regimenIva,
          // En atribución de rentas (arts. 86-90 LIRPF), la entidad calcula su
          // rendimiento neto (incluyendo el tope de difícil justificación a nivel
          // de entidad) sin las cuotas RETA personales del socio; estas se restan
          // tras aplicar el porcentaje de participación del socio.
          cuotasSeguridadSocial:
            factorAtribucion === null
              ? actividad.reta.cuotasPagadas
              : IMPORTE_CERO,
        })
      )
      const rEntidad = rendimiento.valor
      const r =
        factorAtribucion === null
          ? rEntidad
          : {
              ingresos: rEntidad.ingresos.mul(factorAtribucion),
              gastosDeducibles: rEntidad.gastosDeducibles
                .mul(factorAtribucion)
                .plus(actividad.reta.cuotasPagadas),
              rendimientoNetoPrevio: rEntidad.rendimientoNetoPrevio
                .mul(factorAtribucion)
                .minus(actividad.reta.cuotasPagadas),
              dificilJustificacion:
                rEntidad.dificilJustificacion.mul(factorAtribucion),
              rendimientoNeto: rEntidad.rendimientoNeto
                .mul(factorAtribucion)
                .minus(actividad.reta.cuotasPagadas),
            }

      // El cuarto trimestre del modelo 130 acumula el año entero (art. 110.1.a
      // RIRPF): si su rendimiento no es el anual, los pagos fraccionados que
      // resta la cuota diferencial no son los de esta actividad.
      const cuarto = yield* exigirCalculado(
        "pagos-a-cuenta",
        calcularRendimientoNeto({
          ...acumulado(cuartoTrimestre, actividad).rendimiento,
          ejercicio,
          periodo: { _tag: "PagoFraccionado", trimestre: 4 },
        })
      )
      const discrepancias =
        factorAtribucion === null
          ? (
              [
                ["ingresos", r.ingresos, cuarto.valor.ingresos],
                [
                  "gastos deducibles",
                  r.gastosDeducibles,
                  cuarto.valor.gastosDeducibles,
                ],
                [
                  "rendimiento neto",
                  r.rendimientoNeto,
                  cuarto.valor.rendimientoNeto,
                ],
              ] as const
            ).filter(([, anual, acumuladoT4]) => !anual.eq(acumuladoT4))
          : (
              [
                [
                  "rendimiento neto atribuido",
                  r.rendimientoNeto,
                  cuarto.valor.rendimientoNeto,
                ],
              ] as const
            ).filter(([, anual, acumuladoT4]) => !anual.eq(acumuladoT4))
      if (discrepancias.length > 0) {
        return yield* contradiccion(
          "pagos-a-cuenta",
          `El cuarto trimestre del modelo 130 no acumula la actividad del año: ${discrepancias
            .map(
              ([concepto, anual, acumuladoT4]) =>
                `${concepto} ${acumuladoT4.toFixed()} € frente a ${anual.toFixed()} €`
            )
            .join("; ")}.`
        )
      }

      // El primer ejercicio con rendimiento neto positivo del art. 32.3 tiene
      // que casar con el rendimiento de este.
      const inicio = actividad.reducciones.inicioActividad
      if (inicio !== null && inicio.ejercicioInicio <= ejercicio) {
        const positivo = r.rendimientoNeto.gt(0)
        if (
          (positivo && inicio.primerEjercicioPositivo > ejercicio) ||
          (!positivo && inicio.primerEjercicioPositivo === ejercicio)
        ) {
          return yield* contradiccion(
            "reducciones-actividad",
            `El primer ejercicio con rendimiento neto positivo declarado (${inicio.primerEjercicioPositivo}) no casa con el rendimiento neto de ${ejercicio} (${r.rendimientoNeto.toFixed()} €).`
          )
        }
      }

      ingresos = cuantizar(r.ingresos, desempate)
      gastos = cuantizar(r.gastosDeducibles, desempate)
      previo = ingresos.centimos - gastos.centimos
      if (
        !r.dificilJustificacion.isZero() &&
        !r.rendimientoNetoPrevio.mul(100).eq(previo)
      ) {
        return yield* new LiquidacionCorte2NoDeterminada({
          etapa: "actividad",
          motivo: "RedondeoEncadenado",
          detalle: `El rendimiento neto previo exacto (${r.rendimientoNetoPrevio.toFixed()} €) no es el consignado (${euros(previo)} €) y la difícil justificación es un porcentaje suyo: el Modelo 100 no fija si se calcula antes o después de consignar ingresos y gastos al céntimo.`,
        })
      }
      dificil = cuantizar(r.dificilJustificacion, desempate)
      neto = previo - dificil.centimos
      pasosRendimiento = rendimiento.pasos
      const deDir = (id: string) => citas(pasoDe(pasosRendimiento, id))
      pasosActividadCorte2 = [
        pasoConsignado(
          "actividad",
          "actividad.ingresos",
          ingresos,
          "ingresos íntegros del ejercicio sin IVA repercutido",
          deDir("ingresos")
        ),
        pasoConsignado(
          "actividad",
          "actividad.cuotas-reta",
          cuotasRetaCentimos,
          "cuotas del RETA del titular devengadas y pagadas en el ejercicio",
          deDir("cuotas-seguridad-social")
        ),
        pasoConsignado(
          "actividad",
          "actividad.gastos-deducibles",
          gastos,
          pasoDe(pasosRendimiento, "gastos-deducibles")?.formula ?? "",
          deDir("gastos-deducibles")
        ),
        pasoConsignado(
          "actividad",
          "actividad.rendimiento-neto-previo",
          previo,
          `${euros(ingresos.centimos)} − ${euros(gastos.centimos)}`,
          deDir("rendimiento-neto-previo")
        ),
        pasoConsignado(
          "actividad",
          "actividad.dificil-justificacion",
          dificil,
          pasoDe(pasosRendimiento, "dificil-justificacion")?.formula ?? "",
          deDir("dificil-justificacion")
        ),
        pasoConsignado(
          "actividad",
          "actividad.rendimiento-neto",
          neto,
          `${euros(previo)} − ${euros(dificil.centimos)}`,
          deDir("rendimiento-neto")
        ),
      ]
    }

    // Regularización del RETA por ingresos reales, informativa.
    const regularizacion =
      actividad.reta.basesProvisionales === null
        ? null
        : yield* regularizarReta(
            ejercicio,
            actividad.reta.cuotasPagadas,
            actividad.reta.basesProvisionales,
            neto
          )

    // Reducciones del art. 32 sobre el rendimiento consignado.
    const otras = yield* componentesRentas(ejercicio, hechosCorte1)
    const { calculadas, consignadas } = yield* reduccionesActividad(
      hechos,
      otras,
      {
        ingresos: ingresos.centimos,
        gastos: gastos.centimos,
        previo,
        dificil: dificil.centimos,
        neto,
      },
      desempate
    )

    const componente: ComponenteRenta = {
      concepto: "actividadEconomica",
      base: "general",
      clase: "rendimiento",
      centimos: consignadas.reducido,
      rendimientoNetoSinReduccionCentimos: neto,
      obtenidaEnCeutaMelilla: actividad.obtenidaEnCeutaMelilla === true,
      parrafoCeutaMelilla:
        actividad.obtenidaEnCeutaMelilla === true ? "c" : null,
      pasos: [],
    }
    const corte1 = yield* liquidarCorte1ConRentas(hechosCorte1, [componente])

    // Si el trabajo convive con reducciones de la actividad, la reducción del
    // art. 20 no puede depender de si la actividad cuenta antes o después de
    // ellas.
    if (hechos.trabajo !== null && consignadas.reducido !== neto) {
      const sinReducir = yield* liquidarCorte1ConRentas(hechosCorte1, [
        { ...componente, centimos: neto },
      ])
      const reduccion = (l: LiquidacionCorte1) =>
        l.trabajo?.reduccion.aplicada.centimos ?? 0
      if (reduccion(sinReducir) !== reduccion(corte1)) {
        return yield* new LiquidacionCorte2NoDeterminada({
          etapa: "reducciones-actividad",
          motivo: "RentasDistintasDelTrabajo",
          detalle: `La reducción del art. 20 es ${euros(reduccion(corte1))} € si la actividad cuenta por su rendimiento reducido (${euros(consignadas.reducido)} €) y ${euros(reduccion(sinReducir))} € si cuenta por el neto (${euros(neto)} €), y la ley no lo fija.`,
        })
      }
    }

    // Pagos fraccionados (modelo 130 en directa; modelo 131 en objetiva) y
    // retenciones de la actividad.
    let modelo130Calculado: Calculado<Modelo130> | null = null
    let modelo131Calculado: Calculado<Modelo131> | null = null
    let retencionesActividad: number
    let porTrimestre: ReadonlyArray<number>
    let origenPagosFraccionados: string
    let origenRetencionesActividad: string

    if (actividad.metodo === "objetiva") {
      modelo131Calculado = yield* exigirCalculado(
        "pagos-a-cuenta",
        calcularModelo131({
          ...actividad.modelo131,
          ejercicio,
          territorio,
        })
      )
      retencionesActividad = yield* centimosExactos(
        "pagos-a-cuenta",
        "Retenciones de la actividad del año (modelo 131)",
        modelo131Calculado.valor.totalRetenciones
      )
      porTrimestre = yield* Effect.forEach(
        modelo131Calculado.valor.trimestres,
        (t) =>
          centimosExactos(
            "pagos-a-cuenta",
            `Pago fraccionado modelo 131 del trimestre ${t.trimestre}`,
            t.aIngresar
          )
      )
      origenPagosFraccionados = "modelo-131-pagos-fraccionados"
      origenRetencionesActividad = "modelo-131-retenciones-actividad"
    } else {
      const [t1, t2, t3, t4] = actividad.modelo130.trimestres
      modelo130Calculado = yield* exigirCalculado(
        "pagos-a-cuenta",
        calcularModelo130({
          ejercicio,
          naturaleza: actividad.perfil.naturaleza,
          trimestres: [
            acumulado(t1, actividad),
            acumulado(t2, actividad),
            acumulado(t3, actividad),
            acumulado(t4, actividad),
          ],
          referenciaDispensa: actividad.modelo130.referenciaDispensa,
          rendimientoEjercicioAnterior:
            actividad.modelo130.rendimientoEjercicioAnterior,
          irregularObtenidoDeFormaHabitual:
            actividad.reducciones.irregularObtenidoDeFormaHabitual,
        })
      )
      retencionesActividad = yield* centimosExactos(
        "pagos-a-cuenta",
        "Retenciones de la actividad del año",
        t4.retencionesAcumuladas
      )
      porTrimestre = yield* Effect.forEach(
        modelo130Calculado.valor.trimestres,
        (t) =>
          centimosExactos(
            "pagos-a-cuenta",
            `Pago fraccionado del trimestre ${t.trimestre}`,
            t.aIngresar
          )
      )
      origenPagosFraccionados = "modelo-130-pagos-fraccionados"
      origenRetencionesActividad = "modelo-130-retenciones-actividad"
    }

    const pagosFraccionados = sumar(porTrimestre)
    const pagos: PagosACuentaLiquidados = {
      retencionesTrabajoCentimos: pagosACuenta.retencionesTrabajoCentimos,
      retencionesActividadCentimos: retencionesActividad,
      otrasRetencionesCentimos: otrasRetenciones.totalCentimos,
      pagosFraccionadosCentimos: pagosFraccionados,
      totalCentimos:
        pagosACuenta.retencionesTrabajoCentimos +
        retencionesActividad +
        otrasRetenciones.totalCentimos +
        pagosFraccionados,
    }

    // Conciliación única de pagos a cuenta y cierre diferencial mediante F9:
    // los pagos fraccionados del modelo 130 o 131 entran una sola vez.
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
              origen: origenRetencionesActividad,
            },
          ]
        : []),
      ...otrasRetenciones.declarados,
      ...(pagos.pagosFraccionadosCentimos > 0
        ? [
            {
              clase: "pagos_fraccionados_actividades" as const,
              importe: centimosAEuros(pagos.pagosFraccionadosCentimos),
              origen: origenPagosFraccionados,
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
        ...(hechos.cierreDiferencial === undefined
          ? {}
          : { opciones: hechos.cierreDiferencial }),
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
    const cuotaDiferencial = cierre.cuotaDiferencial.mul(100).toNumber()
    const resultadoDeclaracion = cierre.resultadoDeclaracion.mul(100).toNumber()
    const fuentesCasillaF9 = (id: string) => {
      const casillaF9 = cierre.casillas.find((c) => c.id === id)
      return casillaF9 === undefined
        ? []
        : [
            ...new Set(
              casillaF9.procedencia.referencias.map(
                (r) => `${r.precepto} (${r.redaccion})`
              )
            ),
          ]
    }

    const pasosActividad: ReadonlyArray<PasoAutonomos> = [
      ...pasosRendimiento,
      ...calculadas.pasos.map((p) => ({ ...p, id: `reducciones.${p.id}` })),
      ...(regularizacion?.pasos.map((p) => ({ ...p, id: `reta.${p.id}` })) ??
        []),
      ...(modelo130Calculado?.pasos.map((p) => ({
        ...p,
        id: `modelo130.${p.id}`,
      })) ?? []),
      ...(modelo131Calculado?.pasos.map((p) => ({
        ...p,
        id: `modelo131.${p.id}`,
      })) ?? []),
    ]
    const de = (id: string) => citas(pasoDe(pasosActividad, id))
    const reduccionesPasos = (
      [
        ["irregulares", "reducciones.reduccion-irregulares", "art. 32.1"],
        ["dependiente", "reducciones.reduccion-dependiente", "art. 32.2.1.º"],
        ["rentasBajas", "reducciones.reduccion-rentas-bajas", "art. 32.2.3.º"],
        ["inicioActividad", "reducciones.reduccion-inicio", "art. 32.3"],
      ] as const
    ).map(([clave, id, precepto]) =>
      pasoConsignado(
        "reducciones-actividad",
        `actividad.reduccion.${clave}`,
        consignadas[clave],
        `${precepto}: ${pasoDe(pasosActividad, id)?.formula ?? "0: los hechos no dan derecho a ella"}`,
        de(id)
      )
    )
    const pasosModeloTrimestral: ReadonlyArray<PasoCorte2> =
      modelo130Calculado !== null
        ? modelo130Calculado.valor.trimestres.map((t, i) =>
            pasoConsignado(
              "pagos-a-cuenta",
              `modelo130.t${t.trimestre}`,
              porTrimestre[i]!,
              t.obligado
                ? `${t.pagoSinMinoracion.toFixed()} − ${t.minoracion.toFixed()} de minoración`
                : "dispensado del pago fraccionado (art. 109.2 RIRPF)",
              de(
                t.obligado
                  ? `modelo130.t${t.trimestre}.pago-sin-minoracion`
                  : `modelo130.t${t.trimestre}.dispensa`
              )
            )
          )
        : modelo131Calculado!.valor.trimestres.map((t, i) =>
            pasoConsignado(
              "pagos-a-cuenta",
              `modelo131.t${t.trimestre}`,
              porTrimestre[i]!,
              t.obligado
                ? `${t.pagoSinMinoracion.toFixed()} − ${t.minoracion.toFixed()} de minoración`
                : "dispensado del pago fraccionado agrícola (art. 109.3 RIRPF)",
              de(
                t.obligado
                  ? `modelo131.t${t.trimestre}.a-ingresar`
                  : `modelo131.t${t.trimestre}.dispensa`
              )
            )
          )

    const pasos: ReadonlyArray<PasoCorte2> = [
      ...pasosActividadCorte2,
      ...reduccionesPasos,
      pasoConsignado(
        "reducciones-actividad",
        "actividad.rendimiento-neto-reducido",
        consignadas.reducido,
        `${euros(neto)} − ${[
          consignadas.irregulares,
          consignadas.dependiente,
          consignadas.rentasBajas,
          consignadas.inicioActividad,
        ]
          .map((c) => euros(c.centimos))
          .join(" − ")}`,
        de("reducciones.rendimiento-neto-reducido")
      ),
      ...(regularizacion === null
        ? []
        : [
            pasoConsignado(
              "reta",
              "reta.regularizacion",
              cuantizar(regularizacion.valor.diferencia, desempate),
              `informativa, no es gasto del ejercicio: ${pasoDe(pasosActividad, "reta.diferencia-regularizacion")?.formula ?? ""}`,
              de("reta.diferencia-regularizacion")
            ),
          ]),
      ...corte1.pasos,
      ...pasosModeloTrimestral,
      pasoConsignado(
        "pagos-a-cuenta",
        "pagos-a-cuenta",
        pagos.totalCentimos,
        `${euros(pagos.retencionesTrabajoCentimos)} (retenciones del trabajo) + ${euros(retencionesActividad)} (retenciones de la actividad) + ${euros(pagos.otrasRetencionesCentimos)} (otras retenciones) + ${euros(pagosFraccionados)} (pagos fraccionados)`,
        fuentesCasillaF9("total_pagos_a_cuenta")
      ),
      pasoConsignado(
        "cuota-diferencial",
        "cuota-diferencial",
        cuotaDiferencial,
        `${euros(corte1.cuotaLiquidaTotalCentimos)} − ${euros(pagos.totalCentimos)}`,
        fuentesCasillaF9("cuota_diferencial")
      ),
    ]

    const liquidacion: LiquidacionCorte2 = {
      hechos,
      catalogo: corte1.catalogo,
      actividad: {
        ingresosCentimos: ingresos.centimos,
        gastosDeduciblesCentimos: gastos.centimos,
        cuotasRetaCentimos,
        rendimientoNetoPrevioCentimos: previo,
        dificilJustificacionCentimos: dificil.centimos,
        rendimientoNetoCentimos: neto,
        reduccionesCentimos: {
          irregulares: consignadas.irregulares.centimos,
          dependiente: consignadas.dependiente.centimos,
          rentasBajas: consignadas.rentasBajas.centimos,
          inicioActividad: consignadas.inicioActividad.centimos,
        },
        rendimientoNetoReducidoCentimos: consignadas.reducido,
        regularizacionReta: regularizacion?.valor ?? null,
        pasos: pasosActividad,
      },
      corte1,
      modelo130: modelo130Calculado?.valor ?? null,
      modelo131: modelo131Calculado?.valor ?? null,
      pagosACuenta: pagos,
      cuotaLiquidaTotalCentimos: corte1.cuotaLiquidaTotalCentimos,
      cuotaDiferencialCentimos: cuotaDiferencial,
      resultadoDeclaracionCentimos: resultadoDeclaracion,
      cierre,
      procedencia: {
        estado: estadoDePasos(pasosActividad),
        provisional: pasosActividad.some((p) => p.provisional),
      },
      pasos,
      empates: pasos.filter((p) => p.empateMedioCentimo),
      desempateActividadALaBaja: null,
    }
    return liquidacion
  }
)

const ETAPAS_ACTIVIDAD: ReadonlySet<PasoCorte2["etapa"]> = new Set([
  "actividad",
  "reducciones-actividad",
])

/**
 * Liquidación pura de una declaración individual con una actividad
 * económica en estimación directa simplificada, sobre el motor del Corte 1
 * y el catálogo normativo C1:
 *
 * 1. Rendimiento neto de la actividad (arts. 28 y 30 LIRPF, art. 30 RIRPF)
 *    con las cuotas del RETA como gasto y la difícil justificación del
 *    ejercicio, y sus reducciones del art. 32, consignados al céntimo.
 * 2. Integración del rendimiento neto reducido en la base imponible general
 *    con el resto de rentas (arts. 45 a 50), mínimos, cuotas íntegras y
 *    cuota líquida estatal y autonómica del Corte 1 (`liquidarCorte1ConRentas`).
 * 3. Pagos fraccionados del modelo 130 (arts. 109 y 110 RIRPF) y cuota
 *    diferencial: cuota líquida total menos retenciones, ingresos a cuenta y
 *    pagos fraccionados (art. 79.e LIRPF).
 *
 * Si un importe de la actividad cae justo en medio céntimo, repite la
 * liquidación con ese céntimo hacia abajo (`desempateActividadALaBaja`).
 *
 * Falla en cerrado: `ReglaPendienteCorte2` si la actividad exige una regla
 * que el Corte 2 no aplica (módulos, estimación directa normal, atribución
 * de rentas, art. 68.4, reducciones del art. 32.2 junto con rendimientos del
 * trabajo, supuestos fuera del módulo de autónomos);
 * `LiquidacionCorte2NoDeterminada` si faltan datos de la actividad, del RETA
 * o del modelo 130, si se contradicen (cuarto trimestre distinto del año,
 * retenciones sin su renta, opción del art. 32.2.1.º sin sus requisitos,
 * inicio de actividad que no casa con el ejercicio anterior) o si la norma
 * no fija un único importe; y los fallos del Corte 1 en la parte común.
 */
export const liquidarCorte2Autonomo = Effect.fn("LiquidacionCorte2.liquidar")(
  function* (hechos: HechosCorte2) {
    yield* Effect.annotateCurrentSpan("corte2.ejercicio", hechos.ejercicio)
    yield* Effect.annotateCurrentSpan("corte2.residencia", hechos.residencia)
    yield* Effect.annotateCurrentSpan(
      "corte2.perfil",
      hechos.actividad.perfil.id
    )
    yield* validarAlcance(hechos)
    const otrasRetenciones = yield* validarPagosACuenta(hechos)
    yield* validarInicioActividad(hechos)
    const liquidacion = yield* liquidarConDesempate(
      hechos,
      "mitadArriba",
      otrasRetenciones
    )
    if (!liquidacion.empates.some((p) => ETAPAS_ACTIVIDAD.has(p.etapa))) {
      return liquidacion
    }
    const aLaBaja = yield* liquidarConDesempate(
      hechos,
      "mitadAbajo",
      otrasRetenciones
    )
    const conAlternativa: LiquidacionCorte2 = {
      ...liquidacion,
      desempateActividadALaBaja: aLaBaja,
    }
    return conAlternativa
  }
)
