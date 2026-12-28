// @effect-diagnostics effect/strictEffectProvide:off
import Decimal from "decimal.js"
import { Effect, Option } from "effect"
import { assert, describe, expect, it } from "@effect/vitest"

import { CatalogoNormativo } from "../lib/catalogo/catalogo-normativo"
import { FISIOTERAPIA } from "../lib/dominio/irpf/autonomos/perfiles-actividad"
import { sinDiscapacidad } from "../lib/dominio/irpf/caso-fiscal-anual"
import type { CasillaCalculada } from "../lib/dominio/irpf/cuota-diferencial/cierre-cuota-diferencial"
import { liquidarAnualUnificada } from "../lib/dominio/irpf/liquidar-anual-unificada"
import type { HechosCorte1 } from "../lib/dominio/irpf/liquidar-corte1"
import type {
  HechosCorte2,
  TrimestreCorte2,
} from "../lib/dominio/irpf/liquidar-corte2"
import {
  sinMovilidad,
  todoElTrabajo,
} from "../lib/dominio/irpf/trabajo/rendimiento-trabajo"
import { DEVENGO_ORDINARIO } from "../lib/dominio/irpf/trabajo/traza-normativa"

const catalogo = await Effect.runPromise(
  CatalogoNormativo.asEffect().pipe(Effect.provide(CatalogoNormativo.layer))
)

const d = (valor: Decimal.Value) => new Decimal(valor)

const liquidar = (
  entrada: Parameters<typeof liquidarAnualUnificada>[0]
) =>
  liquidarAnualUnificada(entrada).pipe(
    Effect.provideService(CatalogoNormativo, catalogo)
  )

const casillaPorNumero = (
  casillas: ReadonlyArray<CasillaCalculada>,
  numero: string
) =>
  casillas.find(
    (c) => Option.isSome(c.numero) && c.numero.value === numero
  )

