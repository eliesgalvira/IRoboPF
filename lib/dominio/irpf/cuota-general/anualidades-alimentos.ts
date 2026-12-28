import { euros } from "../trabajo/traza-normativa"
import {
  anualidadesAlimentosHijos,
  type FundamentoNormativo,
} from "./fundamentos"
import type { PorGravamen } from "./modelo-cuota-general"

/** Período civil cerrado [desde, hasta] en formato «AAAA-MM-DD». */
export interface PeriodoCivil {
  readonly desde: string
  readonly hasta: string
}

/** Período de anualidad por alimentos con el importe atribuible en céntimos. */
export interface PeriodoAnualidad extends PeriodoCivil {
  readonly importeCentimos: number
}

/**
 * Atribución por hijo de las anualidades por alimentos satisfechas en el
 * ejercicio. Permite acreditar la aplicación sucesiva (sin solapamiento) del
 * mínimo por descendientes y de la escala separada de los arts. 64 y 75 en
 * custodia compartida conforme a la STS 1054/2026, de 23 de septiembre
 * (ECLI:ES:TS:2026:3993, rec. 2595/2025, FJ 6.º), que supera el criterio de
 * incompatibilidad absoluta del TEAC (RG 00/10590/2022, de 29 de mayo de 2023).
 */
export interface AtribucionAnualidadHijo {
  /** Si el hijo da derecho al contribuyente al mínimo por descendientes (art. 58). */
  readonly conDerechoAlMinimo: boolean
  /**
   * Si existe decisión judicial (o convenio regulador / art. 7.k desde el
   * 3 de abril de 2025). Sin obligación judicial los arts. 64 y 75 no aplican.
   */
  readonly obligacionJudicial: boolean
  /**
   * Períodos efectivos de convivencia del contribuyente con este hijo durante
   * el período impositivo. Requerido cuando `conDerechoAlMinimo` es `true`.
   */
  readonly periodosConvivencia?: ReadonlyArray<PeriodoCivil>
  /**
   * Períodos e importes de anualidades atribuibles a este hijo fuera de los
   * períodos de convivencia efectiva (aplicación sucesiva, sin solapamiento).
   */
  readonly periodosAnualidad?: ReadonlyArray<PeriodoAnualidad>
  /** Importe total imputado a este hijo cuando no da derecho al mínimo. */
  readonly importeCentimos?: number
}

export type MotivoNoAplicableAnualidades =
  | "ImporteNoInferiorABaseLiquidableGeneral"
  | "SinImporteComputable"

export type MotivoNoDeterminadoAnualidades =
  | "SinCalendarioEfectivo"
  | "SolapamientoTemporal"
  | "RegimenAnterior2015"
  | "SinDesglosePorHijo"

/**
 * Cómo gravan la base general las anualidades por alimentos que el
 * contribuyente satisface a sus hijos por decisión judicial (arts. 64 y 75;
 * en 2012-2014 también la DA 35.ª.1.a para el gravamen complementario).
 *
 * - `EscalaSeparada`: cada escala se aplica por separado a las anualidades y
 *   al resto de la base liquidable general, y la suma se minora en la escala
 *   aplicada a la parte de la base general que corresponde al mínimo personal
 *   y familiar incrementado, sin bajar de cero.
 * - `NoAplicable`: la ley excluye el régimen y la cuota general es la
 *   ordinaria; las anualidades no reducen la base (art. 55 las excluye).
 * - `NoDeterminado`: la ley y los hechos no fijan si se aplica ni a qué
 *   parte del importe.
 */
