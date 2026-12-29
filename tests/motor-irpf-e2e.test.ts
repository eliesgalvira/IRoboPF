import Decimal from "decimal.js"
import { Effect, Option } from "effect"
import { describe, expect, it } from "@effect/vitest"

import {
  DEVENGO_ORDINARIO,
  SANITARIA_EXENTA_IVA,
  VINCULOS_PROCEDENCIA,
  buscarPasosProcedenciaPorEtapa,
  correspondenciaAnualModelo100,
  crearMotorIrpf,
  resumenCoberturaProcedencia,
  sinDiscapacidad,
  sinMovilidad,
  todoElTrabajo,
  type AnioFiscal,
  type HechosCorte1,
  type HechosCorte2,
  type TrimestreCorte2,
} from "../lib/dominio/irpf"
import {
  exportarBufferXlsxLiquidacionUnificada,
  formatearCentimosExacto,
  leerAuditoriaLiquidacionUnificada,
} from "../lib/export/auditoria-liquidacion-unificada"
import { contrastarSuite } from "./contraste/contrastar"
import { coberturaCatalogo, matrizTerminado } from "./contraste/matriz-terminado"
import { MOTOR_CORTE1 } from "./contraste/motor-corte1"
import { cargarSuites } from "./contraste/suites"

const d = (valor: Decimal.Value) => new Decimal(valor)

const hechosN024 = (ejercicio: AnioFiscal): HechosCorte1 => ({
  ejercicio,
  residencia: "castilla-la-mancha",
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
})

const trimestreProfesional = (n: 1 | 2 | 3 | 4): TrimestreCorte2 => {
  const f = d(n).div(4)
  return {
    rendimiento: {
      ingresos: f.mul(46_000),
      gastos: [
        {
          concepto: "alquiler local",
          base: f.mul(7200),
          cuotaIva: f.mul(1512),
        },
        {
          concepto: "material",
          base: f.mul(1200),
          cuotaIva: f.mul(252),
        },
      ],
      cuotasSeguridadSocial: d("345.40").mul(3 * n),
      primasSeguroEnfermedad: [
        { asegurado: "titular", prima: f.mul(600), discapacidad: false },
      ],
      suministrosVivienda: null,
      manutencion: [],
      amortizaciones: [],
    },
    rendimientoIrregularAcumulado: d(0),
    retencionesAcumuladas: f.mul(12_000).mul("0.15"),
    ingresosConRetencionAcumulados: f.mul(12_000),
  }
}

const HECHOS_PROFESIONAL_MADRID_2025: HechosCorte2 = (() => {
  const anual = trimestreProfesional(4).rendimiento
  const { cuotasSeguridadSocial, ...datos } = anual
  return {
    ejercicio: 2025,
    residencia: "madrid",
    devengo: DEVENGO_ORDINARIO,
    contribuyente: { edad: 45, discapacidad: sinDiscapacidad },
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
      perfil: SANITARIA_EXENTA_IVA,
      metodo: "directa-simplificada",
      enAtribucionRentas: false,
      datos: { ...datos, optaReduccionArt32_2: false },
      reta: { cuotasPagadas: cuotasSeguridadSocial, basesProvisionales: null },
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
        trimestres: [
          trimestreProfesional(1),
          trimestreProfesional(2),
          trimestreProfesional(3),
          trimestreProfesional(4),
        ],
        referenciaDispensa: {
          _tag: "EjercicioAnterior",
          ingresos: d(42_000),
          ingresosConRetencion: d(12_000),
        },
        rendimientoEjercicioAnterior: { _tag: "Conocido", importe: d(24_000) },
      },
    },
    pagosACuenta: {
      retencionesTrabajoCentimos: 0,
      otrasRetencionesCentimos: 0,
    },
  }
})()

