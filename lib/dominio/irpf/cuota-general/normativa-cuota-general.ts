import { Effect, Schema } from "effect"

import {
  CatalogoNormativo,
  type ServicioCatalogoNormativo,
  SinCobertura,
} from "../../../catalogo/catalogo-normativo"
import { ejercicioDe } from "../../../catalogo/compilar"
import type { Cierre, Rama, Resolucion } from "../../../catalogo/consulta"
import {
  type DecimalCanonico,
  FechaCivil,
  Gravamen,
  Residencia,
  type Sha256,
} from "../../../catalogo/esquema"
import type { AnioFiscal } from "../../normativa/anio-fiscal"
import {
  MODELO_CUOTA_GENERAL,
  type ModeloCuotaGeneral,
  type PorGravamen,
} from "./modelo-cuota-general"

/**
 * Escala general de un gravamen tal como la devuelve el catálogo C1. Si la
 * celda tiene dos reglas que parten la base liquidable general (Galicia
 * 2014-2015: 11,5 % hasta 17.707,20 € y la tabla por encima), la rama la
 * elige la base del caso, y la misma rama grava la base y el mínimo.
 *
 * Cada rama conserva la aplicación, la regla y su procedencia; puede estar
 * pendiente de adjudicación, y entonces ningún importe puede salir de ella.
 */
export type EscalaGeneralResuelta =
  | { readonly _tag: "Determinada"; readonly rama: Rama }
  | {
      readonly _tag: "PorBaseLiquidableGeneral"
      readonly limite: DecimalCanonico
      readonly hasta: Rama
      readonly superiorA: Rama
    }

/**
 * Normativa de la cuota general de una residencia y un devengo: escalas del
 * catálogo C1 y casillas del Modelo 100 del ejercicio, que fijan dónde se
 * redondea. Los preceptos de cada operación están en `fundamentos.ts`.
 */
export interface NormativaCuotaGeneral {
  readonly ejercicio: AnioFiscal
  readonly residencia: Residencia
  readonly devengo: FechaCivil
  /** Identidad (SHA-256 canónico) del catálogo del que salen las escalas. */
  readonly catalogo: Sha256
  readonly cierre: Cierre
  readonly escalas: PorGravamen<EscalaGeneralResuelta>
  /**
   * Gravamen complementario estatal de la DA 35.ª.1.a (2012-2014): adición
   * del catálogo a la escala estatal, con casillas propias en el modelo.
   */
  readonly complemento: Rama | null
  readonly modelo: ModeloCuotaGeneral
}

/**
 * El catálogo cubre la escala general, pero lo que devuelve no basta para
 * consignar una casilla: una lectura sin adjudicación aprobada, un anclaje
 * indeterminado o una base sin segmento en la rama aplicable, una rama
 * condicionada a una magnitud que este módulo no recibe o adiciones que no
 * casan con el modelo del ejercicio. `casilla` es la primera casilla que no
 * se puede consignar; ninguna de las que dependen de ella se calcula.
 */
export class EscalaGeneralNoDeterminada extends Schema.TaggedErrorClass<EscalaGeneralNoDeterminada>()(
  "EscalaGeneralNoDeterminada",
  {
    residencia: Residencia,
    gravamen: Gravamen,
    devengo: FechaCivil,
    motivo: Schema.Literals([
      "AdjudicacionPendiente",
      "AnclajeIndeterminado",
      "BaseSinSegmento",
      "Condicionada",
      "AdicionesNoPrevistas",
    ]),
    aplicaciones: Schema.Array(Schema.String),
    casilla: Schema.NullOr(Schema.String),
    detalle: Schema.String,
  }
) {}

export const aplicacionDe = (rama: Rama) =>
  rama._tag === "Aplicable"
    ? rama.regla.aplicacion.id
    : rama.lectura.aplicacion.id

const tieneModelo = (ejercicio: number): ejercicio is AnioFiscal =>
  Object.hasOwn(MODELO_CUOTA_GENERAL, ejercicio)

export interface ConsultaNormativaCuotaGeneral {
  readonly residencia: Residencia
  /** 31 de diciembre o fecha de fallecimiento; el ejercicio es su año. */
  readonly devengo: FechaCivil
}

