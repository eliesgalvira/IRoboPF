import Decimal from "decimal.js"
import { Effect } from "effect"

import type { AnioFiscal } from "../../normativa/anio-fiscal"
import {
  calcularBasesIrpf,
  sinPartidasPendientesBases,
  type BasesIrpfCalculadas,
  type PartidasPendientesBases,
  type PartidasPendientesSiguienteEjercicio,
  type RendimientoActividadIntegrable,
  type RendimientoTrabajoIntegrable,
} from "../base-imponible/calcular-bases"
import type { InmuebleArrendado } from "../base-imponible/capital-inmobiliario"
import type { RendimientoCapitalMobiliario } from "../base-imponible/capital-mobiliario"
import type { AlteracionPatrimonial } from "../base-imponible/ganancias-patrimoniales"
import type { AportacionesPrevisionSocial } from "../base-imponible/prevision-social"
import {
  type FundamentoNormativo,
  fundamentoLirpf,
} from "../cuota-general/fundamentos"
import type {
  PorBase,
  SituacionCeutaMelilla,
} from "../cuota-general/deduccion-ceuta-melilla"
import {
  LiquidacionCorte1NoDeterminada,
  ReglaPendienteCorte1,
} from "../errores-corte1"
import {
  cuantizar,
  esAnterior,
  euros,
  type FechaCivil,
} from "../trabajo/traza-normativa"

// Huella SHA-256 del XML consolidado de cada bloque de la Ley 35/2006
// utilizado al calificar las rentas del Corte 1 antes de entregarlas al
// módulo de base imponible (F8).
const SHA = {
  a45: "537a35c893784c4c816ce19ad37c09dd527bf0f0b865e1f80466c904b7186d65",
  a46: "d042bbb272a468ffdbb7a04d1a2a31b21fcf4fa2c9f058df862345e1a8f374cf",
  da37: "85e1b59ad2da1c77887ca738cf92d468492165b30f2f847113604043c0abc375",
} as const

const LIRPF = "BOE-A-2006-20764"

/** Art. 45: rendimientos y ganancias que no son renta del ahorro forman la renta general. */
const RENTA_GENERAL = fundamentoLirpf("LIRPF, art. 45", "a45", SHA.a45, LIRPF)

/**
 * Art. 46.b: en 2013 y 2014 solo son renta del ahorro las transmisiones de
 * elementos adquiridos con más de un año de antelación (Ley 16/2012, con
 * efectos desde el 1-1-2013); antes y después, todas las transmisiones.
 */
const rentaAhorro = (ejercicio: AnioFiscal) =>
  fundamentoLirpf(
    "LIRPF, art. 46",
    "a46",
    SHA.a46,
    ejercicio === 2012
      ? "BOE-A-2009-17000"
      : ejercicio <= 2014
        ? "BOE-A-2012-15650"
        : "BOE-A-2014-12327"
  )

/** DA 37.ª: exención del 50 % de inmuebles urbanos adquiridos del 12-5 al 31-12-2012. */
const EXENCION_INMUEBLES_2012 = fundamentoLirpf(
  "LIRPF, DA 37.ª",
  "datrigesimaseptima",
  SHA.da37,
  "BOE-A-2012-13487"
)

/** Entrada en vigor del Real Decreto-ley 18/2012 y fin de la ventana de la DA 37.ª. */
const VENTANA_DA37 = {
  desde: { anio: 2012, mes: 5, dia: 12 },
  hasta: { anio: 2012, mes: 12, dia: 31 },
} as const satisfies Record<string, FechaCivil>

/** Antigüedad del elemento transmitido. */
export type AntiguedadTransmision =
  | {
      readonly _tag: "Fechas"
      readonly adquisicion: FechaCivil
      readonly transmision: FechaCivil
    }
  /** Consta que se adquirió con más de un año de antelación, sin fechas exactas. */
  | { readonly _tag: "MasDeUnAnio" }
  | { readonly _tag: "NoConsta" }

/** Transmisión de un elemento patrimonial (arts. 33 a 37). */
export interface TransmisionCorte1 {
  readonly naturaleza: "valores" | "inmuebleUrbano" | "otro"
  /** Ganancia (positiva) o pérdida (negativa) computable, antes de exenciones. */
  readonly resultadoCentimos: number
  readonly antiguedad: AntiguedadTransmision
  readonly adquisicionOnerosa: boolean
  /** Adquirido de o transmitido a cónyuge, pariente hasta el segundo grado o entidad del grupo. */
  readonly operacionConVinculado: boolean
  /** Recompra de valores homogéneos en los plazos del art. 33.5 f) y g). */
  readonly recompraValoresHomogeneos: boolean
  /** Reinversión del importe obtenido en una renta vitalicia (art. 38.3). */
  readonly reinversionRentaVitalicia: boolean
  /**
   * Es la vivienda habitual del contribuyente: su ganancia puede estar exenta
   * (arts. 33.4.b y 38.1) y el Corte 1 no lo aplica.
   */
  readonly viviendaHabitual: boolean
  readonly obtenidaEnCeutaMelilla: boolean
}

