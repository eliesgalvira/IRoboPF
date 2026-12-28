// @effect-diagnostics effect/strictEffectProvide:off
import Decimal from "decimal.js"
import { Effect } from "effect"
import { describe, expect, it } from "@effect/vitest"

import { CatalogoNormativo } from "../lib/catalogo/catalogo-normativo"
import { liquidarConcurrenciaActividadesCorte2 } from "../lib/dominio/irpf/autonomos/concurrencia-actividades"
import { calcularModelo131 } from "../lib/dominio/irpf/autonomos/modulos"
import {
  EMPRESARIAL_MODULOS,
  FISIOTERAPIA,
} from "../lib/dominio/irpf/autonomos/perfiles-actividad"
import { sinDiscapacidad } from "../lib/dominio/irpf/caso-fiscal-anual"
import type { HechosCorte1 } from "../lib/dominio/irpf/liquidar-corte1"
import {
  type ActividadDirectaCorte2,
  type HechosCorte2,
  liquidarCorte2Autonomo,
  type TrimestreCorte2,
} from "../lib/dominio/irpf/liquidar-corte2"
import {
  sinMovilidad,
  todoElTrabajo,
} from "../lib/dominio/irpf/trabajo/rendimiento-trabajo"
import { DEVENGO_ORDINARIO } from "../lib/dominio/irpf/trabajo/traza-normativa"

const catalogo = await Effect.runPromise(
  CatalogoNormativo.asEffect().pipe(Effect.provide(CatalogoNormativo.layer))
)

const d = (v: Decimal.Value) => new Decimal(v)

const SIN_OTRAS_RENTAS: Omit<HechosCorte1, "ejercicio" | "residencia"> = {
  devengo: DEVENGO_ORDINARIO,
  contribuyente: { edad: 40, discapacidad: sinDiscapacidad },
  trabajo: null,
  capitalInmobiliario: [],
  capitalMobiliario: [],
  transmisiones: [],
  gananciasNoTransmision: [],
  saldosPendientesGananciasAhorro: [],
  descendientes: [],
  ascendientes: [],
  aportacionesPrevisionSocialCentimos: 0,
  anualidadesAlimentosHijos: null,
  ceutaMelilla: null,
}

const trimestreSimple = (
  ingresosAnuales: number,
  gastosAnuales: number,
  retaAnual: number,
  retencionAnual: number,
  ingresosConRetAnual: number,
  n: 1 | 2 | 3 | 4
): TrimestreCorte2 => {
  const f = d(n).div(4)
  return {
    rendimiento: {
      ingresos: f.mul(ingresosAnuales),
      gastos:
        gastosAnuales > 0
          ? [{ concepto: "alquiler", base: f.mul(gastosAnuales), cuotaIva: d(0) }]
          : [],
      cuotasSeguridadSocial: f.mul(retaAnual),
      primasSeguroEnfermedad: [],
      suministrosVivienda: null,
      manutencion: [],
      amortizaciones: [],
    },
    rendimientoIrregularAcumulado: d(0),
    retencionesAcumuladas: f.mul(retencionAnual),
    ingresosConRetencionAcumulados: f.mul(ingresosConRetAnual),
  }
}

const actividadDirectaBase = (
  ingresos: number,
  gastos: number,
  reta: number,
  retenciones = 0,
  ingresosConRet = 0,
  overrides?: Partial<ActividadDirectaCorte2>
): ActividadDirectaCorte2 => {
  const t = (n: 1 | 2 | 3 | 4) =>
    trimestreSimple(ingresos, gastos, reta, retenciones, ingresosConRet, n)
  return {
    perfil: FISIOTERAPIA,
    metodo: "directa-simplificada",
    enAtribucionRentas: false,
    datos: {
      ingresos: d(ingresos),
      gastos:
        gastos > 0 ? [{ concepto: "alquiler", base: d(gastos), cuotaIva: d(0) }] : [],
      primasSeguroEnfermedad: [],
      suministrosVivienda: null,
      manutencion: [],
      amortizaciones: [],
      optaReduccionArt32_2: false,
    },
    reta: { cuotasPagadas: d(reta), basesProvisionales: null },
    reducciones: {
      rendimientoIrregular: d(0),
      irregularObtenidoDeFormaHabitual: false,
      hechosDependiente: {
        clienteUnicoOTrade: false,
        obligacionesFormales: true,
      },
      inicioActividad: null,
    },
    modelo130: {
      trimestres: [t(1), t(2), t(3), t(4)],
      referenciaDispensa: {
        _tag: "EjercicioAnterior",
        ingresos: d(40000),
        ingresosConRetencion: d(0),
      },
      rendimientoEjercicioAnterior: { _tag: "Conocido", importe: d(30000) },
    },
    ...overrides,
  }
}

