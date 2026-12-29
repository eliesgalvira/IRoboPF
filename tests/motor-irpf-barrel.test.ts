// El test recorre el grafo de imports locales del barrel para certificar pureza de navegador.
// @effect-diagnostics effect/nodeBuiltinImport:off
import { existsSync, readFileSync, statSync } from "node:fs"
import { dirname, resolve } from "node:path"

import Decimal from "decimal.js"
import { Effect, Exit, Option } from "effect"
import { describe, expect, it } from "@effect/vitest"

import {
  DEVENGO_ORDINARIO,
  SANITARIA_EXENTA_IVA,
  crearMotorIrpf,
  estadoModelo100,
  numeroCasillaUnificada,
  resumenCoberturaProcedencia,
  sinDiscapacidad,
  sinMovilidad,
  todoElTrabajo,
  type EntradaRetencionTrabajo,
  type HechosCorte1,
  type HechosCorte2,
  type TrimestreCorte2,
} from "../lib/dominio/irpf"

const RUTA_RAIZ = resolve(import.meta.dirname, "..")

const IMPORT_RE =
  /(?:^|\n)\s*(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']/g

const MODULOS_NODE_PROHIBIDOS = new Set([
  "assert",
  "buffer",
  "child_process",
  "cluster",
  "crypto",
  "dgram",
  "dns",
  "fs",
  "http",
  "http2",
  "https",
  "inspector",
  "module",
  "net",
  "os",
  "path",
  "perf_hooks",
  "process",
  "readline",
  "stream",
  "tls",
  "tty",
  "url",
  "util",
  "v8",
  "vm",
  "worker_threads",
  "zlib",
])

const resolverArchivoLocal = (
  origen: string,
  especificador: string
): string | null => {
  const base = resolve(dirname(origen), especificador)
  const candidatos = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    resolve(base, "index.ts"),
    resolve(base, "index.tsx"),
  ]
  for (const candidato of candidatos) {
    if (
      existsSync(candidato) &&
      statSync(candidato).isFile() &&
      !candidato.endsWith(".json")
    ) {
      return candidato
    }
  }
  return null
}

const recopilarImportsProhibidos = (
  puntosEntrada: ReadonlyArray<string>
): ReadonlyArray<{
  readonly archivo: string
  readonly especificador: string
}> => {
  const visitados = new Set<string>()
  const cola = [...puntosEntrada]
  const hallazgos: Array<{
    readonly archivo: string
    readonly especificador: string
  }> = []

  while (cola.length > 0) {
    const actual = cola.shift()
    if (actual === undefined || visitados.has(actual)) continue
    visitados.add(actual)

    const codigo = readFileSync(actual, "utf8")
    for (const match of codigo.matchAll(IMPORT_RE)) {
      const especificador = match[1]
      if (especificador === undefined) continue

      if (
        especificador.startsWith("node:") ||
        especificador.startsWith("next/") ||
        especificador === "next" ||
        MODULOS_NODE_PROHIBIDOS.has(especificador)
      ) {
        hallazgos.push({ archivo: actual, especificador })
        continue
      }

      if (especificador.startsWith(".")) {
        const destino = resolverArchivoLocal(actual, especificador)
        if (destino !== null && !visitados.has(destino)) {
          cola.push(destino)
        }
      }
    }
  }

  return hallazgos
}

const d = (valor: Decimal.Value) => new Decimal(valor)

const HECHOS_N024_2025: HechosCorte1 = {
  ejercicio: 2025,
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
}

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

