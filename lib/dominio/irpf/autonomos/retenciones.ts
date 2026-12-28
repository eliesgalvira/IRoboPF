// Tipo de retención sobre rendimientos de actividades profesionales
// (art. 99.2 y 101.5.a) LIRPF, art. 95.1 RIRPF) desde el 12-07-2015.
import Decimal from "decimal.js"
import { Option } from "effect"

import { IMPORTE_CERO } from "../../dinero/importe-monetario"
import type { AnioFiscal } from "../../normativa/anio-fiscal"
import { crearAcumulador, fmt } from "./acumulador"
import {
  INICIO_TIPOS_RETENCION_VIGENTES,
  LIRPF_A99_OBLIGADOS,
  RETENCION_PROFESIONAL,
  RETENCION_PROFESIONAL_HISTORICA_2012_2015,
} from "./datos-pagos-a-cuenta"
import type { FechaCivil } from "./evidencia"
import { valorDecimal } from "./parametro"
import type { Territorio } from "./rendimiento-neto"
import { fueraDeAlcance, type Resultado } from "./traza"

// `particular`: persona física que no paga en el ejercicio de una actividad
// económica; no está entre los obligados a retener del art. 99.2 LIRPF.
export type Pagador = "particular" | "obligado-a-retener"

export interface InicioProfesional {
  readonly ejercicioInicio: AnioFiscal
  // Sin actividad profesional alguna en el año anterior al inicio.
  readonly sinActividadProfesionalAnioAnterior: boolean
  // El contribuyente comunicó al pagador que cumple la condición.
  readonly comunicadoAlPagador: boolean
}

export interface DatosRetencion {
  readonly fecha: FechaCivil
  readonly pagador: Pagador
  readonly territorio: Territorio
  readonly ingresoIntegro: Decimal
  readonly inicio: InicioProfesional | null
  /**
   * Desde el 05-07-2014 hasta el 11-07-2015 (RDL 8/2014 art. 122.3 y Ley 26/2014
   * DT 31.ª), tipo reducido del 15 % si los rendimientos íntegros profesionales
   * del año anterior fueron < 15.000 € y > 75 % del total de trabajo + actividades.
   * Exige además `comunicadoTipoReducidoAlPagador: true`.
   */
  readonly ingresosProfesionalesMenores15000?: boolean
  /**
   * Comunicación acreditada al pagador exigida por el art. 122.3 RDL 8/2014
   * (y art. 101.5.a LIRPF / DT 31.ª Ley 26/2014) para aplicar el 15 % reducido
   * entre el 05-07-2014 y el 11-07-2015. Sin comunicación aplica el tipo general.
   */
  readonly comunicadoTipoReducidoAlPagador?: boolean
}

export interface Retencion {
  // Puntos porcentuales.
  readonly tipo: Decimal
  readonly importe: Decimal
}

const ULTIMO_EJERCICIO = 2026

const ejercicioDe = (fecha: FechaCivil): AnioFiscal | null => {
  const anio = Number(fecha.slice(0, 4))
  return anio >= 2012 && anio <= ULTIMO_EJERCICIO ? (anio as AnioFiscal) : null
}

