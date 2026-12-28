import Decimal from "decimal.js"
import { Effect, Option } from "effect"
import { describe, expect, it } from "@effect/vitest"

import {
  cerrarCuotaDiferencial,
  entradaCierreDesdeCuotaLiquida,
} from "../cierre-cuota-diferencial"
import { calcularDeduccionMaternidad } from "../deduccion-maternidad"
import {
  regularizarRetencionTrabajo,
  simularRetencionEspecialPensiones,
  simularRetencionTrabajo,
  type EntradaRetencionTrabajo,
} from "../retencion-trabajo/simulador-retencion-trabajo"

const d = (v: Decimal.Value) => new Decimal(v)

const baseRetencion = (
  anio: EntradaRetencionTrabajo["anio"],
  cambios: Partial<EntradaRetencionTrabajo> = {}
): EntradaRetencionTrabajo => ({
  anio,
  fechaPago: Option.none(),
  mesDevengo: Option.none(),
  diferimientoPagador: Option.none(),
  retribucionesAnuales: d(30000),
  reduccionesIrregulares: d(0),
  cotizaciones: d(1900),
  situacionFamiliar: "situacion3",
  tipoPerceptor: "activo",
  edad: 40,
  discapacidad: {
    grado: "sin_discapacidad",
    asistenciaOMovilidadReducida: false,
  },
  movilidadGeografica: false,
  prolongacionActividadLaboral: false,
  descendientes: [],
  ascendientes: [],
  pensionCompensatoriaConyuge: d(0),
  anualidadesAlimentosHijos: d(0),
  contrato: "general",
  pagosViviendaHabitualConFinanciacionAjena: false,
  rendimientosCeutaMelilla: false,
  ...cambios,
})

