import Decimal from "decimal.js"
import { Effect } from "effect"

import type { Rama, ReglaAplicada } from "../../../catalogo/consulta"
import { cuotaEscala } from "../../../catalogo/escala"
import type { Gravamen, ReglaEscala } from "../../../catalogo/esquema"
import { centimosAEuros } from "../../dinero/importe-monetario"
import type { Desempate } from "../trabajo/traza-normativa"
import {
  cuantizarCasilla,
  type ImporteCasilla,
  type ImporteCasillaCuantizado,
} from "../cuotas/casilla-modelo-100"
import type { EscalaSeparadaAnualidades } from "./anualidades-alimentos"
import {
  complementoEstatal,
  CUOTA_GENERAL_AUTONOMICA,
  cuotaGeneralEstatal,
  type FundamentoNormativo,
  MINIMO_EN_BASE_GENERAL,
} from "./fundamentos"
import type {
  CasillasCuotaGeneral,
  PaginasModelo,
  PorGravamen,
} from "./modelo-cuota-general"
import {
  aplicacionDe,
  EscalaGeneralNoDeterminada,
  type EscalaGeneralResuelta,
  type NormativaCuotaGeneral,
} from "./normativa-cuota-general"
import type { IdPaso, PasoCalculo, ReferenciaModelo } from "./paso"

export interface HechosCuotaGeneral {
  /**
   * Base liquidable general sometida a gravamen, en céntimos (casilla 0505
   * desde 2018). Puede ser cero o negativa.
   */
  readonly baseLiquidableGeneralCentimos: number
  /** Mínimo personal y familiar de cada gravamen (0519 y 0520). */
  readonly minimoPersonalYFamiliarCentimos: PorGravamen<number>
  /**
   * Anualidades por alimentos a los hijos gravadas con escala separada
   * (arts. 64 y 75); null si no hay o si la ley no la aplica. Su importe es
   * inferior a la base (lo garantiza `regimenAnualidades`).
   */
  readonly anualidades: EscalaSeparadaAnualidades | null
}

/** Rama aprobada del catálogo que grava la base y el mínimo de un gravamen. */
export interface EscalaSeleccionada {
  readonly escala: ReglaAplicada
  /** Por qué se eligió la rama cuando la celda tiene dos; null si una. */
  readonly seleccion: string | null
}

/**
 * Casilla que consigna una escala aplicada a la base de otra casilla. Con
 * escala separada de anualidades, la casilla de la base suma dos
 * aplicaciones (`AnualidadesGravamen`) y `segmento` es el del resto de la
 * base.
 */
export interface CasillaEscala extends ImporteCasillaCuantizado {
  readonly escala: ReglaAplicada
  readonly base: ImporteCasilla
  /** Índice del segmento de la regla que contiene la base. */
  readonly segmento: number
}

/** Escala aplicada a una base que el modelo no consigna por separado. */
export interface AplicacionEscala {
  readonly baseCentimos: number
  /** Sin redondear: el céntimo lo fija la casilla que suma las dos. */
  readonly exacto: Decimal
  readonly segmento: number
}

/** Las dos aplicaciones de una escala separada (arts. 64 y 75). */
export interface EscalaSeparada {
  readonly sobreResto: AplicacionEscala
  readonly sobreAnualidades: AplicacionEscala
}

/** Escala separada de las anualidades por alimentos en un gravamen. */
export interface AnualidadesGravamen extends EscalaSeparada {
  /**
   * Parte de la base general correspondiente al mínimo incrementado en
   * 1.600 o 1.980 €, que la escala del mínimo grava en lugar de la del art.
   * 56.2. No tiene casilla.
   */
  readonly minimoIncrementado: ImporteCasilla
  /** La misma separación con la escala complementaria (estatal, 2012-2014). */
  readonly complemento: EscalaSeparada | null
}