export type RegimenAnualidades =
  | {
      readonly _tag: "EscalaSeparada"
      readonly importeCentimos: number
      /** 1.600 € hasta 2014; 1.980 € desde la Ley 26/2014. */
      readonly incrementoMinimoCentimos: number
      /**
       * `SucesivaCustodiaCompartida` cuando al menos un hijo con derecho al
       * mínimo acredita aplicación sucesiva sin solapamiento (STS 1054/2026);
       * `SinDerechoAlMinimo` en el resto de supuestos.
       */
      readonly modalidad: "SinDerechoAlMinimo" | "SucesivaCustodiaCompartida"
      readonly fundamentos: PorGravamen<FundamentoNormativo>
    }
  | {
      readonly _tag: "NoAplicable"
      readonly motivo: MotivoNoAplicableAnualidades
      readonly importeCentimos: number
      readonly detalle: string
      readonly fundamentos: PorGravamen<FundamentoNormativo>
    }
  | {
      readonly _tag: "NoDeterminado"
      readonly motivo: MotivoNoDeterminadoAnualidades
      readonly importeCentimos: number
      readonly detalle: string
      readonly fundamentos: PorGravamen<FundamentoNormativo>
    }

export type EscalaSeparadaAnualidades = Extract<
  RegimenAnualidades,
  { readonly _tag: "EscalaSeparada" }
>

export interface ConsultaRegimenAnualidades {
  /** Fecha de devengo, «AAAA-MM-DD». */
  readonly devengo: string
  readonly importeCentimos: number
  readonly baseLiquidableGeneralCentimos: number
  /**
   * Por cada hijo que percibe las anualidades, si da derecho al contribuyente
   * al mínimo por descendientes del art. 58.
   */
  readonly perceptoresConDerechoAlMinimo: ReadonlyArray<boolean>
  /**
   * Atribución detallada por hijo (obligación judicial, convivencia efectiva y
   * períodos de anualidades sin solapamiento). Si se omite, se aplica el
   * análisis agregado sobre `perceptoresConDerechoAlMinimo`.
   */
  readonly atribucionPorHijo?: ReadonlyArray<AtribucionAnualidadHijo>
}

/**
 * La Ley 26/2014 (art. primero, apartados cuarenta y cincuenta, para los
 * arts. 64 y 75) rige desde el 1 de enero de 2015.
 */
const LEY_26_2014 = "2015-01-01"

const FECHA_ISO = /^(\d{4})-(\d{2})-(\d{2})$/

const esBisiesto = (anio: number) =>
  (anio % 4 === 0 && anio % 100 !== 0) || anio % 400 === 0

const diasDelMes = (anio: number, mes: number): number => {
  switch (mes) {
    case 2:
      return esBisiesto(anio) ? 29 : 28
    case 4:
    case 6:
    case 9:
    case 11:
      return 30
    default:
      return 31
  }
}

export const esFechaCivilValida = (fecha: string): boolean => {
  const m = FECHA_ISO.exec(fecha)
  if (m === null) return false
  const anio = Number(m[1])
  const mes = Number(m[2])
  const dia = Number(m[3])
  return mes >= 1 && mes <= 12 && dia >= 1 && dia <= diasDelMes(anio, mes)
}

/** Dos períodos cerrados [desde, hasta] se solapan si comparten al menos un día. */
export const periodosSeSolapan = (a: PeriodoCivil, b: PeriodoCivil): boolean =>
  a.desde <= b.hasta && b.desde <= a.hasta

const aDiaOrdinal = (fecha: string): number => {
  const m = FECHA_ISO.exec(fecha)
  if (m === null) return Number.NaN
  return Math.floor(
    Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000
  )
}

/** Número exacto de días civiles incluidos en una lista de períodos sin solapamiento. */
export const contarDiasPeriodos = (
  periodos: ReadonlyArray<PeriodoCivil>
): number => {
  let total = 0
  for (const p of periodos) {
    total += aDiaOrdinal(p.hasta) - aDiaOrdinal(p.desde) + 1
  }
  return total
}

const normalizarIntervalos = (
  periodos: ReadonlyArray<PeriodoCivil>
): ReadonlyArray<readonly [number, number]> => {
  const ordenados = periodos
    .map((p) => [aDiaOrdinal(p.desde), aDiaOrdinal(p.hasta)] as const)
    .toSorted((x, y) => x[0] - y[0] || x[1] - y[1])
  const fusionados: Array<readonly [number, number]> = []
  for (const [desde, hasta] of ordenados) {
    const ultimo = fusionados.at(-1)
    if (ultimo !== undefined && desde <= ultimo[1] + 1) {
      fusionados[fusionados.length - 1] = [
        ultimo[0],
        Math.max(ultimo[1], hasta),
      ]
    } else {
      fusionados.push([desde, hasta])
    }
  }
  return fusionados
}