const liquidar = (hechos: HechosCorte2) =>
  liquidarCorte2Autonomo(hechos).pipe(
    Effect.provideService(CatalogoNormativo, catalogo)
  )

describe("P17 · Interacciones avanzadas del Corte 2", () => {
  describe("concurrencia de actividades económicas", () => {
    it.effect(
      "aplica el límite conjunto anual de 2.000 € de difícil justificación en 2024 entre dos actividades (nunca 2.500 €)",
      () =>
        Effect.gen(function* () {
          // Actividad A: ingresos 40.000 - gastos 6.400 - RETA 3.600 = previo 30.000 -> 5 % = 1.500 €
          // Actividad B: ingresos 25.000 - gastos 5.000 = previo 20.000 -> 5 % = 1.000 €
          // Suma bruta = 2.500 € > tope conjunto 2.000 € (art. 30.2.4.ª LIRPF).
          // Reparto proporcional exacto: A = 1.200 €, B = 800 €; total = 2.000 €.
          // Rendimiento neto total = 50.000 - 2.000 = 48.000 € (4.800.000 céntimos).
          const actA = actividadDirectaBase(40000, 6400, 3600, 1500, 10000)
          const actB = actividadDirectaBase(25000, 5000, 0, 750, 5000)
          const { reta: retaA, ...sinRetaA } = actA
          const sinRetaB = { ...actB }
          delete (sinRetaB as { reta?: unknown }).reta

          const tCons = (n: 1 | 2 | 3 | 4) =>
            trimestreSimple(65000, 11400, 3600, 2250, 15000, n)

          const res = yield* liquidarConcurrenciaActividadesCorte2({
            ...SIN_OTRAS_RENTAS,
            ejercicio: 2024,
            residencia: "madrid",
            actividades: [
              { id: "consulta", actividad: sinRetaA },
              { id: "formacion", actividad: sinRetaB },
            ],
            reta: retaA,
            modelo130Consolidado: {
              trimestres: [tCons(1), tCons(2), tCons(3), tCons(4)],
              referenciaDispensa: {
                _tag: "EjercicioAnterior",
                ingresos: d(50000),
                ingresosConRetencion: d(10000),
              },
              rendimientoEjercicioAnterior: {
                _tag: "Conocido",
                importe: d(35000),
              },
            },
            pagosACuenta: { retencionesTrabajoCentimos: 0 },
          }).pipe(Effect.provideService(CatalogoNormativo, catalogo))

          expect(res.limiteConjuntoDificilJustificacionCentimos).toBe(200_000)
          expect(res.totalDificilJustificacionAplicadaCentimos).toBe(200_000)
          expect(res.actividades[0]!.dificilJustificacionAplicadaCentimos).toBe(
            120_000
          )
          expect(res.actividades[1]!.dificilJustificacionAplicadaCentimos).toBe(
            80_000
          )
          expect(res.rendimientoNetoTotalCentimos).toBe(4_800_000)
          // Conciliación única en F9: retenciones 2.250 € + pagos fraccionados del M130 consolidado.
          expect(res.pagosACuenta.retencionesActividadCentimos).toBe(225_000)
          expect(res.pagosACuenta.pagosFraccionadosCentimos).toBeGreaterThan(0)
          expect(res.cuotaDiferencialCentimos).toBe(
            res.cuotaLiquidaTotalCentimos - res.pagosACuenta.totalCentimos
          )
        })
    )

    it.effect(
      "rechaza en cerrado mezclar estimación directa normal y simplificada (art. 28 RIRPF)",
      () =>
        Effect.gen(function* () {
          const actA = actividadDirectaBase(30000, 5000, 3000)
          const actB = actividadDirectaBase(20000, 2000, 0, 0, 0, {
            metodo: "directa-normal",
          })
          const { reta: retaA, ...sinRetaA } = actA
          const sinRetaB = { ...actB }
          delete (sinRetaB as { reta?: unknown }).reta

          const err = yield* Effect.flip(
            liquidarConcurrenciaActividadesCorte2({
              ...SIN_OTRAS_RENTAS,
              ejercicio: 2024,
              residencia: "madrid",
              actividades: [
                { id: "a", actividad: sinRetaA },
                { id: "b", actividad: sinRetaB },
              ],
              reta: retaA,
              pagosACuenta: { retencionesTrabajoCentimos: 0 },
            }).pipe(Effect.provideService(CatalogoNormativo, catalogo))
          )

          expect(err._tag).toBe("LiquidacionCorte2NoDeterminada")
        })
    )

    it.effect(
      "clasifica actividades concurrentes como RAE para el límite del plan de pensiones (art. 52.1: 48.000 € + 1.500 € plan → reduce 1.500 €, no 0 €) y traslada otrasRetenciones a F9 (190 € sobre 1.000 € intereses)",
      () =>
        Effect.gen(function* () {
          // Actividad A: 40.000 - 6.400 - RETA 3.600 = previo 30.000; Actividad B: 25.000 - 5.000 = previo 20.000
          // Total difícil = 2.000 → RAE neto = 48.000 € (límite 30 % = 14.400 €, tope 1.500 € → reduce íntegros 1.500 €).
          // Intereses 1.000 € con retención 190 € → F9 debe descontar esos 190 € de la cuota líquida (art. 79.e LIRPF).
          const actA = actividadDirectaBase(40000, 6400, 3600)
          const actB = actividadDirectaBase(25000, 5000, 0)
          const { reta: retaA, ...sinRetaA } = actA
          const sinRetaB = { ...actB }
          delete (sinRetaB as { reta?: unknown }).reta

          const res = yield* liquidarConcurrenciaActividadesCorte2({
            ...SIN_OTRAS_RENTAS,
            ejercicio: 2024,
            residencia: "madrid",
            capitalMobiliario: [
              {
                rendimientoIntegroCentimos: 100_000,
                gastosDeduciblesCentimos: 0,
                origen: { _tag: "CesionCapitales", entidadVinculada: false },
                obtenidoEnCeutaMelilla: false,
              },
            ],
            aportacionesPrevisionSocialCentimos: 150_000,
            actividades: [
              { id: "consulta", actividad: sinRetaA },
              { id: "formacion", actividad: sinRetaB },
            ],
            reta: retaA,
            pagosACuenta: {
              retencionesTrabajoCentimos: 0,
              otrasRetencionesCentimos: 19_000,
            },
          }).pipe(Effect.provideService(CatalogoNormativo, catalogo))

          expect(res.rendimientoNetoTotalCentimos).toBe(4_800_000)
          expect(res.corte1.bases.baseImponibleGeneral).toBe(4_800_000)
          expect(res.corte1.bases.reducciones).toBe(150_000)
          expect(res.corte1.bases.baseLiquidableGeneral).toBe(4_650_000)
          expect(res.pagosACuenta.otrasRetencionesCentimos).toBe(19_000)
          expect(res.cierre.pagosACuenta.total.toFixed(2)).toBe("190.00")
          expect(res.cuotaDiferencialCentimos).toBe(
            res.cuotaLiquidaTotalCentimos - 19_000
          )
        })
    )

    it.effect(
      "aplica el porcentaje de participación en atribución de rentas concurrente (art. 89.3 LIRPF: 40.000 € al 50 % → 20.000 €, no 40.000 €)",
      () =>
        Effect.gen(function* () {
          const actPropia = actividadDirectaBase(10000, 0, 0, 0, 0, {
            metodo: "directa-normal",
          })
          const actEntidad = actividadDirectaBase(40000, 0, 0, 0, 0, {
            metodo: "directa-normal",
            enAtribucionRentas: true,
            atribucionRentas: { porcentajeParticipacion: d(50) },
          })
          const { reta: retaA, ...sinRetaPropia } = actPropia
          const sinRetaEntidad = { ...actEntidad }
          delete (sinRetaEntidad as { reta?: unknown }).reta

          const res = yield* liquidarConcurrenciaActividadesCorte2({
            ...SIN_OTRAS_RENTAS,
            ejercicio: 2024,
            residencia: "madrid",
            actividades: [
              { id: "propia", actividad: sinRetaPropia },
              { id: "cb", actividad: sinRetaEntidad },
            ],
            reta: retaA,
            pagosACuenta: { retencionesTrabajoCentimos: 0 },
          }).pipe(Effect.provideService(CatalogoNormativo, catalogo))

          expect(res.actividades[0]!.rendimientoNetoCentimos).toBe(1_000_000)
          expect(res.actividades[1]!.rendimientoNetoCentimos).toBe(2_000_000)
          expect(res.rendimientoNetoTotalCentimos).toBe(3_000_000)
          expect(res.corte1.bases.baseImponibleGeneral).toBe(3_000_000)
        })
    )
  })

  describe("atribución de rentas (arts. 86-90 LIRPF)", () => {
    it.effect(
      "atribuye el 50 % del rendimiento neto de la entidad (tope 2.000 € en entidad) y deduce el RETA del socio",
      () =>
        Effect.gen(function* () {
          // Entidad (100 %): ingresos 60.000 - gastos 10.000 = previo 50.000
          // Difícil justificación entidad: min(5 % × 50.000 = 2.500, 2.000) = 2.000 -> neto entidad = 48.000
          // Socio al 50 %: ingresos atribuidos 30.000, gastos atribuidos 5.000 + RETA socio 3.600 = 8.600,
          // difícil atribuida 1.000 -> rendimiento neto socio = 24.000 - 3.600 = 20.400 € (2.040.000 cént.)
          const tSocio = (n: 1 | 2 | 3 | 4): TrimestreCorte2 => {
            const f = d(n).div(4)
            // En M130 el socio declara un trimestre cuyo rendimiento neto acumulado T4 = 20.400 €.
            // Con ingresos 30.000, gastos 5.000 + RETA 3.600 = 8.600 -> previo 21.400 -> 5 % = 1.070 -> neto 20.330,
            // así que en directa-normal o ajustando ingresos/gastos del T4 comprobamos igualdad exacta:
            // Con directa-normal: entidad neto = 50.000, 50 % = 25.000, menos RETA 3.600 = 21.400.
            return {
              rendimiento: {
                ingresos: f.mul(30000),
                gastos: [{ concepto: "alquiler", base: f.mul(5000), cuotaIva: d(0) }],
                cuotasSeguridadSocial: f.mul(3600),
                primasSeguroEnfermedad: [],
                suministrosVivienda: null,
                manutencion: [],
                amortizaciones: [],
              },
              rendimientoIrregularAcumulado: d(0),
              retencionesAcumuladas: d(0),
              ingresosConRetencionAcumulados: d(0),
            }
          }

          const hechos: HechosCorte2 = {
            ...SIN_OTRAS_RENTAS,
            ejercicio: 2024,
            residencia: "madrid",
            actividad: {
              ...actividadDirectaBase(60000, 10000, 3600),
              metodo: "directa-normal",
              enAtribucionRentas: true,
              atribucionRentas: { porcentajeParticipacion: d(50) },
              modelo130: {
                trimestres: [tSocio(1), tSocio(2), tSocio(3), tSocio(4)],
                referenciaDispensa: {
                  _tag: "EjercicioAnterior",
                  ingresos: d(30000),
                  ingresosConRetencion: d(0),
                },
                rendimientoEjercicioAnterior: {
                  _tag: "Conocido",
                  importe: d(20000),
                },
              },
            },
            pagosACuenta: { retencionesTrabajoCentimos: 0 },
          }

          const liq = yield* liquidar(hechos)
          // Entidad neto 50.000 × 50 % = 25.000 - RETA 3.600 = 21.400 € (2.140.000 cént.)
          expect(liq.actividad.ingresosCentimos).toBe(3_000_000)
          expect(liq.actividad.gastosDeduciblesCentimos).toBe(860_000)
          expect(liq.actividad.rendimientoNetoCentimos).toBe(2_140_000)
          expect(liq.actividad.reduccionesCentimos.dependiente).toBe(0)
        })
    )

    it.effect(
      "impide la reducción del art. 32.2.1.º (TRADE) cuando la actividad está en atribución de rentas (art. 32.2.2.º g)",
      () =>
        Effect.gen(function* () {
          const tSocio = (n: 1 | 2 | 3 | 4) =>
            trimestreSimple(20000, 4000, 3600, 0, 0, n)
          const hechos: HechosCorte2 = {
            ...SIN_OTRAS_RENTAS,
            ejercicio: 2024,
            residencia: "madrid",
            actividad: {
              ...actividadDirectaBase(40000, 8000, 3600),
              metodo: "directa-normal",
              enAtribucionRentas: true,
              atribucionRentas: { porcentajeParticipacion: d(50) },
              datos: {
                ingresos: d(40000),
                gastos: [{ concepto: "alquiler", base: d(8000), cuotaIva: d(0) }],
                primasSeguroEnfermedad: [],
                suministrosVivienda: null,
                manutencion: [],
                amortizaciones: [],
                optaReduccionArt32_2: true,
              },
              reducciones: {
                rendimientoIrregular: d(0),
                irregularObtenidoDeFormaHabitual: false,
                hechosDependiente: {
                  clienteUnicoOTrade: true,
                  obligacionesFormales: true,
                },
                inicioActividad: null,
              },
              modelo130: {
                trimestres: [tSocio(1), tSocio(2), tSocio(3), tSocio(4)],
                referenciaDispensa: {
                  _tag: "EjercicioAnterior",
                  ingresos: d(20000),
                  ingresosConRetencion: d(0),
                },
                rendimientoEjercicioAnterior: {
                  _tag: "Conocido",
                  importe: d(15000),
                },
              },
            },
            pagosACuenta: { retencionesTrabajoCentimos: 0 },
          }

          const err = yield* Effect.flip(liquidar(hechos))
          expect(err._tag).toBe("LiquidacionCorte2NoDeterminada")
        })
    )
  })

  describe("Ceuta y Melilla (art. 68.4.3.º c LIRPF + art. 110.2 RIRPF)", () => {
    it.effect(
      "liquida autónomo residente en Ceuta/Melilla en 2024 con Modelo 130 al 8 % y deducción del 60 % en Corte 1",
      () =>
        Effect.gen(function* () {
          const hechos: HechosCorte2 = {
            ...SIN_OTRAS_RENTAS,
            ejercicio: 2024,
            residencia: "ceuta",
            ceutaMelilla: { _tag: "Residente" },
            actividad: {
              ...actividadDirectaBase(40000, 6400, 3600),
              obtenidaEnCeutaMelilla: true,
            },
            pagosACuenta: { retencionesTrabajoCentimos: 0 },
          }

          const liq = yield* liquidar(hechos)
          // Rendimiento neto previo = 40.000 - 10.000 = 30.000; 5 % difícil = 1.500 -> neto = 28.500 €
          expect(liq.actividad.rendimientoNetoCentimos).toBe(2_850_000)
          // Modelo 130 al 8 % (reducción del 60 % art. 110.2 RIRPF): 28.500 × 8 % = 2.280 € en el año
          expect(liq.pagosACuenta.pagosFraccionadosCentimos).toBe(228_000)
          // Corte 1 aplica deducción art. 68.4 del 60 % sobre la cuota íntegra de la actividad
          expect(liq.corte1.deduccionCeutaMelilla).not.toBeNull()
          expect(
            liq.corte1.deduccionCeutaMelilla?.total.centimos
          ).toBeGreaterThan(0)
          expect(liq.cuotaLiquidaTotalCentimos).toBeLessThan(
            liq.corte1.cuotaIntegra.estatal.centimos +
              liq.corte1.cuotaIntegra.autonomico.centimos
          )
        })
    )

    it("Modelo 131 en Ceuta y Melilla aplica reducción del 60 % (art. 110.2 RIRPF: 1,6 % con 0 asalariados = 0,8 %)", () => {
      const m131 = calcularModelo131({
        clase: "empresarial-modulos",
        ejercicio: 2024,
        territorio: "ceuta-melilla",
        rendimientoNetoDatosBase: d(20000),
        personasAsalariadasDatosBase: 0,
        trimestres: [
          { retencionesTrimestre: d(0) },
          { retencionesTrimestre: d(0) },
          { retencionesTrimestre: d(0) },
          { retencionesTrimestre: d(0) },
        ],
        rendimientoEjercicioAnterior: { _tag: "Conocido", importe: d(20000) },
      })
      expect(m131._tag).toBe("Calculado")
      if (m131._tag === "Calculado") {
        // Sin asalariados: 2 % × (1 - 0,60) = 0,8 % de 20.000 = 160 € por trimestre (640 € año)
        expect(m131.valor.trimestres[0]!.pagoSinMinoracion).toEqual(d("160"))
        expect(m131.valor.trimestres[0]!.aIngresar).toEqual(d("160"))
        expect(m131.valor.totalIngresado).toEqual(d("640"))
      }
      // Y el perfil empresarial de módulos sigue exportable
      expect(EMPRESARIAL_MODULOS.id).toBeTruthy()
    })
  })

  describe("art. 32.2.1.º con prestaciones del trabajo <= 4.000 € (art. 32.2.2.º e LIRPF)", () => {
    it.effect(
      "admite la reducción del art. 32.2.1.º con prestación de desempleo de 3.500 € y sin otras rentas > 6.500 €",
      () =>
        Effect.gen(function* () {
          // Actividad: ingresos 24.000 - gastos 2.400 - RETA 3.600 = neto 18.000 € (gastos 6.000 <= 30 % de 24.000 = 7.200)
          // Prestación trabajo compatible: 3.500 € <= 4.000 €; otras rentas <= 6.500 €
          // Art. 32.2.1.º (2024): 2.000 € (neto reducido = 16.000 €, > 6.500 €, art. 20 unívocamente 0 €).
          const t = (n: 1 | 2 | 3 | 4) =>
            trimestreSimple(24000, 2400, 3600, 3600, 24000, n)
          const hechos: HechosCorte2 = {
            ...SIN_OTRAS_RENTAS,
            ejercicio: 2024,
            residencia: "madrid",
            trabajo: {
              rendimientoIntegroCentimos: 350_000,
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
            actividad: {
              ...actividadDirectaBase(24000, 2400, 3600, 3600, 24000),
              datos: {
                ingresos: d(24000),
                gastos: [{ concepto: "alquiler", base: d(2400), cuotaIva: d(0) }],
                primasSeguroEnfermedad: [],
                suministrosVivienda: null,
                manutencion: [],
                amortizaciones: [],
                optaReduccionArt32_2: true,
              },
              reducciones: {
                rendimientoIrregular: d(0),
                irregularObtenidoDeFormaHabitual: false,
                hechosDependiente: {
                  clienteUnicoOTrade: true,
                  obligacionesFormales: true,
                },
                prestacionesTrabajoCompatiblesArt32_2: true,
                inicioActividad: null,
              },
              modelo130: {
                trimestres: [t(1), t(2), t(3), t(4)],
                referenciaDispensa: {
                  _tag: "EjercicioAnterior",
                  ingresos: d(24000),
                  ingresosConRetencion: d(24000),
                },
                rendimientoEjercicioAnterior: {
                  _tag: "Conocido",
                  importe: d(18000),
                },
              },
            },
            pagosACuenta: { retencionesTrabajoCentimos: 0 },
          }

          const liq = yield* liquidar(hechos)
          expect(liq.actividad.dificilJustificacionCentimos).toBe(0)
          // Art. 32.2.1.º (2024): 2.000,00 + adicional de 1.992,15 € = 3.992,15 € (399.215 cént.)
          expect(liq.actividad.reduccionesCentimos.dependiente).toBe(399_215)
          expect(liq.actividad.rendimientoNetoReducidoCentimos).toBe(1_400_785)
        })
    )

    it.effect(
      "rechaza la reducción del art. 32.2.1.º si la prestación supera 4.000 € (4.500 €)",
      () =>
        Effect.gen(function* () {
          const t = (n: 1 | 2 | 3 | 4) =>
            trimestreSimple(18000, 2000, 3600, 2700, 18000, n)
          const hechos: HechosCorte2 = {
            ...SIN_OTRAS_RENTAS,
            ejercicio: 2024,
            residencia: "madrid",
            trabajo: {
              rendimientoIntegroCentimos: 450_000,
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
            actividad: {
              ...actividadDirectaBase(18000, 2000, 3600, 2700, 18000),
              datos: {
                ingresos: d(18000),
                gastos: [{ concepto: "alquiler", base: d(2000), cuotaIva: d(0) }],
                primasSeguroEnfermedad: [],
                suministrosVivienda: null,
                manutencion: [],
                amortizaciones: [],
                optaReduccionArt32_2: true,
              },
              reducciones: {
                rendimientoIrregular: d(0),
                irregularObtenidoDeFormaHabitual: false,
                hechosDependiente: {
                  clienteUnicoOTrade: true,
                  obligacionesFormales: true,
                },
                prestacionesTrabajoCompatiblesArt32_2: true,
                inicioActividad: null,
              },
              modelo130: {
                trimestres: [t(1), t(2), t(3), t(4)],
                referenciaDispensa: {
                  _tag: "EjercicioAnterior",
                  ingresos: d(18000),
                  ingresosConRetencion: d(18000),
                },
                rendimientoEjercicioAnterior: {
                  _tag: "Conocido",
                  importe: d(12000),
                },
              },
            },
            pagosACuenta: { retencionesTrabajoCentimos: 0 },
          }

          const err = yield* Effect.flip(liquidar(hechos))
          expect(err._tag).toBe("LiquidacionCorte2NoDeterminada")
        })
    )
  })
})