const resolverGravamen = Effect.fn("NormativaCuotaGeneral.resolverGravamen")(
  function* (
    catalogo: ServicioCatalogoNormativo,
    { residencia, devengo }: ConsultaNormativaCuotaGeneral,
    gravamen: Gravamen
  ) {
    const resolucion: Resolucion = yield* catalogo.consultar({
      residencia,
      gravamen,
      componente: "escala-general",
      devengo,
    })
    if (resolucion._tag === "Determinada") {
      const escala: EscalaGeneralResuelta = {
        _tag: "Determinada",
        rama: resolucion.rama,
      }
      return {
        escala,
        adiciones: resolucion.adiciones,
        cierre: resolucion.cierre,
      }
    }
    if (resolucion.magnitud !== "base-liquidable-general") {
      return yield* new EscalaGeneralNoDeterminada({
        residencia,
        gravamen,
        devengo,
        motivo: "Condicionada",
        aplicaciones: [resolucion.hasta, resolucion.superiorA].map(
          aplicacionDe
        ),
        casilla: null,
        detalle: `La rama depende de «${resolucion.magnitud}», que la cuota general no recibe.`,
      })
    }
    const escala: EscalaGeneralResuelta = {
      _tag: "PorBaseLiquidableGeneral",
      limite: resolucion.limite,
      hasta: resolucion.hasta,
      superiorA: resolucion.superiorA,
    }
    return {
      escala,
      adiciones: resolucion.adiciones,
      cierre: resolucion.cierre,
    }
  }
)

/**
 * Resuelve en el catálogo C1 las escalas generales estatal y autonómica de
 * una residencia y un devengo y las une al modelo del ejercicio. Falla en
 * cerrado: sin aplicación en el catálogo (`SinCobertura`, también para un
 * devengo por fallecimiento anterior a la única redacción catalogada) o con
 * adiciones que no casan con las casillas del modelo
 * (`EscalaGeneralNoDeterminada`). Nunca recurre a otro ejercicio, otra
 * residencia ni una tabla propia.
 */
export const resolverNormativaCuotaGeneral = Effect.fn(
  "NormativaCuotaGeneral.resolver"
)(function* (consulta: ConsultaNormativaCuotaGeneral) {
  const ejercicio = ejercicioDe(consulta.devengo)
  if (!tieneModelo(ejercicio)) {
    return yield* new SinCobertura({
      ...consulta,
      gravamen: "estatal",
      componente: "escala-general",
    })
  }
  const catalogo = yield* CatalogoNormativo
  const estatal = yield* resolverGravamen(catalogo, consulta, "estatal")
  const autonomico = yield* resolverGravamen(catalogo, consulta, "autonomico")
  const modelo = MODELO_CUOTA_GENERAL[ejercicio]
  const conComplemento =
    modelo._tag === "ModeloPublicado" && modelo.casillas.complemento !== null
  const [complemento, ...otras] = estatal.adiciones

  const adicionesNoPrevistas = (
    gravamen: Gravamen,
    adiciones: ReadonlyArray<Rama>
  ) =>
    new EscalaGeneralNoDeterminada({
      ...consulta,
      gravamen,
      motivo: "AdicionesNoPrevistas",
      aplicaciones: adiciones.map(aplicacionDe),
      casilla: null,
      detalle: conComplemento
        ? "El modelo del ejercicio consigna un único gravamen complementario estatal."
        : "El modelo del ejercicio no consigna adiciones a la escala general.",
    })
  if (autonomico.adiciones.length > 0) {
    return yield* adicionesNoPrevistas("autonomico", autonomico.adiciones)
  }
  if (
    conComplemento
      ? complemento === undefined || otras.length > 0
      : complemento !== undefined
  ) {
    return yield* adicionesNoPrevistas("estatal", estatal.adiciones)
  }

  const normativa: NormativaCuotaGeneral = {
    ejercicio,
    residencia: consulta.residencia,
    devengo: consulta.devengo,
    catalogo: catalogo.identidad,
    cierre: estatal.cierre,
    escalas: { estatal: estatal.escala, autonomico: autonomico.escala },
    complemento: complemento ?? null,
    modelo,
  }
  return normativa
})