/** Dos calendarios de convivencia son equivalentes si cubren exactamente los mismos días civiles. */
export const periodosEquivalentes = (
  a: ReadonlyArray<PeriodoCivil>,
  b: ReadonlyArray<PeriodoCivil>
): boolean => {
  const na = normalizarIntervalos(a)
  const nb = normalizarIntervalos(b)
  if (na.length !== nb.length) return false
  return na.every(
    (intervalo, i) => intervalo[0] === nb[i]![0] && intervalo[1] === nb[i]![1]
  )
}

/**
 * Comprueba que una lista de períodos contiene fechas civiles válidas dentro
 * de `[inicioPeriodo, devengo]`, con `desde <= hasta` y sin solapamiento entre sí.
 * Devuelve un mensaje descriptivo si hay contradicción, o `null` si es válida.
 */
export const validarPeriodosEnEjercicio = (
  periodos: ReadonlyArray<PeriodoCivil>,
  devengo: string,
  etiqueta: string
): string | null => {
  const inicio = `${devengo.slice(0, 4)}-01-01`
  for (const [i, p] of periodos.entries()) {
    if (!esFechaCivilValida(p.desde) || !esFechaCivilValida(p.hasta)) {
      return `${etiqueta}[${i}]: fecha inválida (${p.desde} a ${p.hasta}).`
    }
    if (p.desde > p.hasta) {
      return `${etiqueta}[${i}]: la fecha inicial (${p.desde}) es posterior a la final (${p.hasta}).`
    }
    if (p.desde < inicio || p.hasta > devengo) {
      return `${etiqueta}[${i}]: el período ${p.desde} a ${p.hasta} excede el período impositivo (${inicio} a ${devengo}).`
    }
  }
  for (let i = 0; i < periodos.length; i += 1) {
    for (let j = i + 1; j < periodos.length; j += 1) {
      if (periodosSeSolapan(periodos[i]!, periodos[j]!)) {
        return `${etiqueta}: solapamiento entre ${periodos[i]!.desde}..${periodos[i]!.hasta} y ${periodos[j]!.desde}..${periodos[j]!.hasta}.`
      }
    }
  }
  return null
}

/** Primer par de períodos solapados entre convivencia y anualidad, o `null`. */
export const buscarSolapamiento = (
  convivencia: ReadonlyArray<PeriodoCivil>,
  anualidades: ReadonlyArray<PeriodoCivil>
): readonly [PeriodoCivil, PeriodoCivil] | null => {
  for (const c of convivencia) {
    for (const a of anualidades) {
      if (periodosSeSolapan(c, a)) return [c, a]
    }
  }
  return null
}

/**
 * Incremento del mínimo en la minoración de la escala separada: 1.600 €
 * hasta 2014 (arts. 64 y 75 y DA 35.ª.1.a) y 1.980 € desde 2015. Es ley
 * estatal también para el gravamen autonómico: las comunidades solo pueden
 * variar las cuantías de los arts. 57 a 60 (Ley 22/2009, art. 46.1.a y 2.f),
 * y el catálogo C1 no trae ninguna variación.
 */
const incrementoMinimoCentimos = (devengo: string) =>
  devengo >= LEY_26_2014 ? 198_000 : 160_000

const CITA_STS_Y_TEAC =
  "STS 1054/2026, de 23 de septiembre, FJ 6.º (ECLI:ES:TS:2026:3993, rec. 2595/2025), que supera el criterio de incompatibilidad absoluta del TEAC, RG 00/10590/2022, de 29 de mayo de 2023"