/**
 * Rendimiento de un inmueble no destinado a vivienda: sin reducción del art.
 * 23.2. `irregularConReduccionCentimos` es la parte con período de generación
 * superior a dos años u obtenida de forma notoriamente irregular que tiene la
 * reducción del art. 23.3; el Corte 1 no la aplica y no liquida si no es cero.
 */
export type RendimientoInmobiliarioCorte1 =
  | {
      readonly _tag: "Neto"
      /** Rendimiento neto acreditado, con gastos y amortización ya computados. */
      readonly rendimientoNetoCentimos: number
      readonly irregularConReduccionCentimos: number
      readonly obtenidoEnCeutaMelilla: boolean
    }
  | {
      readonly _tag: "IngresosYGastos"
      readonly ingresosIntegrosCentimos: number
      /** Gastos deducibles del art. 23.1, ya limitados por el llamador. */
      readonly gastosDeduciblesCentimos: number
      readonly irregularConReduccionCentimos: number
      readonly obtenidoEnCeutaMelilla: boolean
    }

/**
 * Apartado del art. 25 del que procede un rendimiento del capital mobiliario.
 * Los del apartado 4 (y su reducción del art. 26.2) son renta general y no
 * están en el Corte 1.
 */
export type OrigenCapitalMobiliario =
  /** 25.1: participación en fondos propios (dividendos). */
  | { readonly _tag: "FondosPropios" }
  /** 25.2: cesión a terceros de capitales propios (intereses). */
  | { readonly _tag: "CesionCapitales"; readonly entidadVinculada: boolean }
  /** 25.3: operaciones de capitalización y seguros de vida o invalidez. */
  | { readonly _tag: "SegurosYCapitalizacion" }

/** Rendimiento del capital mobiliario de los apartados 1 a 3 del art. 25 (renta del ahorro). */
export interface RendimientoMobiliarioCorte1 {
  readonly rendimientoIntegroCentimos: number
  /** Gastos del art. 26.1.a). */
  readonly gastosDeduciblesCentimos: number
  readonly origen: OrigenCapitalMobiliario
  readonly obtenidoEnCeutaMelilla: boolean
}

/** Ganancia o pérdida que no deriva de una transmisión (renta general). */
export interface GananciaNoTransmisionCorte1 {
  readonly resultadoCentimos: number
  readonly obtenidaEnCeutaMelilla: boolean
}

/** Saldo negativo de ganancias y pérdidas del ahorro de un ejercicio anterior. */
export interface SaldoPendienteAhorroCorte1 {
  readonly ejercicioOrigen: number
  /** Importe pendiente de compensar, en positivo. */
  readonly importeCentimos: number
}

/** Rentas distintas del trabajo que el Corte 1 integra en las bases. */
export interface HechosRentasCorte1 {
  readonly capitalInmobiliario: ReadonlyArray<RendimientoInmobiliarioCorte1>
  readonly capitalMobiliario: ReadonlyArray<RendimientoMobiliarioCorte1>
  readonly transmisiones: ReadonlyArray<TransmisionCorte1>
  readonly gananciasNoTransmision: ReadonlyArray<GananciaNoTransmisionCorte1>
  readonly saldosPendientesGananciasAhorro: ReadonlyArray<SaldoPendienteAhorroCorte1>
  /** Partidas pendientes arrastradas de ejercicios anteriores (saldos de F8). */
  readonly pendientesBases?: PartidasPendientesBases
}

/** Paso de la integración con su importe, la operación y los preceptos que la fijan. */
export interface PasoIntegracion {
  readonly id: string
  readonly descripcion: string
  readonly centimos: number
  /** Resultado exacto previo al céntimo; null si el paso opera con céntimos. */
  readonly exacto: Decimal | null
  readonly empateMedioCentimo: boolean
  readonly operacion: string
  readonly fundamentos: ReadonlyArray<FundamentoNormativo>
  /** Referencias ya formateadas cuando el paso procede del módulo de base imponible (F8). */
  readonly fuentes?: ReadonlyArray<string>
}

export type BaseImponible = "general" | "ahorro"

/**
 * Párrafo del art. 68.4.3.º por el que una renta es obtenida en Ceuta o
 * Melilla: a) trabajo realizado allí, b) rendimientos de inmuebles, c)
 * actividades económicas realizadas efectivamente allí, d) ganancias de
 * inmuebles y e) ganancias de bienes muebles.
 */
export type ParrafoRentaCeutaMelilla = "a" | "b" | "c" | "d" | "e"

/** Una renta ya calificada: a qué base va, si es rendimiento o ganancia y su importe. */
export interface ComponenteRenta {
  readonly concepto: string
  readonly base: BaseImponible
  readonly clase: "rendimiento" | "gananciaPerdida"
  /** Rendimiento neto reducido o ganancia sujeta (negativa si es pérdida). */
  readonly centimos: number
  /**
   * Rendimiento neto previo a reducciones del art. 20 (trabajo) o del art. 32
   * (actividad económica), base del límite del 30 % del art. 52.1.a).
   */
  readonly rendimientoNetoSinReduccionCentimos?: number
  /** `true` si la ganancia o pérdida deriva de una transmisión (art. 46.b). */
  readonly derivaDeTransmision?: boolean
  readonly obtenidaEnCeutaMelilla: boolean
  /**
   * Párrafo del art. 68.4.3.º que la hace obtenida en Ceuta o Melilla; null
   * si los hechos no bastan para saberlo (capital mobiliario: párrafos f, g,
   * h o i; otras ganancias).
   */
  readonly parrafoCeutaMelilla: ParrafoRentaCeutaMelilla | null
  readonly pasos: ReadonlyArray<PasoIntegracion>
}