export const calcularRetencion = (
  datos: DatosRetencion
): Resultado<Retencion> => {
  const ejercicio = ejercicioDe(datos.fecha)
  if (ejercicio === null) {
    return fueraDeAlcance(
      `Retenciones profesionales modeladas entre 2012 y 2026; fecha ${datos.fecha}.`
    )
  }
  const t = crearAcumulador(ejercicio)
  if (datos.pagador === "particular") {
    const tipo = t.paso(
      "tipo-retencion",
      "Tipo de retención",
      "0: el pagador no es obligado a retener (art. 99.2 LIRPF)",
      IMPORTE_CERO,
      { fundamentos: [LIRPF_A99_OBLIGADOS.id] }
    )
    return t.cerrar(Option.some({ tipo, importe: IMPORTE_CERO }))
  }
  const inicio = datos.inicio
  const enInicio =
    inicio !== null &&
    inicio.sinActividadProfesionalAnioAnterior &&
    inicio.comunicadoAlPagador &&
    ejercicio >= inicio.ejercicioInicio &&
    ejercicio <= inicio.ejercicioInicio + 2

  const esCeuta = datos.territorio === "ceuta-melilla"
  const reduccionCeuta = esCeuta
    ? datos.fecha >= "2018-07-05"
      ? 60
      : 50
    : 0

  // Tramo vigente verificado BOE: desde 12-07-2015 (RDL 9/2015).
  if (datos.fecha >= INICIO_TIPOS_RETENCION_VIGENTES) {
    const parametro = enInicio
      ? RETENCION_PROFESIONAL.inicio
      : RETENCION_PROFESIONAL.general
    const tipoBase = valorDecimal(parametro)
    const tipoEfectivo = esCeuta
      ? tipoBase.mul(100 - reduccionCeuta).div(100)
      : tipoBase
    const tipo = t.paso(
      "tipo-retencion",
      "Tipo de retención",
      esCeuta
        ? `${parametro.valor} % × ${100 - reduccionCeuta} % = ${fmt(tipoEfectivo)} % (art. 95.1 RIRPF, Ceuta y Melilla)`
        : enInicio
          ? `${parametro.valor} %: periodo de inicio y dos siguientes`
          : `${parametro.valor} %: tipo general`,
      tipoEfectivo,
      { parametros: [parametro], fundamentos: [LIRPF_A99_OBLIGADOS.id] }
    )
    const importe = t.paso(
      "importe-retencion",
      "Importe de la retención",
      `${fmt(datos.ingresoIntegro)} × ${fmt(tipoEfectivo)} %`,
      datos.ingresoIntegro.mul(tipoEfectivo).div(new Decimal(100)),
      { parametros: [parametro] }
    )
    return t.cerrar(Option.some({ tipo, importe }))
  }

  // Tramos históricos 01-01-2012 a 11-07-2015:
  // - 2012-01-01 a 2012-08-31: 15 % general / 7 % inicio (LIRPF art. 101.5 original)
  // - 2012-09-01 a 2014-12-31: 21 % general / 9 % inicio (RDL 20/2012 DA 35.ª);
  //   15 % desde 2014-07-05 si ingresos profesionales < 15.000 € (RDL 8/2014)
  // - 2015-01-01 a 2015-07-11: 19 % general / 9 % inicio (Ley 26/2014 DT 31.ª);
  //   15 % si ingresos profesionales < 15.000 €
  let tipoBaseHistorico: Decimal
  let descripcionTramo: string
  if (datos.fecha <= "2012-08-31") {
    tipoBaseHistorico = new Decimal(enInicio ? "7" : "15")
    descripcionTramo = enInicio
      ? "7 %: periodo de inicio (01-01-2012 a 31-08-2012, LIRPF art. 101.5)"
      : "15 %: tipo general (01-01-2012 a 31-08-2012, LIRPF art. 101.5)"
  } else if (datos.fecha <= "2014-12-31") {
    if (enInicio) {
      tipoBaseHistorico = new Decimal("9")
      descripcionTramo =
        "9 %: periodo de inicio (01-09-2012 a 31-12-2014, RDL 20/2012 DA 35.ª)"
    } else if (
      datos.fecha >= "2014-07-05" &&
      datos.ingresosProfesionalesMenores15000 === true &&
      datos.comunicadoTipoReducidoAlPagador === true
    ) {
      tipoBaseHistorico = new Decimal("15")
      descripcionTramo =
        "15 %: profesionales con ingresos < 15.000 € comunicados al pagador (desde 05-07-2014, RDL 8/2014 art. 122.3)"
    } else {
      tipoBaseHistorico = new Decimal("21")
      descripcionTramo =
        "21 %: tipo general transitorio (01-09-2012 a 31-12-2014, RDL 20/2012 DA 35.ª)"
    }
  } else {
    if (enInicio) {
      tipoBaseHistorico = new Decimal("9")
      descripcionTramo =
        "9 %: periodo de inicio (01-01-2015 a 11-07-2015, Ley 26/2014 DT 31.ª)"
    } else if (
      datos.ingresosProfesionalesMenores15000 === true &&
      datos.comunicadoTipoReducidoAlPagador === true
    ) {
      tipoBaseHistorico = new Decimal("15")
      descripcionTramo =
        "15 %: profesionales con ingresos < 15.000 € comunicados al pagador (01-01-2015 a 11-07-2015, Ley 26/2014)"
    } else {
      tipoBaseHistorico = new Decimal("19")
      descripcionTramo =
        "19 %: tipo general transitorio (01-01-2015 a 11-07-2015, Ley 26/2014 DT 31.ª)"
    }
  }

  const tipoEfectivo = esCeuta
    ? tipoBaseHistorico.mul(100 - reduccionCeuta).div(100)
    : tipoBaseHistorico
  const fundamentosHist = [
    LIRPF_A99_OBLIGADOS.id,
    RETENCION_PROFESIONAL_HISTORICA_2012_2015.id,
  ]
  const tipo = t.paso(
    "tipo-retencion",
    "Tipo de retención",
    esCeuta
      ? `${fmt(tipoBaseHistorico)} % × ${100 - reduccionCeuta} % = ${fmt(tipoEfectivo)} % (art. 95.1 RIRPF, Ceuta y Melilla)`
      : descripcionTramo,
    tipoEfectivo,
    { fundamentos: fundamentosHist }
  )
  const importe = t.paso(
    "importe-retencion",
    "Importe de la retención",
    `${fmt(datos.ingresoIntegro)} × ${fmt(tipoEfectivo)} %`,
    datos.ingresoIntegro.mul(tipoEfectivo).div(new Decimal(100)),
    { fundamentos: [RETENCION_PROFESIONAL_HISTORICA_2012_2015.id] }
  )
  return t.cerrar(Option.some({ tipo, importe }))
}