describe("P16 · supuestos ampliados de cuota diferencial y retención", () => {
  it.effect(
    "Ceuta y Melilla en fecha de transición 2018 (50 % hasta 4-7-2018 → 60 % desde 5-7-2018) y La Palma 2025 (60 %)",
    () =>
      Effect.gen(function* () {
        const generalAntes = yield* simularRetencionTrabajo(
          baseRetencion(2018, { fechaPago: Option.some("2018-07-04") })
        )
        const ceutaAntes = yield* simularRetencionTrabajo(
          baseRetencion(2018, {
            fechaPago: Option.some("2018-07-04"),
            rendimientosCeutaMelilla: true,
          })
        )
        // Antes de 5-7-2018: reducción del 50 % (tipo × 0,50 truncado a 2 decimales).
        expect(ceutaAntes.tipoRetencion.toFixed(2)).toBe(
          generalAntes.tipoRetencion
            .mul("0.5")
            .toDecimalPlaces(2, Decimal.ROUND_DOWN)
            .toFixed(2)
        )

        const generalDespues = yield* simularRetencionTrabajo(
          baseRetencion(2018, {
            fechaPago: Option.some("2018-07-05"),
            diferimientoPagador: Option.some(false),
          })
        )
        const ceutaDespues = yield* simularRetencionTrabajo(
          baseRetencion(2018, {
            fechaPago: Option.some("2018-07-05"),
            diferimientoPagador: Option.some(false),
            rendimientosCeutaMelilla: true,
          })
        )
        // Desde 5-7-2018: reducción del 60 % (tipo × 0,40 truncado a 2 decimales).
        expect(ceutaDespues.tipoRetencion.toFixed(2)).toBe(
          generalDespues.tipoRetencion
            .mul("0.4")
            .toDecimalPlaces(2, Decimal.ROUND_DOWN)
            .toFixed(2)
        )

        // La Palma 2025 (DA 57.ª.2 LIRPF, RDL 13/2025): sólo desde el 27-11-2025.
        // En diciembre 2025 aplica el 60 % de reducción.
        const general2025 = yield* simularRetencionTrabajo(
          baseRetencion(2025, { fechaPago: Option.some("2025-12-15") })
        )
        const laPalmaDic2025 = yield* simularRetencionTrabajo(
          baseRetencion(2025, {
            fechaPago: Option.some("2025-12-15"),
            rendimientosLaPalma: true,
          })
        )
        expect(laPalmaDic2025.tipoRetencion.toFixed(2)).toBe(
          general2025.tipoRetencion
            .mul("0.4")
            .toDecimalPlaces(2, Decimal.ROUND_DOWN)
            .toFixed(2)
        )

        // En junio 2025 (antes del RDL 13/2025) NO aplica la reducción del 60 %:
        // sobre 2.000 € al 15 % (relación laboral especial) → 300 € (no 120 €).
        const laPalmaJun2025 = yield* simularRetencionTrabajo(
          baseRetencion(2025, {
            fechaPago: Option.some("2025-06-15"),
            retribucionesAnuales: d(2000),
            cotizaciones: d(0),
            contrato: "relacion_laboral_especial",
            rendimientosLaPalma: true,
          })
        )
        expect(laPalmaJun2025.tipoRetencion.toFixed(2)).toBe("15.00")
        expect(laPalmaJun2025.importeAnual.liquidado.toFixed(2)).toBe("300.00")

        // En 2026 (DA 57.ª.2 LIRPF, RDL 23/2026 art. 1): la reducción del 60 % rige desde 10-09-2026.
        // Antes (09-09-2026): 15 % × 2.000 € = 300 €. Desde 10-09-2026 y en 15-12-2026: 6 % × 2.000 € = 120 €.
        const laPalmaAntesRdl23 = yield* simularRetencionTrabajo(
          baseRetencion(2026, {
            fechaPago: Option.some("2026-09-09"),
            retribucionesAnuales: d(2000),
            cotizaciones: d(0),
            contrato: "relacion_laboral_especial",
            rendimientosLaPalma: true,
          })
        )
        expect(laPalmaAntesRdl23.tipoRetencion.toFixed(2)).toBe("15.00")
        expect(laPalmaAntesRdl23.importeAnual.liquidado.toFixed(2)).toBe(
          "300.00"
        )

        const laPalmaInicioRdl23 = yield* simularRetencionTrabajo(
          baseRetencion(2026, {
            fechaPago: Option.some("2026-09-10"),
            diferimientoPagador: Option.some(false),
            retribucionesAnuales: d(2000),
            cotizaciones: d(0),
            contrato: "relacion_laboral_especial",
            rendimientosLaPalma: true,
          })
        )
        expect(laPalmaInicioRdl23.tipoRetencion.toFixed(2)).toBe("6.00")
        expect(laPalmaInicioRdl23.importeAnual.liquidado.toFixed(2)).toBe(
          "120.00"
        )

        const laPalmaDic2026 = yield* simularRetencionTrabajo(
          baseRetencion(2026, {
            fechaPago: Option.some("2026-12-15"),
            retribucionesAnuales: d(2000),
            cotizaciones: d(0),
            contrato: "relacion_laboral_especial",
            rendimientosLaPalma: true,
          })
        )
        expect(laPalmaDic2026.tipoRetencion.toFixed(2)).toBe("6.00")
        expect(laPalmaDic2026.importeAnual.liquidado.toFixed(2)).toBe("120.00")

        const falloSinFecha2026 = yield* Effect.exit(
          simularRetencionTrabajo(
            baseRetencion(2026, {
              retribucionesAnuales: d(2000),
              cotizaciones: d(0),
              contrato: "relacion_laboral_especial",
              rendimientosLaPalma: true,
            })
          )
        )
        expect(falloSinFecha2026._tag).toBe("Failure")

        // Como en 2025, el pagador puede aplicarla desde el mes siguiente: en el
        // resto de junio de 2024 y de septiembre de 2026 hay que decir si lo hace.
        const palma = (fecha: string, difiere: Option.Option<boolean>) =>
          simularRetencionTrabajo(
            baseRetencion(Number(fecha.slice(0, 4)) as 2024 | 2026, {
              fechaPago: Option.some(fecha),
              diferimientoPagador: difiere,
              retribucionesAnuales: d(2000),
              cotizaciones: d(0),
              contrato: "relacion_laboral_especial",
              rendimientosLaPalma: true,
            })
          ).pipe(
            Effect.map(
              (r) =>
                `${r.importeAnual.liquidado.toFixed(2)}${r.diferimientoAplicado ? " diferida" : ""}`
            ),
            Effect.catchTag("EntradaCuotaDiferencialInvalida", (e) =>
              Effect.succeed(e.campo)
            )
          )
        expect([
          yield* palma("2024-06-28", Option.some(true)),
          yield* palma("2024-06-28", Option.some(false)),
          yield* palma("2024-06-30", Option.none()),
          yield* palma("2024-07-01", Option.none()),
          yield* palma("2026-09-15", Option.some(true)),
          yield* palma("2026-09-30", Option.none()),
          yield* palma("2026-10-01", Option.some(true)),
        ]).toEqual([
          "300.00 diferida",
          "120.00",
          "diferimientoPagador",
          "120.00",
          "300.00 diferida",
          "diferimientoPagador",
          "120.00",
        ])

        // Contrato < 1 año en Ceuta 2025: tipo mínimo 2 % × 0,40 = 0,80 %.
        const minCeuta = yield* simularRetencionTrabajo(
          baseRetencion(2025, {
            retribucionesAnuales: d(12000),
            cotizaciones: d(700),
            contrato: "duracion_inferior_al_anio",
            rendimientosCeutaMelilla: true,
          })
        )
        expect(minCeuta.tipoRetencion.toFixed(2)).toBe("0.80")

        // Hasta 2018, Ceuta y Melilla tienen mínimos propios: 8 % y 1 %.
        const especialCeuta2016 = yield* simularRetencionTrabajo(
          baseRetencion(2016, {
            retribucionesAnuales: d(12000),
            cotizaciones: d(700),
            contrato: "relacion_laboral_especial",
            rendimientosCeutaMelilla: true,
          })
        )
        expect(especialCeuta2016.tipoRetencion.toFixed(2)).toBe("8.00")
        const inferiorCeuta2018 = yield* simularRetencionTrabajo(
          baseRetencion(2018, {
            fechaPago: Option.some("2018-09-03"),
            retribucionesAnuales: d(12000),
            cotizaciones: d(700),
            contrato: "duracion_inferior_al_anio",
            rendimientosCeutaMelilla: true,
          })
        )
        expect(inferiorCeuta2018.tipoRetencion.toFixed(2)).toBe("1.00")
        // El mínimo cita la redacción del art. 86.2 que lo fija.
        const redaccionMinimo = (simulacion: typeof especialCeuta2016) =>
          simulacion.traza
            .find((paso) => paso.paso === "tipo_minimo")
            ?.procedencia.referencias.map((referencia) => referencia.redaccion)
        expect(redaccionMinimo(especialCeuta2016)).toEqual(["BOE-A-2014-12730"])
        expect(redaccionMinimo(inferiorCeuta2018)).toEqual(["BOE-A-2014-12730"])
        const artistas2020 = yield* simularRetencionTrabajo(
          baseRetencion(2020, {
            retribucionesAnuales: d(12000),
            cotizaciones: d(700),
            contrato: "relacion_especial_artistas",
          })
        )
        expect(artistas2020.tipoRetencion.toFixed(2)).toBe("15.00")
        expect(redaccionMinimo(artistas2020)).toEqual(["BOE-A-2018-17601"])

        // En 2013 los pasos citan la redacción del art. 86 vigente entonces.
        const especialCeuta2013 = yield* simularRetencionTrabajo(
          baseRetencion(2013, {
            retribucionesAnuales: d(12000),
            cotizaciones: d(700),
            contrato: "relacion_laboral_especial",
            rendimientosCeutaMelilla: true,
          })
        )
        expect(especialCeuta2013.tipoRetencion.toFixed(2)).toBe("8.00")
        const redaccionesArt86 = new Set(
          especialCeuta2013.traza
            .flatMap((paso) => paso.procedencia.referencias)
            .filter((referencia) => referencia.bloque === "a86")
            .map((referencia) => referencia.redaccion)
        )
        expect([...redaccionesArt86]).toEqual(["BOE-A-2013-12771"])
      })
  )

  it.effect(
    "regularización art. 87 RIRPF: recalcula tipo restante y respeta el tope del 47 %",
    () =>
      Effect.gen(function* () {
        const reg = yield* regularizarRetencionTrabajo({
          nuevaSituacion: baseRetencion(2025, {
            retribucionesAnuales: d(45000),
            cotizaciones: d(2500),
          }),
          retencionesYaPracticadas: d(2000),
          retribucionesPendientes: d(20000),
        })
        expect(reg.tipoMaximoAplicable.toNumber()).toBe(47)
        const esperado = reg.nuevaCuotaAnual
          .minus(2000)
          .div(20000)
          .mul(100)
          .toDecimalPlaces(2, Decimal.ROUND_DOWN)
        expect(reg.tipoRegularizado.tipo.toFixed(2)).toBe(esperado.toFixed(2))

        // Regresión art. 87.5 RIRPF: Ceuta/Melilla en 2025 tiene tipo máximo del 19 % (no 18,80 %).
        // Con cuota restante de 2.000 € sobre 10.000 € pendientes (20 % sin tope) → 19 % = 1.900 € (no 1.880 €).
        const simCeuta = yield* simularRetencionTrabajo(
          baseRetencion(2025, {
            retribucionesAnuales: d(60000),
            cotizaciones: d(3000),
            rendimientosCeutaMelilla: true,
          })
        )
        const regCeuta = yield* regularizarRetencionTrabajo({
          nuevaSituacion: baseRetencion(2025, {
            retribucionesAnuales: d(60000),
            cotizaciones: d(3000),
            rendimientosCeutaMelilla: true,
          }),
          retencionesYaPracticadas: simCeuta.importeAnual.liquidado.minus(2000),
          retribucionesPendientes: d(10000),
        })
        expect(regCeuta.cuotaRestante.toFixed(2)).toBe("2000.00")
        expect(regCeuta.tipoMaximoAplicable.toFixed(2)).toBe("19.00")
        expect(regCeuta.tipoRegularizado.tipo.toFixed(2)).toBe("19.00")
        expect(regCeuta.importeRestante.liquidado.toFixed(2)).toBe("1900.00")
      })
  )

  it.effect(
    "procedimiento especial de pensiones (art. 89.A.1.b RIRPF): unifica tipo hasta 22.000 € y rechaza si se supera el límite (18.000 + 12.000 = 30.000 €)",
    () =>
      Effect.gen(function* () {
        const basePensiones = {
          anio: 2025 as const,
          fechaPago: Option.none<string>(),
          mesDevengo: Option.none<1>(),
          diferimientoPagador: Option.none<boolean>(),
          reduccionesIrregulares: d(0),
          cotizaciones: d(0),
          situacionFamiliar: "situacion3" as const,
          edad: 68,
          discapacidad: {
            grado: "sin_discapacidad" as const,
            asistenciaOMovilidadReducida: false,
          },
          movilidadGeografica: false,
          prolongacionActividadLaboral: false,
          descendientes: [],
          ascendientes: [],
          pensionCompensatoriaConyuge: d(0),
          anualidadesAlimentosHijos: d(0),
          contrato: "general" as const,
          pagosViviendaHabitualConFinanciacionAjena: false,
          rendimientosCeutaMelilla: false,
        }
        const res = yield* simularRetencionEspecialPensiones({
          base: basePensiones,
          pagadores: [
            { identificador: "INSS", importeAnual: d(12000) },
            { identificador: "plan-exterior", importeAnual: d(9000) },
          ],
        })
        expect(res.sumaPensiones.toNumber()).toBe(21000)
        expect(res.porPagador).toHaveLength(2)
        const sumaRetenciones = res.porPagador.reduce(
          (a, p) => a.plus(p.retencionAnual.liquidado),
          d(0)
        )
        expect(sumaRetenciones.toFixed(2)).toBe(
          res.retencionTotalAnual.liquidado.toFixed(2)
        )

        // Supera 22.000 € anuales (18.000 + 12.000 = 30.000 €) → fuera del procedimiento especial.
        const err = yield* Effect.flip(
          simularRetencionEspecialPensiones({
            base: basePensiones,
            pagadores: [
              { identificador: "INSS", importeAnual: d(18000) },
              { identificador: "plan-exterior", importeAnual: d(12000) },
            ],
          })
        )
        expect(err._tag).toBe("EntradaCuotaDiferencialInvalida")
      })
  )

  it.effect(
    "incremento de custodia de hijos adoptados/acogidos (art. 81.2) usa la edad real del menor",
    () =>
      Effect.gen(function* () {
        // Inscrito en 2024 (3 años de maternidad 2024-2026), pero nacido el 2022-05-10 →
        // cumple 3 años en mayo 2025; segundo ciclo empieza en septiembre (mes 9) → custodia en ene–ago (8 meses).
        const res = yield* calcularDeduccionMaternidad({
          anio: 2025,
          mesesConAltaSeguridadSocial: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
          abonoAnticipadoPercibido: d(0),
          hijos: [
            {
              identificador: "adop-1",
              vinculo: "adopcion_o_acogimiento",
              fechaNacimientoOInscripcion: "2024-02-01",
              fechaNacimientoMenor: "2022-05-10",
              derechoMinimoDescendientes: true,
              contribuyentesConDerecho: 1,
              cotizacionesPosterioresAlNacimiento: d(3000),
              requisitoDesde2023: {
                _tag: "AlNacimiento",
                via: "alta_seguridad_social",
              },
              mesesConComplementoAyudaInfancia: [],
              derechoTransitorioComplemento2022: false,
              gastosCustodia: Option.some({
                mesesConGastoMesCompleto: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
                gastoEfectivoNoSubvencionado: d(2000),
                mesInicioSegundoCiclo: 9,
              }),
            },
          ],
        })
        expect(res.deduccion.liquidado.toFixed(2)).toBe("1200.00")
        expect(res.hijos[0]?.mesesIncrementoCustodia).toEqual([
          1, 2, 3, 4, 5, 6, 7, 8,
        ])
        expect(res.incrementoCustodia.liquidado.toFixed(2)).toBe("666.67")
      })
  )

  it.effect(
    "atrasos de maternidad 2020–2021 aplicados en 2022 (casillas 1912–1916) y casilla 0669 concilian pagos y devolución",
    () =>
      Effect.gen(function* () {
        const cierre2022 = yield* cerrarCuotaDiferencial(
          entradaCierreDesdeCuotaLiquida({
            anio: 2022,
            cuotaLiquidaEstatalCentimos: 100_000,
            cuotaLiquidaAutonomicaCentimos: 100_000,
            pagosACuenta: [
              {
                clase: "rendimientos_trabajo",
                importe: d(2500),
                origen: "certificado",
              },
            ],
            opciones: {
              atrasosMaternidad2020y2021En2022: {
                importe2020: d(600),
                importe2021: d(800),
              },
            },
          })
        )
        // Cuota diferencial = 2.000 − 2.500 = −500; − 1.400 atrasos = −1.900 a devolver; límite art. 103 = 2.500 + 1.400 = 3.900.
        expect(cierre2022.resultadoDeclaracion.toFixed(2)).toBe("-1900.00")
        expect(cierre2022.limiteDevolucionArt103.toFixed(2)).toBe("3900.00")
        expect(
          cierre2022.casillas.find(
            (c) => c.id === "atrasos_maternidad_2020_2021"
          )?.numero
        ).toEqual(Option.some("1912-1916"))

        // Casilla 0669 en 2025: ajuste por discrepancia de criterio (+250 €).
        const cierre2025 = yield* cerrarCuotaDiferencial(
          entradaCierreDesdeCuotaLiquida({
            anio: 2025,
            cuotaLiquidaEstatalCentimos: 100_000,
            cuotaLiquidaAutonomicaCentimos: 100_000,
            pagosACuenta: [
              {
                clase: "rendimientos_trabajo",
                importe: d(2000),
                origen: "certificado",
              },
            ],
            opciones: {
              ajusteDiscrepanciaCriterio0669: d(250),
            },
          })
        )
        expect(cierre2025.resultadoDeclaracion.toFixed(2)).toBe("250.00")
        expect(
          cierre2025.casillas.find((c) => c.id === "discrepancia_criterio")
            ?.numero
        ).toEqual(Option.some("0669"))

        // Regresión Orden HAC/242/2025: la casilla 0669 no existe antes de 2024 (p. ej. 2023).
        const err2023 = yield* Effect.flip(
          cerrarCuotaDiferencial(
            entradaCierreDesdeCuotaLiquida({
              anio: 2023,
              cuotaLiquidaEstatalCentimos: 100_000,
              cuotaLiquidaAutonomicaCentimos: 100_000,
              pagosACuenta: [
                {
                  clase: "rendimientos_trabajo",
                  importe: d(2000),
                  origen: "certificado",
                },
              ],
              opciones: {
                ajusteDiscrepanciaCriterio0669: d(250),
              },
            })
          )
        )
        expect(err2023._tag).toBe("EntradaCuotaDiferencialInvalida")
      })
  )
})