export interface SaldosBaseGeneral {
  /** Art. 48.a: rendimientos, sin limitación. */
  readonly rendimientos: number
  /** Art. 48.b: ganancias y pérdidas generales, antes de compensar. */
  readonly ganancias: number
  /** Saldo negativo de ganancias compensado con el de rendimientos. */
  readonly compensado: number
  /** Saldo negativo que queda para los cuatro años siguientes. */
  readonly pendiente: number
}

export interface SaldosBaseAhorro {
  readonly rendimientos: number
  /** Ganancias y pérdidas del ejercicio, antes de los saldos de ejercicios anteriores. */
  readonly ganancias: number
  /** Parte del saldo negativo de rendimientos compensada con el de ganancias. */
  readonly compensadoRendimientos: number
  /** Parte del saldo negativo de ganancias compensada con el de rendimientos. */
  readonly compensadoGanancias: number
  /** Saldos negativos de ganancias de ejercicios anteriores compensados en total. */
  readonly saldosAnterioresCompensados: number
  /** Parte de esos saldos compensada con el saldo positivo de rendimientos. */
  readonly saldosAnterioresConRendimientos: number
}

export interface BasesCorte1 {
  readonly componentes: ReadonlyArray<ComponenteRenta>
  readonly general: SaldosBaseGeneral
  readonly ahorro: SaldosBaseAhorro
  readonly baseImponibleGeneral: number
  readonly baseImponibleAhorro: number
  /** Total de reducciones practicadas sobre la base imponible (arts. 51 a 55). */
  readonly reducciones: number
  readonly baseLiquidableGeneral: number
  /** Casilla 0505: base liquidable general tras compensar bases negativas anteriores (art. 50.3). */
  readonly baseLiquidableGeneralSometidaAGravamen: number
  readonly baseLiquidableAhorro: number
  /** Saldos y excesos que se trasladan al ejercicio siguiente, generados por F8. */
  readonly pendientesSiguienteEjercicio: PartidasPendientesSiguienteEjercicio
  /** Resultado íntegro del módulo de base imponible (F8), dueño único de bases y saldos. */
  readonly calculoF8: BasesIrpfCalculadas
  readonly pasos: ReadonlyArray<PasoIntegracion>
}

const paso = (
  id: string,
  descripcion: string,
  centimos: number,
  operacion: string,
  fundamentos: ReadonlyArray<FundamentoNormativo>
): PasoIntegracion => ({
  id,
  descripcion,
  centimos,
  exacto: null,
  empateMedioCentimo: false,
  operacion,
  fundamentos,
})

const sumar = (importes: ReadonlyArray<number>) =>
  importes.reduce((total, importe) => total + importe, 0)

const noDeterminada = (
  motivo: LiquidacionCorte1NoDeterminada["motivo"],
  detalle: string
) =>
  new LiquidacionCorte1NoDeterminada({ etapa: "integracion", motivo, detalle })

const pendiente = (regla: ReglaPendienteCorte1["regla"], detalle: string) =>
  new ReglaPendienteCorte1({ etapa: "integracion", regla, detalle })

const dentroDeVentanaDA37 = (adquisicion: FechaCivil) =>
  !esAnterior(adquisicion, VENTANA_DA37.desde) &&
  !esAnterior(VENTANA_DA37.hasta, adquisicion)

/** Se adquirió con más de un año de antelación a la transmisión (art. 46.b, 2013-2014). */
const masDeUnAnio = ({
  adquisicion,
  transmision,
}: Extract<AntiguedadTransmision, { _tag: "Fechas" }>) =>
  esAnterior({ ...adquisicion, anio: adquisicion.anio + 1 }, transmision)

/** Base a la que va una transmisión según el art. 46.b del ejercicio. */
const baseDeTransmision = (
  ejercicio: AnioFiscal,
  t: TransmisionCorte1,
  concepto: string
): Effect.Effect<BaseImponible, LiquidacionCorte1NoDeterminada> => {
  if (ejercicio !== 2013 && ejercicio !== 2014) return Effect.succeed("ahorro")
  switch (t.antiguedad._tag) {
    case "MasDeUnAnio":
      return Effect.succeed("ahorro")
    case "Fechas":
      return Effect.succeed(masDeUnAnio(t.antiguedad) ? "ahorro" : "general")
    case "NoConsta":
      return Effect.fail(
        noDeterminada(
          "AntiguedadNoConsta",
          `${concepto}: en ${ejercicio} la transmisión es renta del ahorro solo si el elemento se adquirió con más de un año de antelación (art. 46.b), y la antigüedad no consta.`
        )
      )
  }
}

