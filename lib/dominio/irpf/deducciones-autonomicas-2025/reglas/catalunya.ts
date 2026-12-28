import type { Comunidad2025 } from "../comunidad"
import { eur } from "../cuantia"
import { alguna, type Hechos } from "../hechos"

/** BI menos el mínimo personal y familiar autonómico (casilla 0520), hasta 30.000 €. */
const limiteDeRenta = (h: Hechos): void =>
  h.rentaHasta(h.bi - h.minimoAutonomico, 3_000_000n, "BI menos mínimo")

export const catalunya: Comunidad2025 = {
  reglas: {
    // Págs. 316-317: una vivienda no da más de 1.000 €, y cada declarante aplica su parte hasta
    // 500 €, o 1.000 € en familia numerosa o monoparental.
    cataluna_alquiler_vivienda_habitual: (h) => {
      limiteDeRenta(h)
      return h.base
        .porcentaje(1000n)
        .hasta(eur(100_000n))
        .entre(h.titulares)
        .hasta(eur(h.colectivo ? 100_000n : 50_000n))
    },

    cataluna_viudedad_2023_2024_2025: (h) =>
      eur(h.modalidad.conDescendientes === true ? 30_000n : 15_000n),

    // Págs. 314-315: 150 € a cada progenitor, o 300 € al titular de una familia monoparental.
    cataluna_nacimiento_adopcion_acogimiento: (h) => {
      h.progenitores()
      return eur(h.colectivo ? 30_000n : 15_000n).por(h.unidades)
    },

    // Págs. 320-321: sin pasar de la parte del donativo que no absorba la deducción estatal.
    cataluna_donativos_idi: (h) => {
      const base = h.basePropia
      if (h.solicitud.deduccionEstatalMismaBaseCentimos === undefined)
        h.declarar(
          "el límite conjunto con la deducción estatal pide la deducción estatal de este mismo donativo ('deduccionEstatalMismaBaseCentimos')"
        )
      return base
        .porcentaje(3000n)
        .hasta(h.cuota.porcentaje(1000n))
        .hasta(base.menos(h.deduccionEstatal))
    },

    // Págs. 319-320.
    cataluna_donativos_lengua_catalana_occitana: (h) =>
      h.basePropia.porcentaje(1500n).hasta(h.cuota.porcentaje(1000n)),

    // Pág. 321.
    cataluna_donaciones_medio_ambiente_patrimonio_natural: (h) =>
      h.basePropia.porcentaje(1500n).hasta(h.cuota.porcentaje(500n)),

    // Págs. 321-323: 50 % en sociedades de universidades o centros de investigación.
    cataluna_angel_inversor: (h) =>
      h.basePropia
        .porcentaje(h.colectivo ? 5000n : 4000n)
        .hasta(eur(1_200_000n)),

    // Págs. 325-326: el límite es por vivienda y el art. 612-11 no lo reparte.
    cataluna_alquiler_victimas_violencia_machista: (h) => {
      limiteDeRenta(h)
      if (h.titulares > 1n)
        h.declarar(
          "una misma vivienda no da más de 1.000 € (1.200 €) y la norma no fija el reparto entre titulares (pág. 326)"
        )
      return alguna(h.con65, h.modalidad.conDescendientes === true)
        ? h.base.porcentaje(2500n).hasta(eur(120_000n))
        : h.base.porcentaje(2000n).hasta(eur(100_000n))
    },

    // Págs. 323-325: `baseCentimos` son los rendimientos del segundo y siguientes pagadores. La
    // solicitud afirma que no hay otra causa que obligue a declarar.
    cataluna_obligacion_declarar_mas_de_un_pagador: (h) => {
      const otros = h.basePropia
      if (h.integroTrabajo <= 1_587_600n)
        h.sinDerecho("rendimientos íntegros del trabajo de hasta 15.876,00 €")
      h.rentaHasta(
        h.integroTrabajo,
        2_200_000n,
        "rendimientos íntegros del trabajo"
      )
      const minimo = eur(h.devengoAntesDe("2025-01-23") ? 250_000n : 150_000n)
      if (otros.compara(minimo) <= 0)
        h.sinDerecho(`otros pagadores (${otros.texto}) <= ${minimo.texto}`)
      return h.cuota.menos(h.cuotaEstatal)
    },
  },
}
