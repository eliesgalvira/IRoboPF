import Decimal from "decimal.js"

import type { Donativos } from "./entrada"
import { donativos as E, type EvidenciaBoe } from "./evidencias"
import { evidenciasMitad } from "./reparto"
import {
  CERO,
  desdeCentimos,
  fmt,
  minimo,
  porcentajeDe,
  repartirPorMitad,
  sumar,
  type ResultadoDeduccion,
} from "./resultado"
import { paso, type PasoDeduccion, type Vigencia } from "./traza"

// Donativos y otras aportaciones (art. 68.3): a) Ley 49/2002, b) fundaciones
// y asociaciones de utilidad pública ajenas a ella, c) cuotas y aportaciones
// a partidos (desde 2015). La suma de bases no excede del 10 % de la base
// liquidable (art. 69.1) y la deducción va al 50 % a cada cuota.

/** Escala del art. 19.1 Ley 49/2002 vigente en el ejercicio. */
export interface EscalaLey49 {
  readonly umbral: Decimal | null
  readonly hastaUmbral: Decimal
  readonly resto: Decimal
  readonly plurianual: Decimal | null
  readonly evidencias: ReadonlyArray<EvidenciaBoe>
  readonly vigencia: Vigencia
}

const escala = (
  ejercicio: number,
  umbral: number | null,
  hastaUmbral: string,
  resto: string,
  plurianual: string | null,
  evidencias: ReadonlyArray<EvidenciaBoe>,
  redaccion: string,
  efectosDesde: string,
  efectosHasta: string | null
): EscalaLey49 => ({
  umbral: umbral === null ? null : new Decimal(umbral),
  hastaUmbral: new Decimal(hastaUmbral),
  resto: new Decimal(resto),
  plurianual: plurianual === null ? null : new Decimal(plurianual),
  evidencias,
  vigencia: { ejercicio, redaccion, efectosDesde, efectosHasta, historial: [] },
})

export const escalaLey49 = (ejercicio: number): EscalaLey49 => {
  if (ejercicio <= 2014) {
    return escala(
      ejercicio,
      null,
      "25",
      "25",
      null,
      [E.ley49Porcentaje2012],
      "Art. 19.1 Ley 49/2002, redacción original",
      "2002-12-25",
      "2014-12-31"
    )
  }
  if (ejercicio === 2015) {
    return escala(
      ejercicio,
      150,
      "50",
      "27.5",
      "32.5",
      [E.ley49Escala2015, E.ley49Plurianual2015, E.ley49Transitoria2015],
      "DT 5.ª Ley 49/2002 (Ley 27/2014, DF 5.ª): porcentajes transitorios de 2015",
      "2015-01-01",
      "2015-12-31"
    )
  }
  if (ejercicio <= 2019) {
    return escala(
      ejercicio,
      150,
      "75",
      "30",
      "35",
      [E.ley49Escala2015, E.ley49Plurianual2015],
      "Art. 19.1 Ley 49/2002 en la redacción de la Ley 27/2014",
      "2015-01-01",
      "2019-12-31"
    )
  }
  if (ejercicio === 2020) {
    return escala(
      ejercicio,
      150,
      "80",
      "35",
      "40",
      [E.ley49Escala2020, E.ley49Plurianual2020, E.ley49Efectos2020],
      "Art. 19.1 Ley 49/2002 en la redacción del RDL 17/2020 (efectos 1-1-2020)",
      "2020-01-01",
      "2020-12-31"
    )
  }
  if (ejercicio <= 2023) {
    return escala(
      ejercicio,
      150,
      "80",
      "35",
      "40",
      [E.ley49Escala2021, E.ley49Plurianual2021],
      "Art. 19.1 Ley 49/2002 en la redacción del RDL 17/2020 dada por la Ley 14/2021 (efectos 1-1-2021)",
      "2021-01-01",
      "2023-12-31"
    )
  }
  return escala(
    ejercicio,
    250,
    "80",
    "40",
    "45",
    [E.ley49Escala2024, E.ley49Plurianual2024],
    "Art. 19.1 Ley 49/2002 en la redacción del RDL 6/2023, art. 129.6",
    "2024-01-01",
    null
  )
}

const evidenciaFundaciones = (ejercicio: number): EvidenciaBoe => {
  if (ejercicio === 2012) return E.fundaciones2012
  if (ejercicio <= 2014) return E.fundaciones2013
  if (ejercicio <= 2017) return E.fundaciones2015
  if (ejercicio <= 2022) return E.fundaciones2018
  return ejercicio === 2026 ? E.fundaciones2026 : E.fundaciones2023
}

const evidenciaPartidos = (ejercicio: number): EvidenciaBoe => {
  if (ejercicio <= 2017) return E.partidos2015
  if (ejercicio <= 2022) return E.partidos2018
  return ejercicio === 2026 ? E.partidos2026 : E.partidos2023
}