const resolverConAtribucion = (
  devengo: string,
  importeTotalCentimos: number,
  baseLiquidableGeneralCentimos: number,
  atribucion: ReadonlyArray<AtribucionAnualidadHijo>,
  fundamentos: PorGravamen<FundamentoNormativo>
): RegimenAnualidades => {
  const importe = `${euros(importeTotalCentimos)} €`
  const conMinimo = atribucion.filter((h) => h.conDerechoAlMinimo)

  if (conMinimo.length > 0 && devengo < LEY_26_2014) {
    return {
      _tag: "NoDeterminado",
      motivo: "RegimenAnterior2015",
      importeCentimos: importeTotalCentimos,
      detalle: `Anualidades de ${importe} con hijos con derecho al mínimo: con devengo ${devengo}, la redacción de los arts. 64 y 75 anterior a la Ley 26/2014 no los excluye ni el art. 58 lo resuelve, y la exclusión solo rige desde el 1 de enero de 2015 (${CITA_STS_Y_TEAC}).`,
      fundamentos,
    }
  }

  let computableBigInt = 0n
  let hayCustodiaSucesiva = false

  for (const [indice, hijo] of atribucion.entries()) {
    if (!hijo.obligacionJudicial) continue

    if (hijo.conDerechoAlMinimo) {
      const convivencia = hijo.periodosConvivencia
      const periodosAnualidad = hijo.periodosAnualidad
      if (
        convivencia === undefined ||
        convivencia.length === 0 ||
        periodosAnualidad === undefined
      ) {
        return {
          _tag: "NoDeterminado",
          motivo: "SinCalendarioEfectivo",
          importeCentimos: importeTotalCentimos,
          detalle: `Anualidades de ${importe} (hijo ${indice} con derecho al mínimo): faltan los períodos de convivencia efectiva sin solapamiento y el importe judicial atribuible fuera de convivencia necesarios para la aplicación sucesiva (${CITA_STS_Y_TEAC}).`,
          fundamentos,
        }
      }
      const solape = buscarSolapamiento(convivencia, periodosAnualidad)
      if (solape !== null) {
        return {
          _tag: "NoDeterminado",
          motivo: "SolapamientoTemporal",
          importeCentimos: importeTotalCentimos,
          detalle: `Anualidades de ${importe} (hijo ${indice} con derecho al mínimo): el período de anualidad ${solape[1].desde}..${solape[1].hasta} se solapa con la convivencia efectiva ${solape[0].desde}..${solape[0].hasta}; la compatibilidad es sucesiva, nunca simultánea (${CITA_STS_Y_TEAC}).`,
          fundamentos,
        }
      }
      let subtotalHijo = 0n
      for (const p of periodosAnualidad) {
        subtotalHijo += BigInt(p.importeCentimos)
      }
      if (subtotalHijo > 0n) {
        hayCustodiaSucesiva = true
        computableBigInt += subtotalHijo
      }
    } else if (hijo.periodosAnualidad !== undefined) {
      for (const p of hijo.periodosAnualidad) {
        computableBigInt += BigInt(p.importeCentimos)
      }
    } else if (hijo.importeCentimos !== undefined) {
      computableBigInt += BigInt(hijo.importeCentimos)
    } else if (atribucion.length === 1) {
      computableBigInt += BigInt(importeTotalCentimos)
    } else {
      return {
        _tag: "NoDeterminado",
        motivo: "SinDesglosePorHijo",
        importeCentimos: importeTotalCentimos,
        detalle: `Anualidades de ${importe}: falta el importe atribuible al hijo ${indice} sin derecho al mínimo para separar la parte computable.`,
        fundamentos,
      }
    }
  }

  const computableCentimos = Number(computableBigInt)
  if (computableCentimos <= 0) {
    return {
      _tag: "NoAplicable",
      motivo: "SinImporteComputable",
      importeCentimos: 0,
      detalle: `Anualidades de ${importe}: sin importe atribuible a obligación judicial fuera de períodos de convivencia efectiva; se aplica la cuota ordinaria.`,
      fundamentos,
    }
  }
  if (computableCentimos >= baseLiquidableGeneralCentimos) {
    return {
      _tag: "NoAplicable",
      motivo: "ImporteNoInferiorABaseLiquidableGeneral",
      importeCentimos: computableCentimos,
      detalle: `Anualidades computables de ${euros(computableCentimos)} €, no inferiores a la base liquidable general de ${euros(baseLiquidableGeneralCentimos)} €: los arts. 64 y 75 solo se aplican si son inferiores.`,
      fundamentos,
    }
  }
  return {
    _tag: "EscalaSeparada",
    importeCentimos: computableCentimos,
    incrementoMinimoCentimos: incrementoMinimoCentimos(devengo),
    modalidad: hayCustodiaSucesiva
      ? "SucesivaCustodiaCompartida"
      : "SinDerechoAlMinimo",
    fundamentos,
  }
}