/** Ganancia sujeta tras la exención del 50 % de la DA 37.ª, si procede. */
const gananciaSujeta = (
  t: TransmisionCorte1,
  concepto: string
): Effect.Effect<
  { readonly centimos: number; readonly pasos: ReadonlyArray<PasoIntegracion> },
  LiquidacionCorte1NoDeterminada
> => {
  const candidata =
    t.naturaleza === "inmuebleUrbano" &&
    t.resultadoCentimos > 0 &&
    t.adquisicionOnerosa &&
    !t.operacionConVinculado
  if (!candidata)
    return Effect.succeed({ centimos: t.resultadoCentimos, pasos: [] })
  if (t.antiguedad._tag !== "Fechas") {
    return Effect.fail(
      noDeterminada(
        "FechaAdquisicionNoConsta",
        `${concepto}: la DA 37.ª exime el 50 % de la ganancia de un inmueble urbano adquirido a título oneroso del 12-05-2012 al 31-12-2012, y la fecha de adquisición no consta.`
      )
    )
  }
  if (!dentroDeVentanaDA37(t.antiguedad.adquisicion)) {
    return Effect.succeed({ centimos: t.resultadoCentimos, pasos: [] })
  }
  const exenta = cuantizar(new Decimal(t.resultadoCentimos).div(200))
  const sujeta = t.resultadoCentimos - exenta.centimos
  return Effect.succeed({
    centimos: sujeta,
    pasos: [
      {
        id: `${concepto}.exenta`,
        descripcion:
          "Ganancia exenta: inmueble urbano adquirido a título oneroso entre el 12-05-2012 y el 31-12-2012",
        centimos: exenta.centimos,
        exacto: exenta.exacto,
        empateMedioCentimo: exenta.empateMedioCentimo,
        operacion: `50 % × ${euros(t.resultadoCentimos)}`,
        fundamentos: [EXENCION_INMUEBLES_2012],
      },
    ],
  })
}

const componenteTransmision = Effect.fnUntraced(function* (
  ejercicio: AnioFiscal,
  t: TransmisionCorte1,
  indice: number
) {
  const concepto = `transmision.${indice}`
  if (t.viviendaHabitual) {
    return yield* pendiente(
      "ExencionViviendaHabitual",
      `${concepto}: la ganancia por la transmisión de la vivienda habitual está exenta para mayores de 65 años o personas en situación de dependencia severa o gran dependencia (art. 33.4.b) o por reinversión (art. 38.1), y el Corte 1 no aplica esas exenciones.`
    )
  }
  if (t.recompraValoresHomogeneos && t.resultadoCentimos < 0) {
    return yield* pendiente(
      "RecompraValoresHomogeneos",
      `${concepto}: la pérdida con recompra de valores homogéneos se difiere (art. 33.5 f y g) y el Corte 1 no la integra.`
    )
  }
  if (t.reinversionRentaVitalicia && ejercicio >= 2015) {
    return yield* pendiente(
      "ExencionReinversionRentaVitalicia",
      `${concepto}: la exención por reinversión en renta vitalicia de mayores de 65 años (art. 38.3, desde 2015) no está en el Corte 1.`
    )
  }
  const base = yield* baseDeTransmision(ejercicio, t, concepto)
  const sujeta = yield* gananciaSujeta(t, concepto)
  const componente: ComponenteRenta = {
    concepto,
    base,
    clase: "gananciaPerdida",
    centimos: sujeta.centimos,
    derivaDeTransmision: true,
    obtenidaEnCeutaMelilla: t.obtenidaEnCeutaMelilla,
    // Los valores son bienes muebles; un elemento «otro» puede ser de las dos clases.
    parrafoCeutaMelilla:
      t.naturaleza === "inmuebleUrbano"
        ? "d"
        : t.naturaleza === "valores"
          ? "e"
          : null,
    pasos: [
      ...sujeta.pasos,
      paso(
        concepto,
        `Ganancia o pérdida por transmisión, renta ${base === "ahorro" ? "del ahorro" : "general"}`,
        sujeta.centimos,
        [
          sujeta.pasos.length === 0
            ? `resultado ${euros(t.resultadoCentimos)}`
            : `${euros(t.resultadoCentimos)} − ${euros(t.resultadoCentimos - sujeta.centimos)} exenta`,
          ...(t.reinversionRentaVitalicia
            ? [
                `sin exención por reinversión en renta vitalicia: el art. 38.3 rige desde 2015, no en ${ejercicio}`,
              ]
            : []),
        ].join("; "),
        base === "ahorro"
          ? [rentaAhorro(ejercicio)]
          : [RENTA_GENERAL, rentaAhorro(ejercicio)]
      ),
    ],
  }
  return componente
})