const BASE_MAXIMA_PARTIDOS = new Decimal(600)
const PORCENTAJE_FUNDACIONES = new Decimal(10)
const PORCENTAJE_PARTIDOS = new Decimal(20)
const LIMITE_BASE_LIQUIDABLE = new Decimal(10)

const pendiente = (
  causa: string,
  pasos: ReadonlyArray<PasoDeduccion>
): ResultadoDeduccion => ({
  _tag: "Pendiente",
  clave: "donativos",
  causa,
  pasos,
})

/**
 * Deducción de la Ley 49/2002 sobre una base ya limitada. Solo se calcula
 * cuando la norma determina el importe: con una sola entidad, sin entidades
 * plurianuales o sin base por encima del umbral. Con varias entidades y alguna
 * plurianual, el art. 19.1 no dice qué parte de los primeros 150 o 250 € es de
 * cada entidad, y el importe queda pendiente.
 */
const deduccionLey49 = (
  escalaVigente: EscalaLey49,
  base: Decimal,
  entidades: number,
  hayPlurianual: boolean
):
  | {
      readonly _tag: "Importe"
      readonly valor: Decimal
      readonly formula: string
    }
  | { readonly _tag: "Indeterminado"; readonly causa: string } => {
  const { umbral, hastaUmbral, resto, plurianual } = escalaVigente
  if (umbral === null || plurianual === null) {
    const valor = porcentajeDe(base, hastaUmbral)
    return {
      _tag: "Importe",
      valor,
      formula: `${fmt(base)} × ${hastaUmbral.toString().replace(".", ",")} %`,
    }
  }
  const tramo = minimo(base, umbral)
  const exceso = base.minus(tramo)
  if (exceso.gt(0) && hayPlurianual && entidades > 1) {
    return {
      _tag: "Indeterminado",
      causa: `Varias entidades con alguna plurianual y ${fmt(exceso)} € por encima de ${fmt(umbral)} €: el art. 19.1 Ley 49/2002 no reparte el tramo inicial entre entidades.`,
    }
  }
  const porcentajeExceso = hayPlurianual ? plurianual : resto
  const valor = porcentajeDe(tramo, hastaUmbral).plus(
    porcentajeDe(exceso, porcentajeExceso)
  )
  return {
    _tag: "Importe",
    valor,
    formula: `${fmt(tramo)} × ${hastaUmbral.toString().replace(".", ",")} % + ${fmt(exceso)} × ${porcentajeExceso.toString().replace(".", ",")} %`,
  }
}