export interface ComplementoEstatal {
  readonly escala: ReglaAplicada
  readonly sobreBase: CasillaEscala
  readonly sobreMinimo: CasillaEscala
  readonly cuota: ImporteCasilla
}

export interface CuotaGeneralGravamen {
  readonly gravamen: Gravamen
  readonly escala: EscalaSeleccionada
  readonly minimo: ImporteCasilla
  /** Parte del mínimo que forma parte de la base general (art. 56.2). */
  readonly minimoEnBaseGeneral: ImporteCasilla
  readonly escalaSobreBase: CasillaEscala
  readonly escalaSobreMinimo: CasillaEscala
  /** Gravamen complementario de la DA 35.ª: solo estatal, 2012-2014. */
  readonly complemento: ComplementoEstatal | null
  /** Escala separada de los arts. 64 y 75; null sin ella. */
  readonly anualidades: AnualidadesGravamen | null
  /** Cuota correspondiente a la base liquidable general. */
  readonly cuota: ImporteCasilla
}

export interface CuotaGeneral {
  readonly normativa: NormativaCuotaGeneral
  readonly baseLiquidableGeneral: ImporteCasilla
  readonly estatal: CuotaGeneralGravamen
  readonly autonomico: CuotaGeneralGravamen
  /** Traza en el orden del modelo, desde la base hasta las dos cuotas. */
  readonly pasos: ReadonlyArray<PasoCalculo>
}

const euros = (centimos: number) => centimosAEuros(centimos).toFixed(2)

/**
 * Rama de una celda: la única o, si dos reglas parten la base liquidable
 * general, la que corresponde a la base del caso. La base igual al límite
 * queda en `hasta`.
 */
const seleccionar = (
  escala: EscalaGeneralResuelta,
  baseCentimos: number
): { readonly rama: Rama; readonly seleccion: string | null } => {
  if (escala._tag === "Determinada") {
    return { rama: escala.rama, seleccion: null }
  }
  const hasta = centimosAEuros(baseCentimos).lte(escala.limite)
  return {
    rama: hasta ? escala.hasta : escala.superiorA,
    seleccion: `Base liquidable general de ${euros(baseCentimos)} € ${hasta ? "≤" : ">"} ${new Decimal(escala.limite).toFixed(2)} €`,
  }
}

const ETIQUETA: PorGravamen<string> = {
  estatal: "estatal",
  autonomico: "autonómica",
}

/**
 * Cuota estatal y autonómica de la base liquidable general de un ejercicio
 * 2012-2026, casilla a casilla del Modelo 100, con las escalas del catálogo
 * C1.
 *
 * Cada gravamen aplica su escala a la base sometida a gravamen y le resta la
 * misma escala aplicada a la parte del mínimo que forma parte de la base
 * general, `mín(base, mínimo)` o cero si la base no es positiva (arts. 56.2,
 * 63.1 y 74.1). En 2012-2014 la cuota estatal suma el gravamen complementario
 * de la DA 35.ª, calculado del mismo modo. Cada aplicación de escala se
 * consigna al céntimo en su casilla y las cuotas restan y suman esos
 * céntimos, como ordena el modelo.
 *
 * Con anualidades por alimentos a los hijos (arts. 64 y 75; DA 35.ª.1.a en
 * 2012-2014), cada escala se aplica por separado a las anualidades y al resto
 * de la base, y la casilla de la base consigna al céntimo la suma de las dos
 * aplicaciones; la casilla del mínimo grava `mín(base, mínimo + incremento)`
 * y cada cuota no baja de cero. La parte del mínimo del art. 56.2 no cambia:
 * es la que pasa a la base del ahorro.
 *
 * Falla en cerrado con `EscalaGeneralNoDeterminada` si la rama aplicable está
 * pendiente de adjudicación o si una base cae en un segmento sin anclaje: la
 * casilla afectada no se consigna y ninguna suma o resta que dependa de ella
 * llega a calcularse.
 */