/**
 * Régimen de las anualidades por alimentos a los hijos al devengo:
 *
 * 1. Si se aporta `atribucionPorHijo`, evalúa hijo a hijo la obligación
 *    judicial y la aplicación sucesiva (sin solapamiento temporal) entre
 *    períodos de convivencia efectiva y anualidades en custodia compartida
 *    (STS 1054/2026, FJ 6.º, superando TEAC RG 00/10590/2022). Si falta el
 *    calendario efectivo o existe solapamiento, falla cerrado (`NoDeterminado`).
 * 2. Sin `atribucionPorHijo`, si algún perceptor da derecho al mínimo por
 *    descendientes, queda `NoDeterminado`: no se deduce un reparto 50/50 ni
 *    se divide el importe automáticamente.
 * 3. Con importe computable positivo, solo se aplica escala separada si es
 *    estrictamente inferior a la base liquidable general; si no, cuota ordinaria.
 */
export const regimenAnualidades = ({
  devengo,
  importeCentimos,
  baseLiquidableGeneralCentimos,
  perceptoresConDerechoAlMinimo,
  atribucionPorHijo,
}: ConsultaRegimenAnualidades): RegimenAnualidades => {
  const fundamentos = anualidadesAlimentosHijos(devengo)
  if (atribucionPorHijo !== undefined) {
    return resolverConAtribucion(
      devengo,
      importeCentimos,
      baseLiquidableGeneralCentimos,
      atribucionPorHijo,
      fundamentos
    )
  }
  const importe = `${euros(importeCentimos)} €`
  const conDerecho = perceptoresConDerechoAlMinimo.filter(Boolean).length
  if (conDerecho > 0) {
    const sinReparto = `los hechos no reparten el importe por hijo ni por los períodos de convivencia efectiva sin solapamiento en que el mínimo y las anualidades son compatibles (${CITA_STS_Y_TEAC})`
    const perceptores =
      conDerecho < perceptoresConDerechoAlMinimo.length
        ? "a hijos con derecho al mínimo por descendientes y a hijos sin él"
        : "a hijos que dan derecho al mínimo por descendientes"
    const regla =
      devengo < LEY_26_2014
        ? `con devengo ${devengo}, la redacción de los arts. 64 y 75 anterior a la Ley 26/2014 no los excluye ni el art. 58 lo resuelve, y la exclusión solo rige desde el 1 de enero de 2015`
        : "desde 2015 los arts. 64 y 75 excluyen las anualidades a los hijos que dan derecho al mínimo"
    return {
      _tag: "NoDeterminado",
      motivo:
        devengo < LEY_26_2014
          ? "RegimenAnterior2015"
          : "SinCalendarioEfectivo",
      importeCentimos,
      detalle: `Anualidades de ${importe} ${perceptores}: ${regla}, y ${sinReparto}.`,
      fundamentos,
    }
  }
  if (importeCentimos >= baseLiquidableGeneralCentimos) {
    return {
      _tag: "NoAplicable",
      motivo: "ImporteNoInferiorABaseLiquidableGeneral",
      importeCentimos,
      detalle: `Anualidades de ${importe}, no inferiores a la base liquidable general de ${euros(baseLiquidableGeneralCentimos)} €: los arts. 64 y 75 solo se aplican si son inferiores.`,
      fundamentos,
    }
  }
  return {
    _tag: "EscalaSeparada",
    importeCentimos,
    incrementoMinimoCentimos: incrementoMinimoCentimos(devengo),
    modalidad: "SinDerechoAlMinimo",
    fundamentos,
  }
}