const componenteInmobiliario = (
  r: RendimientoInmobiliarioCorte1,
  indice: number
): Effect.Effect<ComponenteRenta, ReglaPendienteCorte1> => {
  const concepto = `capitalInmobiliario.${indice}`
  if (r.irregularConReduccionCentimos > 0) {
    return Effect.fail(
      pendiente(
        "ReduccionRendimientosIrregulares",
        `${concepto}: ${euros(r.irregularConReduccionCentimos)} € con período de generación superior a dos años u obtenidos de forma notoriamente irregular tienen la reducción del art. 23.3, que el Corte 1 no aplica.`
      )
    )
  }
  const centimos =
    r._tag === "Neto"
      ? r.rendimientoNetoCentimos
      : r.ingresosIntegrosCentimos - r.gastosDeduciblesCentimos
  return Effect.succeed({
    concepto,
    base: "general",
    clase: "rendimiento",
    centimos,
    obtenidaEnCeutaMelilla: r.obtenidoEnCeutaMelilla,
    parrafoCeutaMelilla: "b",
    pasos: [
      paso(
        concepto,
        "Rendimiento neto del capital inmobiliario de un inmueble no destinado a vivienda",
        centimos,
        r._tag === "Neto"
          ? `rendimiento neto acreditado ${euros(centimos)}`
          : `${euros(r.ingresosIntegrosCentimos)} − ${euros(r.gastosDeduciblesCentimos)}`,
        [RENTA_GENERAL]
      ),
    ],
  })
}

/** Regla fuera del Corte 1 que exige el origen del rendimiento, si la hay. */
const reglaCapitalMobiliario = (
  ejercicio: AnioFiscal,
  origen: OrigenCapitalMobiliario,
  concepto: string
): ReglaPendienteCorte1 | null => {
  switch (origen._tag) {
    case "FondosPropios":
      return ejercicio <= 2014
        ? pendiente(
            "ExencionDividendos",
            `${concepto}: en ${ejercicio} los dividendos están exentos hasta 1.500 € anuales salvo los de instituciones de inversión colectiva y los de valores adquiridos y transmitidos en los dos meses del cobro (art. 7.y, suprimido por la Ley 26/2014 desde 2015), y el Corte 1 no aplica esa exención.`
          )
        : null
    case "CesionCapitales":
      return origen.entidadVinculada
        ? pendiente(
            "CapitalesCedidosAEntidadVinculada",
            `${concepto}: los rendimientos del exceso de capitales cedidos a una entidad vinculada sobre el triple de sus fondos propios son renta general (art. 46.a), y el Corte 1 no separa ese exceso.`
          )
        : null
    case "SegurosYCapitalizacion":
      return pendiente(
        "RendimientosSegurosYCapitalizacion",
        `${concepto}: los rendimientos de operaciones de capitalización y seguros (art. 25.3) tienen exenciones y reducciones transitorias (DT 4.ª) que el Corte 1 no aplica.`
      )
  }
}

/**
 * Califica e integra cada renta distinta del trabajo: rendimientos netos del
 * capital inmobiliario (renta general) y mobiliario (renta del ahorro), y
 * ganancias y pérdidas sujetas, por transmisión (art. 46.b del ejercicio) o
 * no (renta general, art. 45). Falla en cerrado si la base de una
 * transmisión o su exención dependen de una fecha que no consta, o si la
 * renta exige una regla fuera del Corte 1: exenciones de la vivienda
 * habitual y de dividendos hasta 2014, cesión de capitales a entidades
 * vinculadas, seguros y rendimientos irregulares con reducción.
 */
export const componentesRentas = Effect.fn("IntegracionCorte1.componentes")(
  function* (ejercicio: AnioFiscal, rentas: HechosRentasCorte1) {
    const inmobiliario = yield* Effect.forEach(
      rentas.capitalInmobiliario,
      componenteInmobiliario
    )
    for (const [i, r] of rentas.capitalMobiliario.entries()) {
      const regla = reglaCapitalMobiliario(
        ejercicio,
        r.origen,
        `capitalMobiliario.${i}`
      )
      if (regla !== null) return yield* regla
    }
    const mobiliario = rentas.capitalMobiliario.map((r, i): ComponenteRenta => {
      const concepto = `capitalMobiliario.${i}`
      const centimos = r.rendimientoIntegroCentimos - r.gastosDeduciblesCentimos
      return {
        concepto,
        base: "ahorro",
        clase: "rendimiento",
        centimos,
        obtenidaEnCeutaMelilla: r.obtenidoEnCeutaMelilla,
        parrafoCeutaMelilla: null,
        pasos: [
          paso(
            concepto,
            "Rendimiento neto del capital mobiliario, renta del ahorro",
            centimos,
            `${euros(r.rendimientoIntegroCentimos)} − ${euros(r.gastosDeduciblesCentimos)}`,
            [rentaAhorro(ejercicio)]
          ),
        ],
      }
    })
    const transmisiones = yield* Effect.forEach(rentas.transmisiones, (t, i) =>
      componenteTransmision(ejercicio, t, i)
    )
    const noTransmision = rentas.gananciasNoTransmision.map(
      (g, i): ComponenteRenta => {
        const concepto = `gananciaNoTransmision.${i}`
        return {
          concepto,
          base: "general",
          clase: "gananciaPerdida",
          centimos: g.resultadoCentimos,
          obtenidaEnCeutaMelilla: g.obtenidaEnCeutaMelilla,
          parrafoCeutaMelilla: null,
          pasos: [
            paso(
              concepto,
              "Ganancia o pérdida que no deriva de una transmisión, renta general",
              g.resultadoCentimos,
              `resultado ${euros(g.resultadoCentimos)}`,
              [RENTA_GENERAL, rentaAhorro(ejercicio)]
            ),
          ],
        }
      }
    )
    const componentes: ReadonlyArray<ComponenteRenta> = [
      ...inmobiliario,
      ...mobiliario,
      ...transmisiones,
      ...noTransmision,
    ]
    return componentes
  }
)

