// @effect-diagnostics effect/strictEffectProvide:off
import Decimal from "decimal.js"
import { Effect } from "effect"
import { describe, expect, it } from "@effect/vitest"

import { CatalogoNormativo } from "../../lib/catalogo/catalogo-normativo"
import type { FechaCivil } from "../../lib/dominio/irpf/autonomos/evidencia"
import { calcularModelo130 } from "../../lib/dominio/irpf/autonomos/modelo-130"
import { FISIOTERAPIA } from "../../lib/dominio/irpf/autonomos/perfiles-actividad"
import { calcularCotizacionBaseElegida } from "../../lib/dominio/irpf/autonomos/reta"
import { calcularRetencion } from "../../lib/dominio/irpf/autonomos/retenciones"
import { sinDiscapacidad } from "../../lib/dominio/irpf/caso-fiscal-anual"
import {
  liquidarCorte2Autonomo,
  type TrimestreCorte2,
} from "../../lib/dominio/irpf/liquidar-corte2"
import { DEVENGO_ORDINARIO } from "../../lib/dominio/irpf/trabajo/traza-normativa"

const catalogo = await Effect.runPromise(
  CatalogoNormativo.asEffect().pipe(Effect.provide(CatalogoNormativo.layer))
)

const d = (v: Decimal.Value) => new Decimal(v)
const fecha = (iso: string) => iso as FechaCivil