describe("verificación de cierre del motor fiscal de extremo a extremo", () => {
  it.effect(
    "cierra los mismos perfiles desde el barrel único hasta Modelo 100, procedencia y exportación XLSX reabierta",
    () =>
      Effect.acquireUseRelease(
        Effect.sync(() => crearMotorIrpf()),
        (motor) =>
          Effect.gen(function* () {
            const cat = yield* Effect.promise(() => motor.catalogo())

            // 1. Perfil N024 ingreso 2025 (+811,00 € en casilla 0670)
            const ingreso = yield* Effect.promise(() =>
              motor.liquidarAnual({
                declaracion: {
                  _tag: "General",
                  hechos: hechosN024(2025),
                  pagosACuenta: [
                    {
                      clase: "rendimientos_trabajo",
                      importe: d("5000.00"),
                      origen: "certificado-n024-2025",
                    },
                  ],
                },
              })
            )
            expect(ingreso.cuotaLiquidaTotalCentimos).toBe(581_100)
            expect(ingreso.resultadoDeclaracionCentimos).toBe(81_100)
            expect(ingreso.sentido).toBe("a_ingresar")

            const xlsxIngreso = yield* exportarBufferXlsxLiquidacionUnificada(
              ingreso
            )
            const leidoIngreso =
              yield* leerAuditoriaLiquidacionUnificada(xlsxIngreso)
            expect(leidoIngreso.ejercicio).toBe(2025)
            expect(leidoIngreso.estadoModelo100).toBe("definitivo")
            expect(leidoIngreso.ordenBoe).toBe("BOE-A-2026-7041")
            expect(leidoIngreso.catalogoIdentidadSha256).toBe(cat.identidad)
            expect(leidoIngreso.resultadoDeclaracionCentimos).toBe(81_100)
            expect(leidoIngreso.sentidoResultado).toBe("a_ingresar")
            expect(leidoIngreso.resultadoSigno).toBe("positivo")
            expect(
              leidoIngreso.casillas.find(
                (c) => c.concepto === "resultado_declaracion"
              )
            ).toMatchObject({ casilla: "0670", euros: "811.00" })

            // 2. Perfil N024 devolución 2025 (−1.889,00 € con maternidad art. 81)
            const devolucion = yield* Effect.promise(() =>
              motor.liquidarAnual({
                declaracion: {
                  _tag: "General",
                  hechos: hechosN024(2025),
                  pagosACuenta: [
                    {
                      clase: "rendimientos_trabajo",
                      importe: d("6500.00"),
                      origen: "certificado-n024-2025",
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
                        cotizacionesPosterioresAlNacimiento: d(0),
                        requisitoDesde2023: {
                          _tag: "AlNacimiento",
                          via: "alta_seguridad_social",
                        },
                        mesesConComplementoAyudaInfancia: [],
                        derechoTransitorioComplemento2022: false,
                        gastosCustodia: Option.none(),
                      },
                    ],
                    abonoAnticipadoPercibido: d(0),
                  },
                },
              })
            )
            expect(devolucion.resultadoDeclaracionCentimos).toBe(-188_900)
            expect(devolucion.sentido).toBe("a_devolver")

            const xlsxDev =
              yield* exportarBufferXlsxLiquidacionUnificada(devolucion)
            const leidoDev = yield* leerAuditoriaLiquidacionUnificada(xlsxDev)
            expect(leidoDev.resultadoDeclaracionCentimos).toBe(-188_900)
            expect(leidoDev.sentidoResultado).toBe("a_devolver")
            expect(leidoDev.resultadoSigno).toBe("negativo")
            expect(
              leidoDev.casillas.find(
                (c) => c.concepto === "resultado_declaracion"
              )
            ).toMatchObject({ casilla: "0670", euros: "-1889.00" })

            // 3. Perfil autónomo profesional Madrid 2025
            const autonomo = yield* Effect.promise(() =>
              motor.liquidarAnual({
                declaracion: {
                  _tag: "ConActividad",
                  hechos: HECHOS_PROFESIONAL_MADRID_2025,
                },
              })
            )
            const xlsxAut =
              yield* exportarBufferXlsxLiquidacionUnificada(autonomo)
            const leidoAut = yield* leerAuditoriaLiquidacionUnificada(xlsxAut)
            expect(leidoAut.ejercicio).toBe(2025)
            expect(leidoAut.residencia).toBe("madrid")
            expect(leidoAut.resultadoDeclaracionCentimos).toBe(
              autonomo.resultadoDeclaracionCentimos
            )
            expect(
              leidoAut.casillas.find(
                (c) => c.concepto === "resultado_declaracion"
              )?.euros
            ).toBe(
              formatearCentimosExacto(autonomo.resultadoDeclaracionCentimos)
            )
            expect(leidoAut.casillas.length).toBe(
              autonomo.modelo100.casillas.length
            )

            // 4. Perfil 2026 provisional con simulación de retención La Palma 15/12/2026 (120 €)
            const prov2026 = yield* Effect.promise(() =>
              motor.liquidarAnual({
                declaracion: {
                  _tag: "General",
                  hechos: { ...hechosN024(2026), residencia: "canarias" },
                  pagosACuenta: [],
                },
                simulacionRetencionTrabajo: {
                  anio: 2026,
                  fechaPago: Option.some("2026-12-15"),
                  mesDevengo: Option.none(),
                  diferimientoPagador: Option.none(),
                  retribucionesAnuales: d(2000),
                  reduccionesIrregulares: d(0),
                  cotizaciones: d(0),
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
                  contrato: "relacion_laboral_especial",
                  pagosViviendaHabitualConFinanciacionAjena: false,
                  rendimientosCeutaMelilla: false,
                  rendimientosLaPalma: true,
                },
              })
            )
            expect(prov2026.estadoModelo100).toBe("provisional")
            expect(prov2026.simulacionRetencion).not.toBeNull()
            expect(
              prov2026.simulacionRetencion?.importeAnual.liquidado.toFixed(2)
            ).toBe("120.00")

            const xlsx2026 =
              yield* exportarBufferXlsxLiquidacionUnificada(prov2026)
            const leido2026 = yield* leerAuditoriaLiquidacionUnificada(xlsx2026)
            expect(leido2026.estadoModelo100).toBe("provisional")
            expect(leido2026.ordenBoe).toBeNull()
            expect(leido2026.notaProvisional).not.toBeNull()
            expect(leido2026.casillas.every((c) => c.casilla === null)).toBe(
              true
            )

            // 5. Correspondencia Modelo 100 completa 2012–2025 definitivo + 2026 provisional
            for (const anio of [
              2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022,
              2023, 2024, 2025,
            ] as const) {
              const corr = correspondenciaAnualModelo100(anio)
              expect(corr.estado).toBe("definitivo")
              expect(corr.orden).not.toBeNull()
            }
            expect(correspondenciaAnualModelo100(2026).estado).toBe(
              "provisional"
            )

            // 6. Procedencia sellada: 9 etapas y 11 pasos encadenados vinculados al catálogo K
            const proc = resumenCoberturaProcedencia()
            expect(proc.documentos).toBe(13)
            expect(proc.pasajes).toBe(23)
            expect(proc.pasos).toBe(11)
            expect(proc.etapasFaltantes).toEqual([])
            expect(VINCULOS_PROCEDENCIA).toHaveLength(11)
            expect(buscarPasosProcedenciaPorEtapa("resultado")).toHaveLength(1)
          }),
        (motor) => Effect.promise(() => motor.dispose())
      )
  )

  it.effect(
    "mantiene intactos los marcadores verificados de Open (85), banco (150), suites estatal BOE y Murcia y matriz (1.020)",
    () =>
      Effect.gen(function* () {
        const suites = cargarSuites()
        const cobertura = yield* Effect.promise(() => coberturaCatalogo())

        const ejecutadas = suites.map((s) => ({
          suite: s.suite,
          resultados: contrastarSuite(s.suite, MOTOR_CORTE1),
        }))

        const contar = (nombre: string) => {
          const encontrada = ejecutadas.find((e) => e.suite.nombre === nombre)
          expect(encontrada).toBeDefined()
          const mapa: Record<string, number> = {}
          for (const r of encontrada!.resultados) {
            mapa[r.veredicto] = (mapa[r.veredicto] ?? 0) + 1
          }
          return mapa
        }

        expect(contar("renta-web-open")).toEqual({
          coincide: 19,
          empate_pendiente: 49,
          lectura_pendiente: 17,
        })
        expect(contar("renta-web-open-murcia-2024")).toEqual({
          coincide: 3,
          empate_pendiente: 2,
        })
        expect(contar("banco-normativo-2026-11-29")).toEqual({
          coincide: 128,
          empate_pendiente: 14,
          lectura_pendiente: 1,
          condicionado: 6,
          no_soportado: 1,
        })
        expect(contar("contraste-estatal-boe-2012-2025")).toEqual({
          coincide: 371,
        })

        const matriz = matrizTerminado({ cobertura, suites: ejecutadas })
        expect(matriz.celdas).toHaveLength(1_020)

        const porEstado: Record<string, number> = {}
        for (const c of matriz.celdas) {
          porEstado[c.estado] = (porEstado[c.estado] ?? 0) + 1
        }
        expect(porEstado).toEqual({
          verde_open: 39,
          verde_casilla: 649,
          pendiente: 332,
        })
        expect(porEstado.rojo ?? 0).toBe(0)
        expect(porEstado.sin_cobertura ?? 0).toBe(0)
        expect(
          matriz.celdas.filter(
            (c) =>
              c.ejercicio === 2026 &&
              c.estado === "pendiente" &&
              c.causas.some((k) => k._tag === "EjercicioProvisional")
          )
        ).toHaveLength(68)
      })
  )
})