/** Asalariado de Castilla-La Mancha en 2025: íntegro 32.000 €, plan de pensiones 1.000 €. */
const HECHOS_N024: HechosCorte1 = {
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

const gasto = (concepto: string, base: Decimal, cuotaIva: Decimal = d(0)) => ({
  concepto,
  base,
  cuotaIva,
})

const trimestreFisioterapeuta = (numero: 1 | 2 | 3 | 4): TrimestreCorte2 => {
  const fraccion = d(numero).div(4)
  return {
    rendimiento: {
      ingresos: fraccion.mul(46_000),
      gastos: [
        gasto("alquiler de la consulta", fraccion.mul(7200), fraccion.mul(1512)),
        gasto("material sanitario", fraccion.mul(1200), fraccion.mul(252)),
        gasto("seguro de responsabilidad civil", fraccion.mul(300)),
        gasto("colegio profesional", fraccion.mul(240)),
        gasto("gestoría", fraccion.mul(600), fraccion.mul(126)),
      ],
      cuotasSeguridadSocial: d("345.40").mul(3 * numero),
      primasSeguroEnfermedad: [
        { asegurado: "titular", prima: fraccion.mul(600), discapacidad: false },
      ],
      suministrosVivienda: null,
      manutencion: [],
      amortizaciones: [],
    },
    rendimientoIrregularAcumulado: d(0),
    retencionesAcumuladas: fraccion.mul(12_000).mul("0.15"),
    ingresosConRetencionAcumulados: fraccion.mul(12_000),
  }
}

const FISIOTERAPEUTA_MADRID_2025: HechosCorte2 = (() => {
  const anual = trimestreFisioterapeuta(4).rendimiento
  const { cuotasSeguridadSocial, ...datos } = anual
  return {
    ejercicio: 2025,
    residencia: "madrid",
    devengo: DEVENGO_ORDINARIO,
    contribuyente: { edad: 38, discapacidad: sinDiscapacidad },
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
          trimestreFisioterapeuta(1),
          trimestreFisioterapeuta(2),
          trimestreFisioterapeuta(3),
          trimestreFisioterapeuta(4),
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

describe("liquidarAnualUnificada (F8 + F11 + F9 hasta resultado por casilla)", () => {
  it.effect(
    "liquida un ingreso contrastado casilla a casilla en el Modelo 100 de 2025",
    () =>
      Effect.gen(function* () {
        // Cuotas líquidas N024: 2.905,50 € estatal + 2.905,50 € autonómica = 5.811,00 €.
        // Retenciones efectivas del trabajo certificadas: 5.000,00 € → resultado a ingresar 811,00 €.
        const liq = yield* liquidar({
          declaracion: {
            _tag: "General",
            hechos: HECHOS_N024,
            pagosACuenta: [
              {
                clase: "rendimientos_trabajo",
                importe: d("5000.00"),
                origen: "certificado-empresa-2025",
              },
            ],
          },
        })

        expect(liq.sentido).toBe("a_ingresar")
        expect(liq.cuotaLiquidaTotalCentimos).toBe(581_100)
        expect(liq.totalPagosACuentaCentimos).toBe(500_000)
        expect(liq.cuotaDiferencialCentimos).toBe(81_100)
        expect(liq.resultadoDeclaracionCentimos).toBe(81_100)

        expect(casillaPorNumero(liq.casillas, "0585")?.liquidado.toFixed(2)).toBe("2905.50")
        expect(casillaPorNumero(liq.casillas, "0586")?.liquidado.toFixed(2)).toBe("2905.50")
        expect(casillaPorNumero(liq.casillas, "0587")?.liquidado.toFixed(2)).toBe("5811.00")
        expect(casillaPorNumero(liq.casillas, "0595")?.liquidado.toFixed(2)).toBe("5811.00")
        expect(casillaPorNumero(liq.casillas, "0596")?.liquidado.toFixed(2)).toBe("5000.00")
        expect(casillaPorNumero(liq.casillas, "0609")?.liquidado.toFixed(2)).toBe("5000.00")
        expect(casillaPorNumero(liq.casillas, "0610")?.liquidado.toFixed(2)).toBe("811.00")
        expect(casillaPorNumero(liq.casillas, "0670")?.liquidado.toFixed(2)).toBe("811.00")
      })
  )

  it.effect(
    "liquida una devolución contrastada por casilla con límite de devolución del art. 103",
    () =>
      Effect.gen(function* () {
        // Cuota líquida 5.811,00 € − retenciones efectivas 6.500,00 € = cuota diferencial −689,00 €.
        // Deducción maternidad 12 meses sin abono anticipado: 1.200,00 € → resultado −1.889,00 € a devolver.
        // Límite de devolución del art. 103: 6.500,00 + 1.200,00 = 7.700,00 €.
        const liq = yield* liquidar({
          declaracion: {
            _tag: "General",
            hechos: HECHOS_N024,
            pagosACuenta: [
              {
                clase: "rendimientos_trabajo",
                importe: d("6500.00"),
                origen: "certificado-empresa-2025",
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

        expect(liq.sentido).toBe("a_devolver")
        expect(liq.cuotaDiferencialCentimos).toBe(-68_900)
        expect(liq.resultadoDeclaracionCentimos).toBe(-188_900)
        expect(liq.limiteDevolucionArt103Centimos).toBe(770_000)

        expect(casillaPorNumero(liq.casillas, "0595")?.liquidado.toFixed(2)).toBe("5811.00")
        expect(casillaPorNumero(liq.casillas, "0596")?.liquidado.toFixed(2)).toBe("6500.00")
        expect(casillaPorNumero(liq.casillas, "0609")?.liquidado.toFixed(2)).toBe("6500.00")
        expect(casillaPorNumero(liq.casillas, "0610")?.liquidado.toFixed(2)).toBe("-689.00")
        expect(casillaPorNumero(liq.casillas, "0611")?.liquidado.toFixed(2)).toBe("1200.00")
        expect(casillaPorNumero(liq.casillas, "0670")?.liquidado.toFixed(2)).toBe("-1889.00")
      })
  )

  it.effect(
    "separa la simulación de retención del trabajo de los pagos a cuenta efectivos",
    () =>
      Effect.gen(function* () {
        const entradaBase = {
          declaracion: {
            _tag: "General" as const,
            hechos: HECHOS_N024,
            pagosACuenta: [
              {
                clase: "rendimientos_trabajo" as const,
                importe: d("4000.00"),
                origen: "certificado-empresa-2025",
              },
            ],
          },
        }
        const sinSimulacion = yield* liquidar(entradaBase)
        const conSimulacion = yield* liquidar({
          ...entradaBase,
          simulacionRetencionTrabajo: {
            anio: 2025,
            fechaPago: Option.none(),
            mesDevengo: Option.none(),
            diferimientoPagador: Option.none(),
            retribucionesAnuales: d(32_000),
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
            contrato: "general",
            pagosViviendaHabitualConFinanciacionAjena: false,
            rendimientosCeutaMelilla: false,
          },
        })

        // La simulación se calcula como dato informativo, pero nunca altera los pagos efectivos.
        assert(conSimulacion.simulacionRetencion !== null)
        expect(
          conSimulacion.simulacionRetencion.importeAnual.liquidado.gt(0)
        ).toBe(true)
        expect(conSimulacion.totalPagosACuentaCentimos).toBe(400_000)
        expect(conSimulacion.cuotaDiferencialCentimos).toBe(
          sinSimulacion.cuotaDiferencialCentimos
        )
        expect(conSimulacion.resultadoDeclaracionCentimos).toBe(
          sinSimulacion.resultadoDeclaracionCentimos
        )
      })
  )

  it.effect(
    "liquida el perfil autónomo completo conciliando el modelo 130 una sola vez en F9",
    () =>
      Effect.gen(function* () {
        const liq = yield* liquidar({
          declaracion: {
            _tag: "ConActividad",
            hechos: FISIOTERAPEUTA_MADRID_2025,
          },
        })

        assert(liq.corte2 !== null)
        const pagos130Esperados = liq.corte2.pagosACuenta.pagosFraccionadosCentimos
        const retencionesActividadEsperadas =
          liq.corte2.pagosACuenta.retencionesActividadCentimos

        // Casilla 0599 (retenciones actividad) y 0604 (pagos fraccionados 130) conciliadas una sola vez.
        expect(casillaPorNumero(liq.casillas, "0599")?.liquidado.mul(100).toNumber()).toBe(
          retencionesActividadEsperadas
        )
        expect(casillaPorNumero(liq.casillas, "0604")?.liquidado.mul(100).toNumber()).toBe(
          pagos130Esperados
        )
        expect(liq.totalPagosACuentaCentimos).toBe(
          retencionesActividadEsperadas + pagos130Esperados
        )
        expect(liq.cuotaDiferencialCentimos).toBe(
          liq.cuotaLiquidaTotalCentimos - liq.totalPagosACuentaCentimos
        )
        expect(liq.resultadoDeclaracionCentimos).toBe(
          liq.cuotaDiferencialCentimos
        )
        expect(casillaPorNumero(liq.casillas, "0610")?.liquidado.mul(100).toNumber()).toBe(
          liq.cuotaDiferencialCentimos
        )
        expect(casillaPorNumero(liq.casillas, "0670")?.liquidado.mul(100).toNumber()).toBe(
          liq.resultadoDeclaracionCentimos
        )
      })
  )
})