describe("P18 · Histórico RETA 2012-2021, Modelo 130 2012-2014 y retenciones pre-12-07-2015", () => {
  describe("RETA base elegida 2012-2021", () => {
    it("2012 con IT sin AT/EP (29,90 % por 0,1 % obligatorio Orden ESS/184/2012 art. 15) y sin IT sin AT/EP (26,60 %)", () => {
      // Regresión Orden ESS/184/2012 art. 15: con IT y sin AT/EP aplica 29,80 % + 0,10 % = 29,90 %.
      // Sobre base 1.000 € → 299 € (no 298 €).
      const baseMil2012 = calcularCotizacionBaseElegida({
        ejercicio: 2012,
        edadA1DeEnero: 35,
        basesMensuales: [d("1000")],
        coberturaIt: true,
      })
      expect(baseMil2012._tag).toBe("Calculado")
      if (baseMil2012._tag === "Calculado") {
        expect(baseMil2012.valor.tipoTotal).toEqual(d("29.9"))
        expect(baseMil2012.valor.cuotasMensuales[0]).toEqual(d("299"))
      }

      const conIt = calcularCotizacionBaseElegida({
        ejercicio: 2012,
        edadA1DeEnero: 35,
        basesMensuales: Array.from({ length: 12 }, () => d("850.20")),
        coberturaIt: true,
      })
      expect(conIt._tag).toBe("Calculado")
      if (conIt._tag === "Calculado") {
        // 850,20 × 29,90 % = 254,2098 -> 254,21 €/mes × 12 = 3.050,52 €
        expect(conIt.valor.tipoTotal).toEqual(d("29.9"))
        expect(conIt.valor.cuotasMensuales[0]).toEqual(d("254.21"))
        expect(conIt.valor.cuotaAnual).toEqual(d("3050.52"))
      }

      const sinIt = calcularCotizacionBaseElegida({
        ejercicio: 2012,
        edadA1DeEnero: 35,
        basesMensuales: Array.from({ length: 12 }, () => d("850.20")),
        coberturaIt: false,
      })
      expect(sinIt._tag).toBe("Calculado")
      if (sinIt._tag === "Calculado") {
        // 850,20 × 26,60 % = 226,1532 -> 226,15 €/mes × 12 = 2.713,80 €
        expect(sinIt.valor.tipoTotal).toEqual(d("26.6"))
        expect(sinIt.valor.cuotasMensuales[0]).toEqual(d("226.15"))
        expect(sinIt.valor.cuotaAnual).toEqual(d("2713.8"))
      }
    })

    it("2013 y 2014 validan límites de mayores de 48 años (925,80-1.888,80 y 944,40-1.926,60)", () => {
      const r2013Ok = calcularCotizacionBaseElegida({
        ejercicio: 2013,
        edadA1DeEnero: 50,
        basesMensuales: [d("925.80")],
      })
      expect(r2013Ok._tag).toBe("Calculado")

      const r2013Bajo = calcularCotizacionBaseElegida({
        ejercicio: 2013,
        edadA1DeEnero: 50,
        basesMensuales: [d("900.00")],
      })
      expect(r2013Bajo._tag).toBe("Incompleto")

      const r2014Alto = calcularCotizacionBaseElegida({
        ejercicio: 2014,
        edadA1DeEnero: 50,
        basesMensuales: [d("1927.00")],
      })
      expect(r2014Alto._tag).toBe("Incompleto")
    })

    it("2017 y 2018 respetan el cambio de base mínima a mitad de ejercicio (julio 2017 y agosto 2018)", () => {
      // En julio 2017 sube de 893,10 a 919,80 €
      const r2017 = calcularCotizacionBaseElegida({
        ejercicio: 2017,
        edadA1DeEnero: 40,
        basesMensuales: [
          ...Array.from({ length: 6 }, () => d("893.10")),
          ...Array.from({ length: 6 }, () => d("919.80")),
        ],
      })
      expect(r2017._tag).toBe("Calculado")

      const r2017Invalido = calcularCotizacionBaseElegida({
        ejercicio: 2017,
        edadA1DeEnero: 40,
        basesMensuales: Array.from({ length: 12 }, () => d("893.10")),
      })
      expect(r2017Invalido._tag).toBe("Incompleto")

      // En agosto 2018 sube de 919,80 a 932,70 €
      const r2018 = calcularCotizacionBaseElegida({
        ejercicio: 2018,
        edadA1DeEnero: 40,
        basesMensuales: [
          ...Array.from({ length: 7 }, () => d("919.80")),
          ...Array.from({ length: 5 }, () => d("932.70")),
        ],
      })
      expect(r2018._tag).toBe("Calculado")
    })

    it("2019 (30 %), 2020 (30,30 %) y 2021 (30,60 %) exigen cobertura obligatoria de IT (RDL 28/2018)", () => {
      const r2019 = calcularCotizacionBaseElegida({
        ejercicio: 2019,
        edadA1DeEnero: 36,
        basesMensuales: Array.from({ length: 12 }, () => d("944.40")),
      })
      expect(r2019._tag).toBe("Calculado")
      if (r2019._tag === "Calculado") {
        // 944,40 × 30 % = 283,32 €/mes × 12 = 3.399,84 €
        expect(r2019.valor.cuotasMensuales[0]).toEqual(d("283.32"))
        expect(r2019.valor.cuotaAnual).toEqual(d("3399.84"))
      }

      const r2020 = calcularCotizacionBaseElegida({
        ejercicio: 2020,
        edadA1DeEnero: 36,
        basesMensuales: [d("944.40")],
      })
      expect(r2020._tag).toBe("Calculado")
      if (r2020._tag === "Calculado") {
        // 944,40 × 30,30 % = 286,1532 -> 286,15 €
        expect(r2020.valor.cuotasMensuales[0]).toEqual(d("286.15"))
      }

      const r2021Ene = calcularCotizacionBaseElegida({
        ejercicio: 2021,
        edadA1DeEnero: 36,
        basesMensuales: [d("944.40")],
      })
      expect(r2021Ene._tag).toBe("Calculado")
      if (r2021Ene._tag === "Calculado") {
        // Enero 2021: 944,40 × 30,60 % = 288,9864 -> 288,99 €
        expect(r2021Ene.valor.cuotasMensuales[0]).toEqual(d("288.99"))
      }

      // Regresión RDL 2/2021 DT 4.ª: en feb–ago 2021 aplica 30,30 % (base 1.000 € → 303 €, no 306 €).
      const r2021FebAgo = calcularCotizacionBaseElegida({
        ejercicio: 2021,
        edadA1DeEnero: 36,
        mesInicio: 2,
        basesMensuales: Array.from({ length: 7 }, () => d("1000")),
      })
      expect(r2021FebAgo._tag).toBe("Calculado")
      if (r2021FebAgo._tag === "Calculado") {
        expect(r2021FebAgo.valor.tipoTotal).toEqual(d("30.3"))
        expect(r2021FebAgo.valor.cuotasMensuales).toEqual(
          Array.from({ length: 7 }, () => d("303"))
        )
        expect(r2021FebAgo.valor.cuotaAnual).toEqual(d("2121"))
      }

      const sinIt2019 = calcularCotizacionBaseElegida({
        ejercicio: 2019,
        edadA1DeEnero: 36,
        basesMensuales: [d("944.40")],
        coberturaIt: false,
      })
      expect(sinIt2019._tag).toBe("Incompleto")
    })
  })

  describe("Retenciones profesionales históricas 2012-2015", () => {
    it("aplica los tramos exactos 15 %/7 % (ene-ago 2012), 21 %/9 % (sep 2012-dic 2014), 15 % (<15.000 € desde 05-07-2014) y 19 %/9 % (ene-jul 2015)", () => {
      const casos: ReadonlyArray<{
        readonly f: string
        readonly inicio: boolean
        readonly menor15k?: boolean
        readonly comunicado?: boolean
        readonly ceuta?: boolean
        readonly esperadoTipo: string
      }> = [
        { f: "2012-06-15", inicio: false, esperadoTipo: "15" },
        { f: "2012-06-15", inicio: true, esperadoTipo: "7" },
        { f: "2012-09-01", inicio: false, esperadoTipo: "21" },
        { f: "2012-09-01", inicio: true, esperadoTipo: "9" },
        { f: "2014-07-04", inicio: false, menor15k: true, comunicado: true, esperadoTipo: "21" },
        // Regresión RDL 8/2014 art. 122.3: sin comunicación acreditada al pagador → 21 % (210 € sobre 1.000 €), no 15 %.
        { f: "2014-07-05", inicio: false, menor15k: true, comunicado: false, esperadoTipo: "21" },
        { f: "2014-07-05", inicio: false, menor15k: true, comunicado: true, esperadoTipo: "15" },
        { f: "2015-03-15", inicio: false, esperadoTipo: "19" },
        { f: "2015-03-15", inicio: true, esperadoTipo: "9" },
        { f: "2015-03-15", inicio: false, menor15k: true, comunicado: true, esperadoTipo: "15" },
        { f: "2015-03-15", inicio: false, ceuta: true, esperadoTipo: "9.5" },
      ]

      for (const c of casos) {
        const res = calcularRetencion({
          fecha: fecha(c.f),
          pagador: "obligado-a-retener",
          territorio: c.ceuta === true ? "ceuta-melilla" : "general",
          ingresoIntegro: d(1000),
          inicio: c.inicio
            ? {
                ejercicioInicio: Number(c.f.slice(0, 4)) as 2012 | 2015,
                sinActividadProfesionalAnioAnterior: true,
                comunicadoAlPagador: true,
              }
            : null,
          ...(c.menor15k === true
            ? { ingresosProfesionalesMenores15000: true }
            : {}),
          ...(c.comunicado === true
            ? { comunicadoTipoReducidoAlPagador: true }
            : {}),
        })
        expect(res._tag, c.f).toBe("Calculado")
        if (res._tag === "Calculado") {
          expect(res.valor.tipo, c.f).toEqual(d(c.esperadoTipo))
          if (c.f === "2014-07-05" && c.comunicado === false) {
            expect(res.valor.importe).toEqual(d("210"))
          }
        }
      }
    })
  })

  describe("Modelo 130 2012-2014 y conciliación anual en Corte 2", () => {
    it("calcula Modelo 130 en 2012 con minoración de 100 € y tipo del 10 % en Ceuta/Melilla", () => {
      const m = calcularModelo130({
        ejercicio: 2012,
        naturaleza: "profesional",
        trimestres: [
          {
            rendimiento: {
              territorio: "ceuta-melilla",
              modalidad: "normal",
              regimenIva: FISIOTERAPIA.regimenIva,
              ingresos: d(4000),
              gastos: [],
              cuotasSeguridadSocial: d(0),
              primasSeguroEnfermedad: [],
              suministrosVivienda: null,
              manutencion: [],
              amortizaciones: [],
              optaReduccionArt32_2: false,
            },
            rendimientoIrregularAcumulado: d(0),
            retencionesAcumuladas: d(0),
            ingresosConRetencionAcumulados: d(0),
          },
        ],
        referenciaDispensa: {
          _tag: "EjercicioAnterior",
          ingresos: d(10000),
          ingresosConRetencion: d(0),
        },
        rendimientoEjercicioAnterior: { _tag: "Conocido", importe: d(8000) },
        irregularObtenidoDeFormaHabitual: false,
      })
      expect(m._tag).toBe("Calculado")
      if (m._tag === "Calculado") {
        // 10 % de 4.000 = 400 € − 100 € minoración = 300 €
        expect(m.valor.trimestres[0]!.pagoSinMinoracion).toEqual(d("400"))
        expect(m.valor.trimestres[0]!.minoracion).toEqual(d("100"))
        expect(m.valor.trimestres[0]!.aIngresar).toEqual(d("300"))
      }

      // Regresión RIRPF histórico art. 110.3.c (2012-2014): si T1 supera 12.000 € acumulados
      // (p. ej. 15.000 € con 8.000 € el año anterior) no procede la minoración de 100 € → 3.000 € (no 2.900 €).
      const mSupera12k = calcularModelo130({
        ejercicio: 2012,
        naturaleza: "profesional",
        trimestres: [
          {
            rendimiento: {
              territorio: "general",
              modalidad: "normal",
              regimenIva: FISIOTERAPIA.regimenIva,
              ingresos: d(15000),
              gastos: [],
              cuotasSeguridadSocial: d(0),
              primasSeguroEnfermedad: [],
              suministrosVivienda: null,
              manutencion: [],
              amortizaciones: [],
              optaReduccionArt32_2: false,
            },
            rendimientoIrregularAcumulado: d(0),
            retencionesAcumuladas: d(0),
            ingresosConRetencionAcumulados: d(0),
          },
        ],
        referenciaDispensa: {
          _tag: "EjercicioAnterior",
          ingresos: d(10000),
          ingresosConRetencion: d(0),
        },
        rendimientoEjercicioAnterior: { _tag: "Conocido", importe: d(8000) },
        irregularObtenidoDeFormaHabitual: false,
      })
      expect(mSupera12k._tag).toBe("Calculado")
      if (mSupera12k._tag === "Calculado") {
        expect(mSupera12k.valor.trimestres[0]!.pagoSinMinoracion).toEqual(d("3000"))
        expect(mSupera12k.valor.trimestres[0]!.minoracion).toEqual(d("0"))
        expect(mSupera12k.valor.trimestres[0]!.aIngresar).toEqual(d("3000"))
      }
    })

    it.effect(
      "liquida autónomo 2014 completo en Corte 2 conciliando RETA 2014, retenciones 21 % y Modelo 130 sin doble cómputo",
      () =>
        Effect.gen(function* () {
          // RETA 2014 sin AT/EP (base mínima 875,70 €, 29,80 % + 0,10 % = 29,90 %): 261,83 €/mes × 12 = 3.141,96 €
          const reta2014 = calcularCotizacionBaseElegida({
            ejercicio: 2014,
            edadA1DeEnero: 36,
            basesMensuales: Array.from({ length: 12 }, () => d("875.70")),
          })
          expect(reta2014._tag).toBe("Calculado")
          const cuotaRetaAnual =
            reta2014._tag === "Calculado" ? reta2014.valor.cuotaAnual : d(0)
          expect(cuotaRetaAnual).toEqual(d("3141.96"))

          // Actividad 2014: ingresos 36.000 € (12.000 € retenidos al 21 % = 2.520 €), gastos 6.000 € + RETA 3.131,52 €
          const tr = (n: 1 | 2 | 3 | 4): TrimestreCorte2 => {
            const f = d(n).div(4)
            return {
              rendimiento: {
                ingresos: f.mul(36000),
                gastos: [{ concepto: "alquiler", base: f.mul(6000), cuotaIva: d(0) }],
                cuotasSeguridadSocial: cuotaRetaAnual.mul(f),
                primasSeguroEnfermedad: [],
                suministrosVivienda: null,
                manutencion: [],
                amortizaciones: [],
              },
              rendimientoIrregularAcumulado: d(0),
              retencionesAcumuladas: f.mul(2520),
              ingresosConRetencionAcumulados: f.mul(12000),
            }
          }

          const liq = yield* liquidarCorte2Autonomo({
            ejercicio: 2014,
            residencia: "madrid",
            devengo: DEVENGO_ORDINARIO,
            contribuyente: { edad: 36, discapacidad: sinDiscapacidad },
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
            actividad: {
              perfil: FISIOTERAPIA,
              metodo: "directa-simplificada",
              enAtribucionRentas: false,
              datos: {
                ingresos: d(36000),
                gastos: [{ concepto: "alquiler", base: d(6000), cuotaIva: d(0) }],
                primasSeguroEnfermedad: [],
                suministrosVivienda: null,
                manutencion: [],
                amortizaciones: [],
                optaReduccionArt32_2: false,
              },
              reta: {
                cuotasPagadas: cuotaRetaAnual,
                basesProvisionales: null,
              },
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
                trimestres: [tr(1), tr(2), tr(3), tr(4)],
                referenciaDispensa: {
                  _tag: "EjercicioAnterior",
                  ingresos: d(36000),
                  ingresosConRetencion: d(12000),
                },
                rendimientoEjercicioAnterior: {
                  _tag: "Conocido",
                  importe: d(24000),
                },
              },
            },
            pagosACuenta: { retencionesTrabajoCentimos: 0 },
          }).pipe(Effect.provideService(CatalogoNormativo, catalogo))

          // En 2014 no existía tope de 2.000 € de difícil justificación (5 % íntegro)
          // Previo = 36.000 - 9.141,96 = 26.858,04 € -> 5 % = 1.342,902 -> 1.342,90 € -> neto = 25.515,14 €
          expect(liq.actividad.cuotasRetaCentimos).toBe(314_196)
          expect(liq.actividad.rendimientoNetoCentimos).toBe(2_551_514)
          expect(liq.pagosACuenta.retencionesActividadCentimos).toBe(252_000)
          // 20 % de 25.515,14 = 5.103,028 -> 5.103,03 € - 2.520 € retenciones = 2.583,03 € en pagos fraccionados
          expect(liq.pagosACuenta.pagosFraccionadosCentimos).toBe(258_303)
          expect(liq.cuotaDiferencialCentimos).toBe(
            liq.cuotaLiquidaTotalCentimos - liq.pagosACuenta.totalCentimos
          )
        })
    )
  })
})