const HECHOS_AUTONOMO_MADRID_2025: HechosCorte2 = (() => {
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

const retencionLaPalma = (
  anio: 2025 | 2026,
  fechaPago: string
): EntradaRetencionTrabajo => ({
  anio,
  fechaPago: Option.some(fechaPago),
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
})

describe("API pública del motor IRPF (lib/dominio/irpf/index.ts)", () => {
  it("el grafo completo del barrel y de la exportación es 100 % puro de navegador (0 imports Node/Next.js)", () => {
    const hallazgos = recopilarImportsProhibidos([
      resolve(RUTA_RAIZ, "lib/dominio/irpf/index.ts"),
      resolve(RUTA_RAIZ, "lib/export/auditoria-liquidacion-unificada.ts"),
    ])

    expect(hallazgos).toEqual([])
  })

  it.effect(
    "crearMotorIrpf compila CatalogoNormativo.layer una vez y liquida ingreso, devolución, autónomo y retención",
    () =>
      Effect.acquireUseRelease(
        Effect.sync(() => crearMotorIrpf()),
        (motor) =>
          Effect.gen(function* () {
            const cat1 = yield* Effect.promise(() => motor.catalogo())
            const cat2 = yield* Effect.promise(() => motor.catalogo())
            expect(cat1.identidad).toBe(cat2.identidad)
            expect(cat1.identidad).toMatch(/^[0-9a-f]{64}$/)

            const ingreso = yield* Effect.promise(() =>
              motor.liquidarAnual({
                declaracion: {
                  _tag: "General",
                  hechos: HECHOS_N024_2025,
                  pagosACuenta: [
                    {
                      clase: "rendimientos_trabajo",
                      importe: d("5000.00"),
                      origen: "certificado-2025",
                    },
                  ],
                },
              })
            )
            expect(ingreso.estadoModelo100).toBe("definitivo")
            expect(ingreso.cuotaLiquidaTotalCentimos).toBe(581_100)
            expect(ingreso.resultadoDeclaracionCentimos).toBe(81_100)
            expect(ingreso.sentido).toBe("a_ingresar")
            expect(
              numeroCasillaUnificada(2025, "resultado_declaracion")
            ).toBe("0670")
            expect(estadoModelo100(2026)).toBe("provisional")

            const devolucion = yield* Effect.promise(() =>
              motor.liquidarAnual({
                declaracion: {
                  _tag: "General",
                  hechos: HECHOS_N024_2025,
                  pagosACuenta: [
                    {
                      clase: "rendimientos_trabajo",
                      importe: d("6500.00"),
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

            const autonomo = yield* Effect.promise(() =>
              motor.liquidarAnual({
                declaracion: {
                  _tag: "ConActividad",
                  hechos: HECHOS_AUTONOMO_MADRID_2025,
                },
              })
            )
            expect(autonomo.corte2).not.toBeNull()
            expect(autonomo.modelo100.casillas.length).toBeGreaterThan(20)

            const retLaPalma2026 = yield* Effect.promise(() =>
              motor.simularRetencionExit(retencionLaPalma(2026, "2026-12-15"))
            )
            expect(Exit.isSuccess(retLaPalma2026)).toBe(true)
            if (Exit.isSuccess(retLaPalma2026)) {
              expect(
                retLaPalma2026.value.importeAnual.liquidado.toFixed(2)
              ).toBe("120.00")
            }

            const retLaPalmaJun2025 = yield* Effect.promise(() =>
              motor.simularRetencionExit(retencionLaPalma(2025, "2025-06-15"))
            )
            expect(Exit.isSuccess(retLaPalmaJun2025)).toBe(true)
            if (Exit.isSuccess(retLaPalmaJun2025)) {
              expect(
                retLaPalmaJun2025.value.importeAnual.liquidado.toFixed(2)
              ).toBe("300.00")
            }

            const falloTipado = yield* Effect.promise(() =>
              motor.liquidarAnualExit({
                declaracion: {
                  _tag: "General",
                  hechos: {
                    ...HECHOS_N024_2025,
                    devengo: {
                      _tag: "Fallecimiento",
                      fecha: { anio: 2024, mes: 6, dia: 1 },
                    },
                  },
                },
              })
            )
            expect(Exit.isFailure(falloTipado)).toBe(true)

            const proc = resumenCoberturaProcedencia()
            expect(proc.etapasFaltantes).toEqual([])
            expect(proc.pasos).toBe(11)
          }),
        (motor) => Effect.promise(() => motor.dispose())
      )
  )
})