/**
 * Lecturas de las «rentas, excluidas las exentas, distintas de las del
 * trabajo» del art. 20 con las rentas calificadas. La ley no dice si las
 * ganancias patrimoniales ni las rentas negativas cuentan: el llamador
 * comprueba que la reducción no cambie entre lecturas.
 */
export const rentasDistintasDelTrabajo = (
  componentes: ReadonlyArray<ComponenteRenta>
): ReadonlyArray<number> => [
  ...new Set([
    sumar(componentes.map((c) => c.centimos)),
    sumar(componentes.map((c) => Math.max(0, c.centimos))),
    sumar(
      componentes
        .filter((c) => c.clase === "rendimiento")
        .map((c) => c.centimos)
    ),
  ]),
]

const validarSaldosAhorro = Effect.fnUntraced(function* (
  ejercicio: AnioFiscal,
  saldos: ReadonlyArray<SaldoPendienteAhorroCorte1>,
  pendientesBases?: PartidasPendientesBases
) {
  for (const saldo of saldos) {
    if (saldo.ejercicioOrigen < 2015) {
      return yield* pendiente(
        "SaldosPendientesAnteriores2015",
        `Saldo negativo de ${saldo.ejercicioOrigen}: los anteriores a 2015 siguen la DT 7.ª, que el Corte 1 no aplica.`
      )
    }
    const antiguedad = ejercicio - saldo.ejercicioOrigen
    if (antiguedad < 1 || antiguedad > 4) {
      return yield* noDeterminada(
        "SaldoPendienteFueraDePlazo",
        `Saldo negativo de ${saldo.ejercicioOrigen} declarado en ${ejercicio}: solo se compensa en los cuatro años siguientes (art. 49.1).`
      )
    }
  }
  if (
    saldos.length > 0 &&
    (pendientesBases?.compensacion.perdidasAhorro.length ?? 0) > 0
  ) {
    return yield* noDeterminada(
      "HechosContradictorios",
      "Los saldos negativos de ganancias del ahorro llegan a la vez en `saldosPendientesGananciasAhorro` y en `pendientesBases.compensacion.perdidasAhorro`; se compensarían dos veces."
    )
  }
  const basePendientes = pendientesBases ?? sinPartidasPendientesBases
  return {
    ...basePendientes,
    compensacion: {
      ...basePendientes.compensacion,
      perdidasAhorro:
        saldos.length > 0
          ? saldos.map((s) => ({
              anioOrigen: s.ejercicioOrigen,
              importeCentimos: s.importeCentimos,
            }))
          : basePendientes.compensacion.perdidasAhorro,
    },
  } satisfies PartidasPendientesBases
})

const importePasoF8 = (
  calculo: BasesIrpfCalculadas,
  idPaso: string,
  clave: string
): number =>
  calculo.traza.find((p) => p.id === idPaso)?.importesCentimos[clave] ?? 0

/**
 * Bases imponibles y liquidables (arts. 45 a 55) delegadas en el módulo de
 * base imponible (`calcularBasesIrpf`, F8) como único dueño de la integración,
 * la compensación, las reducciones de la base y los saldos arrastrables al
 * ejercicio siguiente.
 *
 * Las actividades económicas ya calculadas por el Corte 2 llegan en
 * `rendimientosActividadesYaCalculados` y no vuelven a reducirse.
 */