export const calcularCuotaGeneral = Effect.fn("CuotaGeneral.calcular")(
  function* (
    normativa: NormativaCuotaGeneral,
    hechos: HechosCuotaGeneral,
    desempate: Desempate = "mitadArriba"
  ) {
    const { ejercicio, modelo, residencia, devengo } = normativa
    const { anualidades } = hechos
    const casilla = (
      elegir: (casillas: CasillasCuotaGeneral) => string | null
    ) => (modelo._tag === "ModeloPublicado" ? elegir(modelo.casillas) : null)
    const pagina = (
      elegir: (paginas: PaginasModelo) => number
    ): ReferenciaModelo | null =>
      modelo._tag === "ModeloPublicado"
        ? {
            boe: modelo.boe,
            url: modelo.url,
            sha256: modelo.sha256,
            pagina: elegir(modelo.paginas),
          }
        : null
    const enGravamen = pagina((p) => p.gravamen)
    const enMinimo = pagina((p) => p.minimo)
    const ref = (numero: string | null, nombre: string) =>
      numero === null ? nombre : `[${numero}]`

    const base: ImporteCasilla = {
      casilla: casilla((c) => c.baseLiquidableGeneral),
      centimos: hechos.baseLiquidableGeneralCentimos,
    }
    const refBase = ref(base.casilla, "base liquidable general")
    const pasos: Array<PasoCalculo> = [
      {
        id: "base-liquidable-general",
        gravamen: null,
        descripcion: "Base liquidable general sometida a gravamen",
        casilla: base.casilla,
        centimos: base.centimos,
        exacto: null,
        empateMedioCentimo: false,
        operacion: "Dato del caso",
        fuente: { _tag: "Hecho" },
        modelo: enMinimo,
      },
    ]
    const importeAnualidades: ImporteCasilla | null =
      anualidades === null
        ? null
        : {
            casilla: casilla((c) => c.anualidades),
            centimos: anualidades.importeCentimos,
          }
    if (importeAnualidades !== null) {
      pasos.push({
        id: "anualidades",
        gravamen: null,
        descripcion:
          "Anualidades por alimentos a favor de los hijos satisfechas por decisión judicial",
        casilla: importeAnualidades.casilla,
        centimos: importeAnualidades.centimos,
        exacto: null,
        empateMedioCentimo: false,
        operacion: "Dato del caso",
        fuente: { _tag: "Hecho" },
        modelo: pagina((p) => p.anualidades),
      })
    }

    const noDeterminada = (
      gravamen: Gravamen,
      motivo: EscalaGeneralNoDeterminada["motivo"],
      aplicacion: string,
      numero: string | null,
      detalle: string
    ) =>
      new EscalaGeneralNoDeterminada({
        residencia,
        gravamen,
        devengo,
        motivo,
        aplicaciones: [aplicacion],
        casilla: numero,
        detalle,
      })

    // Una lectura sin adjudicación aprobada no puede consignar ninguna
    // casilla: falla en la primera que la usaría.
    const aprobada = (
      gravamen: Gravamen,
      escala: EscalaGeneralResuelta,
      numero: string | null
    ): Effect.Effect<EscalaSeleccionada, EscalaGeneralNoDeterminada> => {
      const { rama, seleccion } = seleccionar(escala, base.centimos)
      return rama._tag === "Aplicable"
        ? Effect.succeed({ escala: rama.regla, seleccion })
        : Effect.fail(
            noDeterminada(
              gravamen,
              "AdjudicacionPendiente",
              aplicacionDe(rama),
              numero,
              rama.lectura.aplicacion.adjudicacion.fundamento
            )
          )
    }

    /** Escala aplicada a una base, sin consignar; `numero` es la casilla que la usa. */
    const aplicar = (
      gravamen: Gravamen,
      { escala }: EscalaSeleccionada,
      numero: string | null,
      baseCentimos: number
    ): Effect.Effect<
      { readonly regla: ReglaEscala } & AplicacionEscala,
      EscalaGeneralNoDeterminada
    > => {
      // El compilador del catálogo rechaza (ReglaIncompatible) una escala
      // general cuya regla no sea una escala.
      const regla = escala.regla as ReglaEscala
      const cuota = cuotaEscala(regla, centimosAEuros(baseCentimos))
      if (cuota._tag === "AnclajeIndeterminado") {
        return Effect.fail(
          noDeterminada(
            gravamen,
            "AnclajeIndeterminado",
            escala.aplicacion.id,
            numero,
            `Segmento ${cuota.segmento + 1} de ${regla.id} («${cuota.literal}»): ${cuota.motivo}`
          )
        )
      }
      if (cuota._tag === "BaseSinSegmento") {
        return Effect.fail(
          noDeterminada(
            gravamen,
            "BaseSinSegmento",
            escala.aplicacion.id,
            numero,
            `${regla.id} no tiene segmento para ${cuota.base.toFixed()} €.`
          )
        )
      }
      return Effect.succeed({
        regla,
        baseCentimos,
        exacto: cuota.valor,
        segmento: cuota.segmento,
      })
    }

    const consignar = Effect.fnUntraced(function* (
      id: IdPaso,
      gravamen: Gravamen,
      descripcion: string,
      numero: string | null,
      seleccionada: EscalaSeleccionada,
      baseEscala: ImporteCasilla
    ) {
      const { escala, seleccion } = seleccionada
      const { regla, exacto, segmento } = yield* aplicar(
        gravamen,
        seleccionada,
        numero,
        baseEscala.centimos
      )
      const consignada: CasillaEscala = {
        ...cuantizarCasilla(numero, exacto, desempate),
        escala,
        base: baseEscala,
        segmento,
      }
      pasos.push({
        id,
        gravamen,
        descripcion,
        casilla: numero,
        centimos: consignada.centimos,
        exacto: consignada.exacto,
        empateMedioCentimo: consignada.empateMedioCentimo,
        operacion: `Escala ${regla.id}, segmento ${segmento + 1}, sobre ${ref(baseEscala.casilla, euros(baseEscala.centimos))}`,
        fuente: { _tag: "Escala", escala, segmento, seleccion },
        modelo: enGravamen,
      })
      return consignada
    })

    /**
     * Escala separada de los arts. 64 y 75: aplica la escala al resto de la
     * base y a las anualidades sin redondear y consigna su suma al céntimo
     * en la casilla de la base.
     */
    const consignarSeparada = Effect.fnUntraced(function* (
      ids: {
        readonly resto: IdPaso
        readonly anualidades: IdPaso
        readonly casilla: IdPaso
      },
      gravamen: Gravamen,
      nombre: string,
      numero: string | null,
      seleccionada: EscalaSeleccionada,
      separada: ImporteCasilla,
      fundamento: FundamentoNormativo
    ) {
      const { escala, seleccion } = seleccionada
      const refAnualidades = ref(separada.casilla, euros(separada.centimos))
      const intermedio = (
        id: IdPaso,
        descripcion: string,
        {
          regla,
          exacto,
          segmento,
        }: { readonly regla: ReglaEscala } & AplicacionEscala,
        sobre: string
      ) =>
        pasos.push({
          id,
          gravamen,
          descripcion,
          casilla: null,
          centimos: null,
          exacto,
          empateMedioCentimo: false,
          operacion: `Escala ${regla.id}, segmento ${segmento + 1}, sobre ${sobre}`,
          fuente: { _tag: "Escala", escala, segmento, seleccion },
          modelo: null,
        })
      const sobreResto = yield* aplicar(
        gravamen,
        seleccionada,
        numero,
        base.centimos - separada.centimos
      )
      intermedio(
        ids.resto,
        `${nombre} aplicada al resto de la base liquidable general`,
        sobreResto,
        `${refBase} − ${refAnualidades} = ${euros(sobreResto.baseCentimos)}`
      )
      const sobreAnualidades = yield* aplicar(
        gravamen,
        seleccionada,
        numero,
        separada.centimos
      )
      intermedio(
        ids.anualidades,
        `${nombre} aplicada a las anualidades por alimentos`,
        sobreAnualidades,
        refAnualidades
      )
      const consignada: CasillaEscala = {
        ...cuantizarCasilla(
          numero,
          sobreResto.exacto.plus(sobreAnualidades.exacto),
          desempate
        ),
        escala,
        base,
        segmento: sobreResto.segmento,
      }
      pasos.push({
        id: ids.casilla,
        gravamen,
        descripcion: `${nombre} aplicada separadamente a las anualidades y al resto de la base liquidable general`,
        casilla: numero,
        centimos: consignada.centimos,
        exacto: consignada.exacto,
        empateMedioCentimo: consignada.empateMedioCentimo,
        operacion: `${sobreResto.exacto.toFixed()} + ${sobreAnualidades.exacto.toFixed()}`,
        fuente: { _tag: "Precepto", fundamento },
        modelo: enGravamen,
      })
      const separacion: EscalaSeparada = {
        sobreResto: {
          baseCentimos: sobreResto.baseCentimos,
          exacto: sobreResto.exacto,
          segmento: sobreResto.segmento,
        },
        sobreAnualidades: {
          baseCentimos: sobreAnualidades.baseCentimos,
          exacto: sobreAnualidades.exacto,
          segmento: sobreAnualidades.segmento,
        },
      }
      return { consignada, separacion }
    })

    const operar = (
      id: IdPaso,
      gravamen: Gravamen,
      descripcion: string,
      numero: string | null,
      centimos: number,
      operacion: string,
      fundamento: FundamentoNormativo,
      modeloPaso: ReferenciaModelo | null = enGravamen
    ): ImporteCasilla => {
      pasos.push({
        id,
        gravamen,
        descripcion,
        casilla: numero,
        centimos,
        exacto: null,
        empateMedioCentimo: false,
        operacion,
        fuente: { _tag: "Precepto", fundamento },
        modelo: modeloPaso,
      })
      return { casilla: numero, centimos }
    }

    // Sin anualidades la resta no puede ser negativa; con ellas, los arts.
    // 64 y 75 y la DA 35.ª.1.a la limitan a cero.
    const cuotaDe = (
      sobreBase: ImporteCasilla,
      sobreMinimo: ImporteCasilla,
      nombre: string
    ) => {
      const resta = `${ref(sobreBase.casilla, `${nombre} sobre la base`)} − ${ref(sobreMinimo.casilla, `${nombre} sobre el mínimo`)}`
      return anualidades === null
        ? {
            centimos: sobreBase.centimos - sobreMinimo.centimos,
            operacion: resta,
          }
        : {
            centimos: Math.max(0, sobreBase.centimos - sobreMinimo.centimos),
            operacion: `máx(0, ${resta})`,
          }
    }

    const parte = Effect.fnUntraced(function* (gravamen: Gravamen) {
      const etiqueta = ETIQUETA[gravamen]
      const minimo: ImporteCasilla = {
        casilla: casilla((c) => c.minimo[gravamen]),
        centimos: hechos.minimoPersonalYFamiliarCentimos[gravamen],
      }
      pasos.push({
        id: "minimo",
        gravamen,
        descripcion: `Mínimo personal y familiar, parte ${etiqueta}`,
        casilla: minimo.casilla,
        centimos: minimo.centimos,
        exacto: null,
        empateMedioCentimo: false,
        operacion: "Dato del caso",
        fuente: { _tag: "Hecho" },
        modelo: enMinimo,
      })
      const refMinimo = ref(minimo.casilla, `mínimo ${etiqueta}`)
      const minimoEnBaseGeneral = operar(
        "minimo-en-base-general",
        gravamen,
        `Mínimo personal y familiar que forma parte de la base liquidable general, gravamen ${etiqueta}`,
        casilla((c) => c.minimoEnBaseGeneral[gravamen]),
        base.centimos > 0 ? Math.min(base.centimos, minimo.centimos) : 0,
        `mín(${refBase}, ${refMinimo}); 0 si ${refBase} ≤ 0`,
        MINIMO_EN_BASE_GENERAL,
        enMinimo
      )
      // Arts. 64 y 75: la base es positiva porque supera a las anualidades.
      const minimoIncrementado =
        anualidades === null
          ? null
          : operar(
              "minimo-incrementado-en-base-general",
              gravamen,
              `Parte de la base liquidable general correspondiente al mínimo ${etiqueta} incrementado en ${euros(anualidades.incrementoMinimoCentimos)} €`,
              null,
              Math.min(
                base.centimos,
                minimo.centimos + anualidades.incrementoMinimoCentimos
              ),
              `mín(${refBase}, ${refMinimo} + ${euros(anualidades.incrementoMinimoCentimos)})`,
              anualidades.fundamentos[gravamen],
              null
            )
      const baseGravada: ImporteCasilla = {
        casilla: base.casilla,
        centimos: Math.max(0, base.centimos),
      }
      const casillaSobreBase = casilla((c) => c.escalaSobreBase[gravamen])
      const escala = yield* aprobada(
        gravamen,
        normativa.escalas[gravamen],
        casillaSobreBase
      )
      const sobreBase =
        importeAnualidades === null || anualidades === null
          ? {
              consignada: yield* consignar(
                "escala-sobre-base",
                gravamen,
                `Escala ${etiqueta} aplicada a la base liquidable general`,
                casillaSobreBase,
                escala,
                baseGravada
              ),
              separacion: null,
            }
          : yield* consignarSeparada(
              {
                resto: "escala-sobre-resto-base",
                anualidades: "escala-sobre-anualidades",
                casilla: "escala-sobre-base",
              },
              gravamen,
              `Escala ${etiqueta}`,
              casillaSobreBase,
              escala,
              importeAnualidades,
              anualidades.fundamentos[gravamen]
            )
      const escalaSobreBase = sobreBase.consignada
      const escalaSobreMinimo = yield* consignar(
        "escala-sobre-minimo",
        gravamen,
        minimoIncrementado === null
          ? `Escala ${etiqueta} aplicada a la parte del mínimo en la base general`
          : `Escala ${etiqueta} aplicada a la parte de la base general correspondiente al mínimo incrementado`,
        casilla((c) => c.escalaSobreMinimo[gravamen]),
        escala,
        minimoIncrementado ?? minimoEnBaseGeneral
      )
      const fundamentoEscala =
        anualidades !== null
          ? anualidades.fundamentos[gravamen]
          : gravamen === "estatal"
            ? cuotaGeneralEstatal(ejercicio)
            : CUOTA_GENERAL_AUTONOMICA
      const comun = {
        gravamen,
        escala,
        minimo,
        minimoEnBaseGeneral,
        escalaSobreBase,
        escalaSobreMinimo,
      }
      const anualidadesGravamen = (
        complemento: EscalaSeparada | null
      ): AnualidadesGravamen | null =>
        minimoIncrementado === null || sobreBase.separacion === null
          ? null
          : { ...sobreBase.separacion, minimoIncrementado, complemento }

      if (gravamen === "autonomico" || normativa.complemento === null) {
        const cuota = cuotaDe(escalaSobreBase, escalaSobreMinimo, "escala")
        const cuotaParte: CuotaGeneralGravamen = {
          ...comun,
          complemento: null,
          anualidades: anualidadesGravamen(null),
          cuota: operar(
            "cuota-general",
            gravamen,
            `Cuota ${etiqueta} correspondiente a la base liquidable general`,
            casilla((c) => c.cuotaGeneral[gravamen]),
            cuota.centimos,
            cuota.operacion,
            fundamentoEscala
          ),
        }
        return cuotaParte
      }

      const fundamentoComplemento = complementoEstatal(ejercicio)
      const casillaComplemento = casilla(
        (c) => c.complemento?.sobreBase ?? null
      )
      const complemento = yield* aprobada(
        gravamen,
        { _tag: "Determinada", rama: normativa.complemento },
        casillaComplemento
      )
      const complementoBase =
        importeAnualidades === null
          ? {
              consignada: yield* consignar(
                "complemento-sobre-base",
                gravamen,
                "Escala complementaria aplicada a la base liquidable general",
                casillaComplemento,
                complemento,
                baseGravada
              ),
              separacion: null,
            }
          : yield* consignarSeparada(
              {
                resto: "complemento-sobre-resto-base",
                anualidades: "complemento-sobre-anualidades",
                casilla: "complemento-sobre-base",
              },
              gravamen,
              "Escala complementaria",
              casillaComplemento,
              complemento,
              importeAnualidades,
              fundamentoComplemento
            )
      const complementoSobreBase = complementoBase.consignada
      const complementoSobreMinimo = yield* consignar(
        "complemento-sobre-minimo",
        gravamen,
        minimoIncrementado === null
          ? "Escala complementaria aplicada a la parte del mínimo en la base general"
          : "Escala complementaria aplicada a la parte de la base general correspondiente al mínimo incrementado",
        casilla((c) => c.complemento?.sobreMinimo ?? null),
        complemento,
        minimoIncrementado ?? minimoEnBaseGeneral
      )
      const cuotaDeEscala = cuotaDe(
        escalaSobreBase,
        escalaSobreMinimo,
        "escala"
      )
      const cuotaEscala = operar(
        "cuota-escala-estatal",
        gravamen,
        "Cuota derivada de la escala general estatal",
        casilla((c) => c.cuotaEscalaEstatal),
        cuotaDeEscala.centimos,
        cuotaDeEscala.operacion,
        fundamentoEscala
      )
      const cuotaDeComplemento = cuotaDe(
        complementoSobreBase,
        complementoSobreMinimo,
        "complemento"
      )
      const cuotaComplemento = operar(
        "cuota-complemento",
        gravamen,
        "Cuota derivada de la escala complementaria",
        casilla((c) => c.complemento?.cuota ?? null),
        cuotaDeComplemento.centimos,
        cuotaDeComplemento.operacion,
        fundamentoComplemento
      )
      const cuotaParte: CuotaGeneralGravamen = {
        ...comun,
        complemento: {
          escala: complemento.escala,
          sobreBase: complementoSobreBase,
          sobreMinimo: complementoSobreMinimo,
          cuota: cuotaComplemento,
        },
        anualidades: anualidadesGravamen(complementoBase.separacion),
        cuota: operar(
          "cuota-general",
          gravamen,
          "Cuota estatal correspondiente a la base liquidable general",
          casilla((c) => c.cuotaGeneral.estatal),
          cuotaEscala.centimos + cuotaComplemento.centimos,
          `${ref(cuotaEscala.casilla, "cuota de la escala")} + ${ref(cuotaComplemento.casilla, "cuota complementaria")}`,
          fundamentoComplemento
        ),
      }
      return cuotaParte
    })

    const estatal = yield* parte("estatal")
    const autonomico = yield* parte("autonomico")
    const cuotaGeneral: CuotaGeneral = {
      normativa,
      baseLiquidableGeneral: base,
      estatal,
      autonomico,
      pasos,
    }
    return cuotaGeneral
  }
)

/** Pasos cuyo céntimo decide la regla de desempate, no la aritmética. */
export const empatesDeMedioCentimo = (
  pasos: ReadonlyArray<PasoCalculo>
): ReadonlyArray<PasoCalculo> => pasos.filter((paso) => paso.empateMedioCentimo)