export const calcularDonativos = (
  ejercicio: number,
  baseLiquidable: Decimal,
  entrada: Donativos
): ResultadoDeduccion => {
  const escalaVigente = escalaLey49(ejercicio)
  const vigencia = escalaVigente.vigencia
  const pasos: Array<PasoDeduccion> = []

  if (entrada.ley49.some((d) => d.actividadPrioritaria)) {
    return pendiente(
      "Donativos a actividades prioritarias de mecenazgo: la LPGE de cada año puede elevar hasta 5 puntos porcentajes y límites (art. 22 Ley 49/2002) y aún no están catalogados.",
      [
        paso({
          id: "donativos.actividades-prioritarias",
          descripcion: "Actividades prioritarias de mecenazgo",
          formula: "hay donativos a actividades prioritarias",
          resultado: "pendiente",
          evidencias: [E.ley49ActividadesPrioritarias],
          vigencia,
        }),
      ]
    )
  }

  const baseLey49 = sumar(
    entrada.ley49.map((d) => desdeCentimos(d.importeCentimos))
  )
  const baseFundaciones = desdeCentimos(entrada.fundacionesNoLey49Centimos)
  const aportacionesPartidos = desdeCentimos(entrada.partidosPoliticosCentimos)
  const partidosVigente = ejercicio >= 2015
  const basePartidos = partidosVigente
    ? minimo(aportacionesPartidos, BASE_MAXIMA_PARTIDOS)
    : CERO

  if (!partidosVigente && aportacionesPartidos.gt(0)) {
    pasos.push(
      paso({
        id: "donativos.partidos-no-vigente",
        descripcion:
          "Cuotas a partidos políticos: no son deducción del art. 68.3 hasta 2015",
        formula: `${fmt(aportacionesPartidos)} € fuera de la deducción`,
        resultado: "0.00",
        evidencias: [E.partidosDesde2015],
        vigencia,
      })
    )
  }

  const limite = porcentajeDe(baseLiquidable, LIMITE_BASE_LIQUIDABLE)
  const bases = [baseLey49, baseFundaciones, basePartidos]
  const sumaBases = sumar(bases)
  const letras = bases.filter((b) => b.gt(0)).length
  const evidenciaLimite = ejercicio === 2012 ? E.limite2012 : E.limite2013
  const excede = sumaBases.gt(limite)

  pasos.push(
    paso({
      id: "donativos.limite-base-liquidable",
      descripcion:
        "Suma de bases del art. 68.3 frente al 10 % de la base liquidable (art. 69.1)",
      formula: `${fmt(baseLey49)} + ${fmt(baseFundaciones)} + ${fmt(basePartidos)} = ${fmt(sumaBases)}; límite 10 % × ${fmt(baseLiquidable)} = ${fmt(limite)}`,
      resultado: excede
        ? `excede: base limitada a ${fmt(limite)}`
        : "no excede",
      evidencias: [
        evidenciaLimite,
        ...(partidosVigente && aportacionesPartidos.gt(0)
          ? [evidenciaPartidos(ejercicio)]
          : []),
      ],
      vigencia,
    })
  )

  if (excede && letras > 1) {
    return pendiente(
      "La suma de bases de varias letras del art. 68.3 excede del 10 % de la base liquidable y el art. 69.1 no dice qué base se reduce.",
      pasos
    )
  }
  const recorte = (base: Decimal) =>
    excede && base.gt(0) ? minimo(base, limite) : base
  const ley49 = recorte(baseLey49)
  const hayPlurianual =
    escalaVigente.plurianual !== null &&
    entrada.ley49.some((d) => d.plurianual && d.importeCentimos > 0)
  const entidades = entrada.ley49.filter((d) => d.importeCentimos > 0).length

  const importeLey49 = deduccionLey49(
    escalaVigente,
    ley49,
    entidades,
    hayPlurianual
  )
  if (importeLey49._tag === "Indeterminado") {
    return pendiente(importeLey49.causa, [
      ...pasos,
      paso({
        id: "donativos.ley49",
        descripcion: "Escala del art. 19.1 Ley 49/2002",
        formula: `${entidades} entidades, base ${fmt(ley49)}`,
        resultado: "pendiente",
        evidencias: escalaVigente.evidencias,
        vigencia,
      }),
    ])
  }

  const fundaciones = porcentajeDe(
    recorte(baseFundaciones),
    PORCENTAJE_FUNDACIONES
  )
  const partidos = porcentajeDe(recorte(basePartidos), PORCENTAJE_PARTIDOS)
  if (ley49.gt(0)) {
    pasos.push(
      paso({
        id: "donativos.ley49",
        descripcion: hayPlurianual
          ? "Escala del art. 19.1 Ley 49/2002 con porcentaje plurianual"
          : "Escala del art. 19.1 Ley 49/2002",
        formula: importeLey49.formula,
        resultado: fmt(importeLey49.valor),
        evidencias: escalaVigente.evidencias,
        vigencia,
      })
    )
  }
  if (baseFundaciones.gt(0)) {
    pasos.push(
      paso({
        id: "donativos.fundaciones",
        descripcion:
          "Fundaciones y asociaciones fuera de la Ley 49/2002 (art. 68.3.b)",
        formula: `${fmt(recorte(baseFundaciones))} × 10 %`,
        resultado: fmt(fundaciones),
        evidencias: [evidenciaFundaciones(ejercicio)],
        vigencia,
      })
    )
  }
  if (basePartidos.gt(0)) {
    pasos.push(
      paso({
        id: "donativos.partidos",
        descripcion: "Cuotas y aportaciones a partidos políticos (art. 68.3.c)",
        formula: `min(${fmt(aportacionesPartidos)}, 600.00) = ${fmt(basePartidos)}; ${fmt(recorte(basePartidos))} × 20 %`,
        resultado: fmt(partidos),
        evidencias: [evidenciaPartidos(ejercicio)],
        vigencia,
      })
    )
  }

  const total = importeLey49.valor.plus(fundaciones).plus(partidos)
  if (total.isZero()) {
    return {
      _tag: "NoAplicable",
      clave: "donativos",
      motivo: "Sin base de deducción por donativos.",
      pasos,
    }
  }
  const { estatal, autonomica, interpretaciones } = repartirPorMitad(total)
  pasos.push(
    paso({
      id: "donativos.reparto",
      descripcion: "50 % a la cuota estatal y 50 % a la autonómica",
      formula: `${fmt(total)} / 2`,
      resultado: `${fmt(desdeCentimos(estatal.centimos))} + ${fmt(desdeCentimos(autonomica.centimos))}`,
      evidencias: evidenciasMitad(ejercicio),
      interpretaciones,
      vigencia,
    })
  )

  return {
    _tag: "Calculada",
    clave: "donativos",
    grupo: "articulo-67-1",
    estatal,
    autonomica,
    pasos,
    arrastre: null,
  }
}