export const integrarBases = Effect.fn("IntegracionCorte1.integrar")(function* (
  ejercicio: AnioFiscal,
  rentas: ReadonlyArray<ComponenteRenta>,
  trabajo: ComponenteRenta | null,
  saldos: ReadonlyArray<SaldoPendienteAhorroCorte1>,
  opciones?: {
    readonly pendientes?: PartidasPendientesBases
    readonly previsionSocial?: AportacionesPrevisionSocial
  }
) {
  const componentes = trabajo === null ? rentas : [trabajo, ...rentas]
  const pendientes = yield* validarSaldosAhorro(
    ejercicio,
    saldos,
    opciones?.pendientes
  )

  const rendimientosTrabajo: ReadonlyArray<RendimientoTrabajoIntegrable> =
    trabajo === null
      ? []
      : [
          {
            titular: "declarante",
            rendimientoNetoCentimos:
              trabajo.rendimientoNetoSinReduccionCentimos ?? trabajo.centimos,
            rendimientoNetoReducidoCentimos: trabajo.centimos,
          },
        ]

  const rendimientosActividadesYaCalculados: Array<RendimientoActividadIntegrable> =
    []
  const capitalInmobiliario: Array<InmuebleArrendado> = []
  const capitalMobiliario: Array<RendimientoCapitalMobiliario> = []
  const gananciasPatrimoniales: Array<AlteracionPatrimonial> = []

  for (const c of rentas) {
    if (c.clase === "rendimiento" && c.base === "general") {
      if (
        c.concepto === "actividadEconomica" ||
        c.concepto.startsWith("actividadEconomica:")
      ) {
        rendimientosActividadesYaCalculados.push({
          titular: "declarante",
          rendimientoNetoCentimos:
            c.rendimientoNetoSinReduccionCentimos ?? c.centimos,
          rendimientoNetoReducidoCentimos: c.centimos,
        })
      } else {
        capitalInmobiliario.push({
          id: c.concepto,
          rendimientoIntegroCentimos: Math.max(0, c.centimos),
          interesesYGastosFinanciacionCentimos: 0,
          reparacionYConservacionCentimos: 0,
          otrosGastosDeduciblesCentimos: Math.max(0, -c.centimos),
          uso: { _tag: "OtroUso" },
        })
      }
    } else if (c.clase === "rendimiento" && c.base === "ahorro") {
      capitalMobiliario.push({
        id: c.concepto,
        clase: "cesion-capitales-propios",
        rendimientoIntegroCentimos: c.centimos,
        gastosDeduciblesCentimos: 0,
      })
    } else {
      gananciasPatrimoniales.push({
        id: c.concepto,
        importeCentimos: c.centimos,
        origen:
          c.base === "ahorro" || c.derivaDeTransmision === true
            ? {
                _tag: "Transmision",
                adquiridoConMasDeUnAnio: c.base === "ahorro",
              }
            : { _tag: "NoTransmision" },
      })
    }
  }

  const calculoF8 = yield* calcularBasesIrpf({
    anio: ejercicio,
    tributacion: { _tag: "Individual" },
    rendimientosTrabajo,
    capitalMobiliario,
    capitalInmobiliario,
    inmueblesConImputacion: [],
    actividades: [],
    rendimientosActividadesYaCalculados,
    gananciasPatrimoniales,
    previsionSocial:
      opciones?.previsionSocial === undefined
        ? {}
        : { declarante: opciones.previsionSocial },
    pendientes,
  }).pipe(
    Effect.mapError((error) =>
      noDeterminada(
        "HechosContradictorios",
        `${error.precepto}: ${error.motivo}`
      )
    )
  )

  const compensadoGeneralEjercicio = importePasoF8(
    calculoF8,
    "integracion.general.ejercicio",
    "perdidasDelEjercicioCompensadas"
  )
  const compensadoGeneralPendientesRendimientos = importePasoF8(
    calculoF8,
    "integracion.general.pendientes",
    "aplicadasConRendimientos"
  )
  const compensadoGeneralPendientesGanancias = importePasoF8(
    calculoF8,
    "integracion.general.pendientes",
    "aplicadasConGanancias"
  )
  const pendienteGeneral = importePasoF8(
    calculoF8,
    "integracion.general.ejercicio",
    "perdidasDelEjercicioPendientes"
  )

  const compensadoRendimientos = importePasoF8(
    calculoF8,
    "integracion.ahorro.ejercicio",
    "rendimientosNegativosCompensados"
  )
  const compensadoGanancias = importePasoF8(
    calculoF8,
    "integracion.ahorro.ejercicio",
    "perdidasCompensadas"
  )
  const perdidasAnterioresConGanancias = importePasoF8(
    calculoF8,
    "integracion.ahorro.pendientes",
    "perdidasPendientesConGanancias"
  )
  const perdidasAnterioresConRendimientos = importePasoF8(
    calculoF8,
    "integracion.ahorro.pendientes",
    "perdidasPendientesConRendimientos"
  )
  const rendimientosAnterioresConRendimientos = importePasoF8(
    calculoF8,
    "integracion.ahorro.pendientes",
    "rendimientosPendientesConRendimientos"
  )
  const rendimientosAnterioresConGanancias = importePasoF8(
    calculoF8,
    "integracion.ahorro.pendientes",
    "rendimientosPendientesConGanancias"
  )

  const reducciones = sumar(
    calculoF8.reducciones.map(
      (r) => r.aplicadaEnGeneralCentimos + r.aplicadaEnAhorroCentimos
    )
  )

  const pasosF8: ReadonlyArray<PasoIntegracion> = calculoF8.traza.map((p) => {
    const valores = Object.values(p.importesCentimos)
    const centimos = valores[valores.length - 1] ?? 0
    return {
      id: p.id,
      descripcion: p.titulo,
      centimos,
      exacto: null,
      empateMedioCentimo: false,
      operacion: p.formula,
      fundamentos: [],
      fuentes: [
        ...new Set(p.referencias.map((r) => `${r.precepto} (${r.redaccion})`)),
      ],
    }
  })

  const bases: BasesCorte1 = {
    componentes,
    general: {
      rendimientos: calculoF8.rentaGeneral.saldoRendimientosEImputacionesCentimos,
      ganancias: calculoF8.rentaGeneral.saldoGananciasPatrimonialesCentimos,
      compensado:
        compensadoGeneralEjercicio +
        compensadoGeneralPendientesRendimientos +
        compensadoGeneralPendientesGanancias,
      pendiente: pendienteGeneral,
    },
    ahorro: {
      rendimientos: calculoF8.rentaAhorro.saldoCapitalMobiliarioCentimos,
      ganancias: calculoF8.rentaAhorro.saldoGananciasPatrimonialesCentimos,
      compensadoRendimientos,
      compensadoGanancias,
      saldosAnterioresCompensados:
        perdidasAnterioresConGanancias +
        perdidasAnterioresConRendimientos +
        rendimientosAnterioresConRendimientos +
        rendimientosAnterioresConGanancias,
      saldosAnterioresConRendimientos: perdidasAnterioresConRendimientos,
    },
    baseImponibleGeneral: calculoF8.baseImponibleGeneralCentimos,
    baseImponibleAhorro: calculoF8.baseImponibleAhorroCentimos,
    reducciones,
    baseLiquidableGeneral: calculoF8.baseLiquidableGeneralCentimos,
    baseLiquidableGeneralSometidaAGravamen:
      calculoF8.baseLiquidableGeneralSometidaAGravamenCentimos,
    baseLiquidableAhorro: calculoF8.baseLiquidableAhorroCentimos,
    pendientesSiguienteEjercicio: calculoF8.pendientesSiguienteEjercicio,
    calculoF8,
    pasos: [...componentes.flatMap((c) => c.pasos), ...pasosF8],
  }
  return bases
})

