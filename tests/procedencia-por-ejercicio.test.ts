// Cada prueba es un punto de entrada de Effect: provee ella misma la capa del catálogo.
// @effect-diagnostics effect/strictEffectProvide:off
/**
 * Un pasaje sellado respalda una cifra sólo si su redacción regía en la
 * fecha del devengo y es la regla que el motor ha aplicado. La escala del
 * ahorro sellada es la de 2013 (hasta el 10,5 %): no puede acompañar a una
 * cuota de 2025, que llega al 11,5 %. Y el art. 63.1 no acompaña a la escala
 * de 2015, que es la de la disposición adicional 31.ª.
 */
import { Effect } from "effect"
import { describe, expect, it } from "@effect/vitest"

import {
  CatalogoNormativo,
  DEVENGO_ORDINARIO,
  construirGrafoProcedencia,
  liquidarAnualUnificada,
  sinDiscapacidad,
  sinMovilidad,
  todoElTrabajo,
  type HechosCorte1,
} from "../lib/dominio/irpf"
import {
  aniosFiscalesLegacy,
  type AnioFiscal,
} from "../lib/dominio/normativa/anio-fiscal"

const hechos = (ejercicio: AnioFiscal): HechosCorte1 => ({
  ejercicio,
  residencia: "madrid",
  devengo: DEVENGO_ORDINARIO,
  contribuyente: { edad: 40, discapacidad: sinDiscapacidad },
  trabajo: {
    rendimientoIntegroCentimos: 2_800_000,
    gastos: {
      cotizacionesSeguridadSocialCentimos: 181_440,
      derechosPasivosCentimos: 0,
      colegiosHuerfanosCentimos: 0,
      cuotasSindicalesCentimos: 0,
      colegioProfesionalObligatorioCentimos: 0,
      defensaJuridicaCentimos: 0,
    },
    movilidadGeografica: sinMovilidad,
    discapacidadTrabajadorActivo: sinDiscapacidad,
    atribucionIncrementos: todoElTrabajo,
    prolongacionActividadLaboral: false,
    irregularConReduccionCentimos: 0,
    obtenidoEnCeutaMelilla: false,
  },
  capitalInmobiliario: [],
  capitalMobiliario: [
    {
      origen: { _tag: "CesionCapitales", entidadVinculada: false },
      rendimientoIntegroCentimos: 6_000_000,
      gastosDeduciblesCentimos: 0,
      obtenidoEnCeutaMelilla: false,
    },
  ],
  transmisiones: [],
  gananciasNoTransmision: [],
  saldosPendientesGananciasAhorro: [],
  descendientes: [],
  ascendientes: [],
  aportacionesPrevisionSocialCentimos: 0,
  anualidadesAlimentosHijos: null,
  ceutaMelilla: null,
})

const grafoDe = (
  ejercicio: AnioFiscal,
  devengo: HechosCorte1["devengo"] = DEVENGO_ORDINARIO
) =>
  liquidarAnualUnificada({
    declaracion: {
      _tag: "General",
      hechos: { ...hechos(ejercicio), devengo },
      pagosACuenta: [],
    },
  }).pipe(
    Effect.map(construirGrafoProcedencia),
    Effect.provide(CatalogoNormativo.layer)
  )

const ESCALA_AHORRO_2013 = "boe-a-2006-20764.a66.1"

describe("pasajes sellados y ejercicio de la cifra", () => {
  it.effect(
    "la escala del ahorro de 2013 no se cita en 2025 y sí en 2013",
    () =>
      Effect.gen(function* () {
        const citasDe = (ejercicio: AnioFiscal) =>
          grafoDe(ejercicio).pipe(
            Effect.map(
              (grafo) =>
                grafo.porId["cuota_ahorro.estatal"]?.cifra.procedenciaLegal ??
                []
            )
          )
        const en2025 = yield* citasDe(2025)
        expect(en2025.map((c) => c.idPasaje)).not.toContain(ESCALA_AHORRO_2013)
        expect(en2025.some((c) => c.precepto === "LIRPF, art. 66")).toBe(true)
        const en2013 = yield* citasDe(2013)
        expect(en2013.map((c) => c.idPasaje)).toContain(ESCALA_AHORRO_2013)
      })
  )

  it.effect(
    "la escala de 2015 es la de la DA 31.ª: el art. 63.1 sellado no la acompaña",
    () =>
      Effect.gen(function* () {
        const citasDe = (ejercicio: AnioFiscal) =>
          grafoDe(ejercicio).pipe(
            Effect.map(
              (grafo) =>
                grafo.porId["cuota_general.escala_sobre_base_estatal"]?.cifra
                  .procedenciaLegal ?? []
            )
          )
        const en2015 = yield* citasDe(2015)
        expect(en2015.map((c) => c.idPasaje)).not.toContain(
          "boe-a-2006-20764.a63.1"
        )
        expect(en2015.map((c) => c.precepto)).toContain(
          "LIRPF, disposición adicional 31.ª"
        )
        const en2016 = yield* citasDe(2016)
        expect(en2016.map((c) => c.idPasaje)).toContain(
          "boe-a-2006-20764.a63.1"
        )
      })
  )

  it.effect(
    "con devengo por fallecimiento antes de la entrada en vigor, el pasaje no se cita",
    () =>
      Effect.gen(function* () {
        // El umbral sellado del art. 20 rige desde el 28 de junio de 2024.
        const UMBRAL = "boe-a-2006-20764.a20.umbral"
        const pasajesDe = (dia: number) =>
          grafoDe(2024, {
            _tag: "Fallecimiento",
            fecha: { anio: 2024, mes: 6, dia },
          }).pipe(
            Effect.map((grafo) =>
              grafo.nodos.flatMap((nodo) =>
                nodo.cifra.procedenciaLegal.map((cita) => cita.idPasaje)
              )
            )
          )
        expect(yield* pasajesDe(27)).not.toContain(UMBRAL)
        expect(yield* pasajesDe(28)).toContain(UMBRAL)
      })
  )

  it.effect(
    "de 2012 a 2026, todo pasaje de texto consolidado citado regía al devengo",
    () =>
      Effect.gen(function* () {
        for (const ejercicio of aniosFiscalesLegacy) {
          const grafo = yield* grafoDe(ejercicio)
          const devengo = `${ejercicio}-12-31`
          const fueraDePlazo = grafo.nodos.flatMap((nodo) =>
            nodo.cifra.procedenciaLegal
              .filter(
                (cita) =>
                  cita.idPasaje !== null &&
                  cita.vigencia.vigenteEn !== null &&
                  !(
                    cita.vigencia.desde <= devengo &&
                    devengo <= cita.vigencia.vigenteEn
                  )
              )
              .map((cita) => `${ejercicio} ${nodo.id} ${cita.idPasaje}`)
          )
          expect(fueraDePlazo).toEqual([])
        }
      })
  )
})
