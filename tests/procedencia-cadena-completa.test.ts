// @effect-diagnostics effect/strictEffectProvide:off
import Decimal from "decimal.js"
import { Effect, Option, Result } from "effect"
import { describe, expect, it } from "@effect/vitest"

import { CatalogoNormativo } from "../lib/catalogo/catalogo-normativo"
import { sinDiscapacidad } from "../lib/dominio/irpf/caso-fiscal-anual"
import { liquidarAnualUnificada } from "../lib/dominio/irpf/liquidar-anual-unificada"
import {
  sinMovilidad,
  todoElTrabajo,
} from "../lib/dominio/irpf/trabajo/rendimiento-trabajo"
import { DEVENGO_ORDINARIO } from "../lib/dominio/irpf/trabajo/traza-normativa"
import { leerJsonEstricto } from "../lib/procedencia/json-estricto"
import manifiestoJson from "../lib/procedencia/manifiesto.json"
import { ejecutarPuerta } from "../lib/procedencia/puerta"
import {
  buscarPasosProcedenciaPorComponenteCatalogo,
  buscarPasosProcedenciaPorEtapa,
  ETAPAS_PROCEDENCIA,
  resumenCoberturaProcedencia,
} from "../lib/procedencia/vinculo-catalogo"
import {
  artefactosSellados,
  capaEnMemoria,
  originalesDelAlmacen,
  renderizador,
} from "./helpers/procedencia"

const wasm = renderizador()
const originales = originalesDelAlmacen(Object.keys(manifiestoJson.documentos))

const puerta = (conOriginales: ReadonlyMap<string, Uint8Array> | null = null) =>
  ejecutarPuerta().pipe(
    Effect.provide(
      capaEnMemoria({
        artefactos: artefactosSellados(),
        originales: conOriginales,
        renderizador: wasm,
      })
    )
  )