/** Art. 68.4.2.º: rentas que nunca dan derecho a la deducción a un no residente. */
const EXCLUIDAS_NO_RESIDENTES: ReadonlySet<ParrafoRentaCeutaMelilla> = new Set([
  "a",
  "e",
])

/**
 * Parte de cada base liquidable que corresponde a rentas obtenidas en Ceuta
 * o Melilla con derecho a la deducción (art. 68.4.3.º). Un no residente no
 * deduce por las rentas de los párrafos a), e) e i) ni por las de
 * instituciones de inversión colectiva (2.º): si una renta obtenida allí no
 * se sabe de qué párrafo es, no se liquida. Es la base entera si todas sus
 * rentas dan derecho y cero si ninguna; con rentas mixtas, la suma de las que
 * dan derecho, salvo que una pérdida o una compensación reduzca la base: la
 * ley no dice a qué rentas imputarla y el reparto no se determina.
 */
export const rentasEnCeutaMelilla = (
  bases: BasesCorte1,
  situacion: SituacionCeutaMelilla
): Effect.Effect<PorBase<number>, LiquidacionCorte1NoDeterminada> => {
  const noResidente = situacion._tag === "NoResidente"
  const sinClasificar = bases.componentes.find(
    (c) =>
      noResidente &&
      c.obtenidaEnCeutaMelilla &&
      c.centimos !== 0 &&
      c.parrafoCeutaMelilla === null
  )
  if (sinClasificar !== undefined) {
    return Effect.fail(
      new LiquidacionCorte1NoDeterminada({
        etapa: "deduccion-ceuta-melilla",
        motivo: "RentaCeutaMelillaSinClasificar",
        detalle: `${sinClasificar.concepto}: un no residente en Ceuta o Melilla no deduce por las rentas de los párrafos a), e) e i) del art. 68.4.3.º ni por las de instituciones de inversión colectiva (art. 68.4.2.º), y los hechos no dicen de qué párrafo es esta renta.`,
      })
    )
  }
  const conDerecho = (c: ComponenteRenta) =>
    c.obtenidaEnCeutaMelilla &&
    !(
      noResidente &&
      c.parrafoCeutaMelilla !== null &&
      EXCLUIDAS_NO_RESIDENTES.has(c.parrafoCeutaMelilla)
    )
  const parte = (
    base: BaseImponible,
    liquidable: number,
    compensado: number
  ): number | string => {
    const rentas = bases.componentes.filter(
      (c) => c.base === base && c.centimos !== 0
    )
    if (rentas.every(conDerecho)) return Math.max(0, liquidable)
    if (!rentas.some(conDerecho)) return 0
    if (compensado === 0 && rentas.every((c) => c.centimos > 0)) {
      return sumar(rentas.filter(conDerecho).map((c) => c.centimos))
    }
    return `La base liquidable ${base === "general" ? "general" : "del ahorro"} mezcla rentas obtenidas en Ceuta o Melilla y fuera con pérdidas o compensaciones: la ley no dice a qué rentas imputar la reducción.`
  }
  const general = parte(
    "general",
    bases.baseLiquidableGeneralSometidaAGravamen,
    bases.general.compensado +
      bases.reducciones +
      bases.calculoF8.detalle.baseLiquidable
        .basesLiquidablesNegativasAplicadasCentimos
  )
  const ahorro = parte(
    "ahorro",
    bases.baseLiquidableAhorro,
    bases.ahorro.saldosAnterioresCompensados +
      bases.ahorro.compensadoRendimientos +
      bases.ahorro.compensadoGanancias
  )
  const motivo = [general, ahorro].find((p) => typeof p === "string")
  if (typeof motivo === "string") {
    return Effect.fail(
      new LiquidacionCorte1NoDeterminada({
        etapa: "deduccion-ceuta-melilla",
        motivo: "RepartoRentasCeutaMelilla",
        detalle: motivo,
      })
    )
  }
  return Effect.succeed({
    general: general as number,
    ahorro: ahorro as number,
  })
}