describe("P24 y P25 · procedencia documental completa vinculada al catálogo K", () => {
  it.effect(
    "sella las 9 etapas del motor (11 pasos, 13 documentos BOE, 14 facsímiles, 23 pasajes) con 0 hallazgos",
    () =>
      Effect.gen(function* () {
        const informe = yield* puerta()
        expect(informe.hallazgos).toEqual([])
        expect(Object.keys(informe.documentos)).toHaveLength(13)
        expect(Object.keys(informe.facsimiles)).toHaveLength(14)
        expect(Object.keys(informe.pasajes)).toHaveLength(23)
        expect(Object.keys(informe.pasos)).toHaveLength(11)

        const resumen = resumenCoberturaProcedencia()
        expect(resumen.etapasFaltantes).toEqual([])
        expect(resumen.etapasCubiertas).toEqual([...ETAPAS_PROCEDENCIA])

        for (const etapa of ETAPAS_PROCEDENCIA) {
          const pasos = buscarPasosProcedenciaPorEtapa(etapa)
          expect(pasos.length, etapa).toBeGreaterThan(0)
          for (const p of pasos) {
            expect(p.documentosBoe.length, p.pasoId).toBeGreaterThan(0)
          }
        }
      })
  )

  it.effect(
    "vincula los 4 componentes del catálogo K (trabajo, escala-general, escala-ahorro, minimos) con los documentos BOE sellados",
    () =>
      Effect.gen(function* () {
        const catalogo = yield* CatalogoNormativo
        for (const componente of [
          "trabajo",
          "escala-general",
          "escala-ahorro",
          "minimos",
        ] as const) {
          const pasos = buscarPasosProcedenciaPorComponenteCatalogo(componente)
          expect(pasos.length, componente).toBeGreaterThan(0)

          const res = yield* catalogo.consultar({
            residencia: "castilla-la-mancha",
            gravamen: "estatal",
            componente,
            devengo: "2025-12-31" as never,
          })
          expect(res._tag).toBe("Determinada")
          if (res._tag === "Determinada" && res.rama._tag === "Aplicable") {
            const idsCatalogo = new Set(
              res.rama.regla.procedencia.map((p) => p.edicion.idOficial)
            )
            const idsProcedencia = new Set(
              pasos.flatMap((p) => p.documentosBoe.map((d) => d.idOficial))
            )
            // Todo componente estatal del catálogo K enlaza con BOE-A-2006-20764 sellado en lib/procedencia.
            expect(idsCatalogo.has("BOE-A-2006-20764")).toBe(true)
            expect(idsProcedencia.has("BOE-A-2006-20764")).toBe(true)
          }
        }
      }).pipe(Effect.provide(CatalogoNormativo.layer))
  )

  it.effect(
    "la cadena sellada N024 coincide al céntimo con liquidarAnualUnificada (ingreso +811 € y devolución −1.889 €)",
    () =>
      Effect.gen(function* () {
        const hechosN024 = {
          ejercicio: 2025 as const,
          residencia: "castilla-la-mancha" as const,
          devengo: DEVENGO_ORDINARIO,
          contribuyente: { edad: 40, discapacidad: sinDiscapacidad },
          trabajo: {
            rendimientoIntegroCentimos: 3_200_000,
            gastos: {
              cotizacionesSeguridadSocialCentimos: 0,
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
          capitalMobiliario: [],
          transmisiones: [],
          gananciasNoTransmision: [],
          saldosPendientesGananciasAhorro: [],
          descendientes: [],
          ascendientes: [],
          aportacionesPrevisionSocialCentimos: 100_000,
          anualidadesAlimentosHijos: null,
          ceutaMelilla: null,
        }

        const ingreso = yield* liquidarAnualUnificada({
          declaracion: {
            _tag: "General",
            hechos: hechosN024,
            pagosACuenta: [
              {
                clase: "rendimientos_trabajo",
                importe: new Decimal("5000.00"),
                origen: "certificado-2025",
              },
            ],
          },
        })
        const devolucion = yield* liquidarAnualUnificada({
          declaracion: {
            _tag: "General",
            hechos: hechosN024,
            pagosACuenta: [
              {
                clase: "rendimientos_trabajo",
                importe: new Decimal("6500.00"),
                origen: "certificado-2025",
              },
            ],
          },
          cierre: {
            maternidad: {
              anio: 2025,
              mesesConAltaSeguridadSocial: [],
              hijos: [
                {
                  identificador: "h1",
                  vinculo: "naturaleza",
                  fechaNacimientoOInscripcion: "2024-06-15",
                  derechoMinimoDescendientes: true,
                  contribuyentesConDerecho: 1,
                  cotizacionesPosterioresAlNacimiento: new Decimal(0),
                  requisitoDesde2023: {
                    _tag: "AlNacimiento",
                    via: "alta_seguridad_social",
                  },
                  mesesConComplementoAyudaInfancia: [],
                  derechoTransitorioComplemento2022: false,
                  gastosCustodia: Option.none(),
                },
              ],
              abonoAnticipadoPercibido: new Decimal(0),
            },
          },
        })

        const leerSalidaFicha = (pasoId: string) => {
          const raw = new TextDecoder().decode(
            artefactosSellados().get(`fichas/${pasoId}.json`)!
          )
          const ficha = Result.getOrThrow(leerJsonEstricto(raw)) as {
            readonly salida: { readonly exacto: string }
          }
          return new Decimal(ficha.salida.exacto).mul(100).toNumber()
        }

        expect(leerSalidaFicha("modelo-100.2025.trabajo.n024")).toBe(
          ingreso.corte1.bases.baseImponibleGeneral
        )
        expect(
          leerSalidaFicha("modelo-100.2025.base-liquidable-general.n024")
        ).toBe(ingreso.corte1.bases.baseLiquidableGeneral)
        expect(
          leerSalidaFicha("modelo-100.2025.minimo-contribuyente.n024")
        ).toBe(ingreso.corte1.minimos.estatal.total.centimos)
        expect(leerSalidaFicha("modelo-100.2025.cuota-estatal.n024")).toBe(
          ingreso.corte1.cuotaIntegra.estatal.centimos
        )
        expect(leerSalidaFicha("modelo-100.2025.cuota-diferencial.n024")).toBe(
          ingreso.resultadoDeclaracionCentimos
        )
        expect(
          leerSalidaFicha("modelo-100.2025.resultado-maternidad.n024")
        ).toBe(devolucion.resultadoDeclaracionCentimos)
      }).pipe(Effect.provide(CatalogoNormativo.layer))
  )

  it.effect.skipIf(originales === null)(
    "con almacén real de originales BOE: verifica 13/13 documentos, 14/14 facsímiles y 23/23 pasajes",
    () =>
      Effect.gen(function* () {
        const completo = yield* puerta(originales)
        expect(completo.modo).toBe("completo")
        expect(completo.hallazgos).toEqual([])
        expect(new Set(Object.values(completo.documentos))).toEqual(
          new Set(["verificado"])
        )
        expect(new Set(Object.values(completo.facsimiles))).toEqual(
          new Set(["verificado"])
        )
        expect(new Set(Object.values(completo.pasajes))).toEqual(
          new Set(["verificado"])
        )
      })
  )
})
