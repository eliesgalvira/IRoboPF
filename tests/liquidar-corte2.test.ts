// Liquidación completa de un fisioterapeuta autónomo en estimación directa
// simplificada (Corte 2) sobre el motor y el catálogo C1. Perfiles sintéticos;
// cada importe esperado está calculado a mano en el comentario que lo precede
// con la LIRPF, el RIRPF y las escalas y mínimos del catálogo C1.
// @effect-diagnostics effect/strictEffectProvide:off
import Decimal from "decimal.js"
import { Effect, Option } from "effect"
import { assert, describe, expect, it } from "@effect/vitest"

import { CatalogoNormativo } from "../lib/catalogo/catalogo-normativo"
import {
  AGRICOLA_MODULOS,
  EMPRESARIAL_MODULOS,
  FISIOTERAPIA,
} from "../lib/dominio/irpf/autonomos/perfiles-actividad"
import { diasDelMes } from "../lib/dominio/irpf/autonomos/reta"
import { sinDiscapacidad } from "../lib/dominio/irpf/caso-fiscal-anual"
import type { HechosCorte1 } from "../lib/dominio/irpf/liquidar-corte1"
import {
  type ActividadDirectaCorte2,
  type HechosCorte2,
  liquidarCorte2Autonomo,
  type LiquidacionCorte2,
  type TrimestreCorte2,
} from "../lib/dominio/irpf/liquidar-corte2"
import type { AnioFiscal } from "../lib/dominio/normativa/anio-fiscal"
import {
  sinMovilidad,
  todoElTrabajo,
} from "../lib/dominio/irpf/trabajo/rendimiento-trabajo"
import { DEVENGO_ORDINARIO } from "../lib/dominio/irpf/trabajo/traza-normativa"

const catalogo = await Effect.runPromise(
  CatalogoNormativo.asEffect().pipe(Effect.provide(CatalogoNormativo.layer))
)

const liquidar = (hechos: HechosCorte2) =>
  liquidarCorte2Autonomo(hechos).pipe(
    Effect.provideService(CatalogoNormativo, catalogo)
  )

const fallo = (hechos: HechosCorte2) => Effect.flip(liquidar(hechos))

const d = (valor: Decimal.Value) => new Decimal(valor)

const gasto = (concepto: string, base: Decimal, cuotaIva: Decimal = d(0)) => ({
  concepto,
  base,
  cuotaIva,
})

// Consulta propia, gastos anuales: alquiler 600 + 126 de IVA al mes,
// material sanitario, seguro de responsabilidad civil (exento), colegio y
// gestoría. Con el IVA soportado no deducible suman 11.430 €.
const gastosConsulta = (fraccion: Decimal) => [
  gasto("alquiler de la consulta", fraccion.mul(7200), fraccion.mul(1512)),
  gasto("material sanitario", fraccion.mul(1200), fraccion.mul(252)),
  gasto("seguro de responsabilidad civil", fraccion.mul(300)),
  gasto("colegio profesional", fraccion.mul(240)),
  gasto("gestoría", fraccion.mul(600), fraccion.mul(126)),
]

// Camilla eléctrica de 3.000 + 660 de IVA no deducible al 10 %: 366 € al año,
// 1 € al día en 2024.
const camilla = (diasAfecto: number) => ({
  descripcion: "camilla eléctrica",
  grupo: "instalaciones-mobiliario" as const,
  adquisicion: gasto("camilla eléctrica", d(3000), d(660)),
  coeficiente: d(10),
  diasAfecto,
  diasEjercicio: 366,
})

interface Consulta {
  readonly ejercicio: AnioFiscal
  readonly residencia: HechosCorte1["residencia"]
  readonly ingresos: Decimal.Value
  /** Facturado a una mutua que retiene el 15 %; el resto, a particulares. */
  readonly mutua: number
  readonly cuotaMensualReta: Decimal.Value
  /** Días de afectación acumulados de la camilla por trimestre (solo 2024). */
  readonly camilla: readonly [number, number, number, number] | null
}

const trimestre = (c: Consulta, numero: 1 | 2 | 3 | 4): TrimestreCorte2 => {
  const fraccion = d(numero).div(4)
  return {
    rendimiento: {
      ingresos: fraccion.mul(c.ingresos),
      gastos: gastosConsulta(fraccion),
      cuotasSeguridadSocial: d(c.cuotaMensualReta).mul(3 * numero),
      primasSeguroEnfermedad: [
        { asegurado: "titular", prima: fraccion.mul(600), discapacidad: false },
      ],
      suministrosVivienda: null,
      manutencion: [],
      amortizaciones:
        c.camilla === null ? [] : [camilla(c.camilla[numero - 1]!)],
    },
    rendimientoIrregularAcumulado: d(0),
    retencionesAcumuladas: fraccion.mul(c.mutua).mul("0.15"),
    ingresosConRetencionAcumulados: fraccion.mul(c.mutua),
  }
}

const SIN_OTRAS_RENTAS: Omit<HechosCorte1, "ejercicio" | "residencia"> = {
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
}

type HechosDirecta = Omit<HechosCorte2, "actividad"> & {
  readonly actividad: ActividadDirectaCorte2
}

/** Fisioterapeuta exento de IVA (art. 20.Uno.3.º LIVA) sin otras rentas. */
const fisioterapeuta = (c: Consulta): HechosDirecta => {
  const anual = trimestre(c, 4).rendimiento
  const { cuotasSeguridadSocial, ...datos } = anual
  return {
    ...SIN_OTRAS_RENTAS,
    ejercicio: c.ejercicio,
    residencia: c.residencia,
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
          trimestre(c, 1),
          trimestre(c, 2),
          trimestre(c, 3),
          trimestre(c, 4),
        ],
        // Año anterior: 12.000 de 42.000 con retención (28,6 %), sin dispensa;
        // rendimiento por encima del cuadro de minoración.
        referenciaDispensa: {
          _tag: "EjercicioAnterior",
          ingresos: d(42000),
          ingresosConRetencion: d(12000),
        },
        rendimientoEjercicioAnterior: { _tag: "Conocido", importe: d(24000) },
      },
    },
    pagosACuenta: {
      retencionesTrabajoCentimos: 0,
      otrasRetencionesCentimos: 0,
    },
  }
}

const CATALUNYA_2024: Consulta = {
  ejercicio: 2024,
  residencia: "catalunya",
  // Particulares 30.000 + mutua 12.000.
  ingresos: 42000,
  mutua: 12000,
  // Base provisional 1.000 al 31,3 %.
  cuotaMensualReta: 313,
  camilla: [91, 182, 274, 366],
}

const MADRID_2025: Consulta = {
  ejercicio: 2025,
  residencia: "madrid",
  // Particulares 31.000 + mutua 14.000.
  ingresos: 45000,
  mutua: 14000,
  // Base provisional 1.100 al 31,4 %.
  cuotaMensualReta: "345.40",
  camilla: null,
}

const CATALUNYA_2026: Consulta = {
  ejercicio: 2026,
  residencia: "catalunya",
  // Particulares 32.000 + mutua 12.000.
  ingresos: 44000,
  mutua: 12000,
  cuotaMensualReta: 378,
  camilla: null,
}

const etapas = (liquidacion: LiquidacionCorte2) => [
  ...new Set(liquidacion.pasos.map((p) => p.etapa)),
]

const pagos130 = (liquidacion: LiquidacionCorte2) =>
  liquidacion.pasos
    .filter((p) => p.id.startsWith("modelo130.t"))
    .map((p) => p.centimos)

const pagos131 = (liquidacion: LiquidacionCorte2) =>
  liquidacion.pasos
    .filter((p) => p.id.startsWith("modelo131.t"))
    .map((p) => p.centimos)

const conActividad = (
  hechos: HechosDirecta,
  cambios: Partial<ActividadDirectaCorte2>
): HechosDirecta => ({
  ...hechos,
  actividad: { ...hechos.actividad, ...cambios },
})

/** Parte irregular del art. 32.1 imputada entera en el cuarto trimestre. */
const conIrregular4T = (
  hechos: HechosDirecta,
  irregular: Decimal
): HechosDirecta => {
  const [t1, t2, t3, t4] = hechos.actividad.modelo130.trimestres
  return conActividad(hechos, {
    reducciones: {
      ...hechos.actividad.reducciones,
      rendimientoIrregular: irregular,
    },
    modelo130: {
      ...hechos.actividad.modelo130,
      trimestres: [
        t1,
        t2,
        t3,
        { ...t4, rendimientoIrregularAcumulado: irregular },
      ],
    },
  })
}

/** Actividad iniciada en 2025 sin ninguna otra el año anterior. */
const INICIO_2025 = {
  ejercicioInicio: 2025,
  primerEjercicioPositivo: 2025,
  actividadAnioAnterior: "ninguna",
  ingresosDeAnteriorEmpleador: d(0),
} as const

/** El mismo perfil con el inicio de 2025 y el modelo 130 que le corresponde. */
const inicioEn2025 = (hechos: HechosDirecta): HechosDirecta =>
  conActividad(hechos, {
    reducciones: {
      ...hechos.actividad.reducciones,
      inicioActividad: INICIO_2025,
    },
    modelo130: {
      ...hechos.actividad.modelo130,
      referenciaDispensa: { _tag: "InicioActividad" },
      rendimientoEjercicioAnterior: { _tag: "SinActividad" },
    },
  })

/** Trabajo por cuenta ajena de 15.000 € con la cotización del 6,35 %. */
const TRABAJO_15000: NonNullable<HechosCorte1["trabajo"]> = {
  rendimientoIntegroCentimos: 1_500_000,
  gastos: {
    cotizacionesSeguridadSocialCentimos: 95_250,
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
}

describe("liquidarCorte2Autonomo: fisioterapeuta en estimación directa simplificada", () => {
  it.effect(
    "2024, Cataluña: de la actividad a la cuota diferencial con el modelo 130",
    () =>
      Effect.gen(function* () {
        const liquidacion = yield* liquidar({
          ...fisioterapeuta(CATALUNYA_2024),
          actividad: {
            ...fisioterapeuta(CATALUNYA_2024).actividad,
            reta: {
              cuotasPagadas: d(3756),
              basesProvisionales: Array.from({ length: 12 }, (_, i) => ({
                mes: i + 1,
                baseProvisional: d(1000),
                diasRegularizables: diasDelMes(2024, i + 1),
              })),
            },
          },
        })
        const { actividad, corte1 } = liquidacion

        // Gastos: 11.430 de la consulta (con IVA) + 3.756 de RETA + 500 del
        // seguro de enfermedad (600 limitado a 500) + 366 de amortización.
        expect(actividad.ingresosCentimos).toBe(4_200_000)
        expect(actividad.cuotasRetaCentimos).toBe(375_600)
        expect(actividad.gastosDeduciblesCentimos).toBe(1_605_200)
        // 42.000 − 16.052 = 25.948; 5 % = 1.297,40 (por debajo de 2.000).
        expect(actividad.rendimientoNetoPrevioCentimos).toBe(2_594_800)
        expect(actividad.dificilJustificacionCentimos).toBe(129_740)
        expect(actividad.rendimientoNetoCentimos).toBe(2_465_060)
        // Sin cliente único, sin inicio y con rentas de 24.650,60 ≥ 12.000:
        // ninguna reducción del art. 32.
        expect(actividad.reduccionesCentimos).toEqual({
          irregulares: 0,
          dependiente: 0,
          rentasBajas: 0,
          inicioActividad: 0,
        })
        expect(actividad.rendimientoNetoReducidoCentimos).toBe(2_465_060)
        // Regularización informativa del RETA: la del módulo para el mismo
        // rendimiento y las mismas cuotas (294,60 a ingresar en 2025).
        expect(actividad.regularizacionReta?.cuotaProvisional.toString()).toBe(
          "3756"
        )
        expect(actividad.regularizacionReta?.diferencia.toString()).toBe(
          "294.6"
        )

        // Base general = rendimiento reducido de la actividad.
        expect(
          corte1.bases.componentes.map((c) => [c.concepto, c.centimos])
        ).toEqual([["actividadEconomica", 2_465_060]])
        expect(corte1.bases.baseLiquidableGeneral).toBe(2_465_060)
        expect(corte1.bases.baseLiquidableAhorro).toBe(0)
        // Estatal: 2.112,75 + 15 % × (24.650,60 − 20.200) = 2.780,34;
        // mínimo 5.550 × 9,5 % = 527,25; cuota 2.253,09.
        expect(corte1.cuotaIntegra.estatal.centimos).toBe(225_309)
        // Cataluña 2024: 2.399,10 + 15 % × (24.650,60 − 21.000) = 2.946,69;
        // mínimo 5.550 × 10,5 % = 582,75; cuota 2.363,94.
        expect(corte1.cuotaIntegra.autonomico.centimos).toBe(236_394)
        expect(liquidacion.cuotaLiquidaTotalCentimos).toBe(461_703)

        // Modelo 130 (20 % del rendimiento acumulado − pagos − retenciones):
        // T1 1.227,875 − 450 = 777,88; T2 2.455,75 − 777,88 − 900 = 777,87;
        // T3 3.683,435 − 1.555,75 − 1.350 = 777,69;
        // T4 4.930,12 − 2.333,44 − 1.800 = 796,68.
        expect(pagos130(liquidacion)).toEqual([77_788, 77_787, 77_769, 79_668])
        expect(liquidacion.pagosACuenta).toEqual({
          retencionesTrabajoCentimos: 0,
          retencionesActividadCentimos: 180_000,
          otrasRetencionesCentimos: 0,
          pagosFraccionadosCentimos: 313_012,
          totalCentimos: 493_012,
        })
        // Art. 79: 4.617,03 − 4.930,12 = −313,09, a devolver.
        expect(liquidacion.cuotaDiferencialCentimos).toBe(-31_309)

        expect(liquidacion.catalogo).toEqual({
          identidad: catalogo.identidad,
          corte: catalogo.corte,
        })
        expect(etapas(liquidacion)).toEqual([
          "actividad",
          "reducciones-actividad",
          "reta",
          "integracion",
          "minimos",
          "cuota-general",
          "cuota-ahorro",
          "cuota-integra",
          "cuota-liquida",
          "pagos-a-cuenta",
          "cuota-diferencial",
        ])
        expect(
          liquidacion.pasos.find((p) => p.id === "cuota-diferencial")?.fuentes
        ).toEqual([
          "art. 79 (cuota diferencial) (BOE-A-2014-12327)",
          "Modelo 100, ejercicio 2024: número y fórmula impresa de la casilla (BOE-A-2025-5049)",
        ])
        // La cuota del RETA como gasto no tiene literal del BOE localizado.
        expect(liquidacion.procedencia).toEqual({
          estado: "pendiente_verificacion",
          provisional: false,
        })
        expect(liquidacion.empates).toEqual([])
        expect(liquidacion.desempateActividadALaBaja).toBeNull()
      })
  )

  it.effect("2025, Madrid: mismo perfil con la escala madrileña", () =>
    Effect.gen(function* () {
      const liquidacion = yield* liquidar(fisioterapeuta(MADRID_2025))
      const { actividad, corte1 } = liquidacion

      // 11.430 + 4.144,80 + 500 = 16.074,80; 45.000 − 16.074,80 = 28.925,20;
      // 5 % = 1.446,26; neto 27.478,94.
      expect(actividad.gastosDeduciblesCentimos).toBe(1_607_480)
      expect(actividad.dificilJustificacionCentimos).toBe(144_626)
      expect(actividad.rendimientoNetoReducidoCentimos).toBe(2_747_894)
      expect(corte1.bases.baseLiquidableGeneral).toBe(2_747_894)
      // Estatal: 2.112,75 + 15 % × 7.278,94 = 3.204,591 → 3.204,59;
      // − 527,25 = 2.677,34.
      expect(corte1.cuotaIntegra.estatal.centimos).toBe(267_734)
      // Madrid: 1.739,53 + 12,8 % × (27.478,94 − 19.004,63) = 2.824,24168 →
      // 2.824,24; mínimo 5.956,65 × 8,5 % = 506,31525 → 506,32; 2.317,92.
      expect(corte1.cuotaIntegra.autonomico.centimos).toBe(231_792)
      expect(liquidacion.cuotaLiquidaTotalCentimos).toBe(499_526)
      // T1: 20 % × 6.845,985 − 525 = 844,197 → 844,20;
      // T2: 2.738,394 − 844,20 − 1.050 = 844,19;
      // T3: 4.107,591 − 1.688,39 − 1.575 = 844,20;
      // T4: 5.495,788 − 2.532,59 − 2.100 = 863,20.
      expect(pagos130(liquidacion)).toEqual([84_420, 84_419, 84_420, 86_320])
      expect(liquidacion.pagosACuenta.retencionesActividadCentimos).toBe(
        210_000
      )
      expect(liquidacion.pagosACuenta.pagosFraccionadosCentimos).toBe(339_579)
      // 4.995,26 − (2.100 + 3.395,79) = −500,53.
      expect(liquidacion.cuotaDiferencialCentimos).toBe(-50_053)
    })
  )

  it.effect(
    "2026, Cataluña: DA 67.ª, 10 % y 3.000 € en el año y en el 4T; 5 % y 2.000 € en 1T-3T",
    () =>
      Effect.gen(function* () {
        const liquidacion = yield* liquidar(fisioterapeuta(CATALUNYA_2026))
        const { actividad, corte1, modelo130 } = liquidacion

        // 11.430 + 4.536 + 500 = 16.466; previo 27.534; 10 % = 2.753,40,
        // por debajo de 3.000 (con la regla de 2025 serían 1.376,70).
        expect(actividad.rendimientoNetoPrevioCentimos).toBe(2_753_400)
        expect(actividad.dificilJustificacionCentimos).toBe(275_340)
        expect(actividad.rendimientoNetoReducidoCentimos).toBe(2_478_060)
        expect(
          liquidacion.pasos.find(
            (p) => p.id === "actividad.dificil-justificacion"
          )?.operacion
        ).toBe("min(27534 × 10 %, 3000)")
        // Pagos fraccionados: 5 % en T1-T3 sobre el previo acumulado
        // (6.858,5; 13.717; 20.575,5) y 10 % en T4 sobre 27.534.
        expect(
          modelo130?.trimestres.map((t) => t.rendimientoNetoAcumulado.toString())
        ).toEqual(["6515.575", "13031.15", "19546.725", "24780.6"])
        // T1 1.303,115 − 450 = 853,12; T2 2.606,23 − 853,12 − 900 = 853,11;
        // T3 3.909,345 − 1.706,23 − 1.350 = 853,12;
        // T4 4.956,12 − 2.559,35 − 1.800 = 596,77.
        expect(pagos130(liquidacion)).toEqual([85_312, 85_311, 85_312, 59_677])
        // Estatal: 2.112,75 + 15 % × 4.580,60 = 2.799,84; − 527,25 = 2.272,59.
        expect(corte1.cuotaIntegra.estatal.centimos).toBe(227_259)
        // Cataluña 2026: 2.375 + 16 % × 2.780,60 = 2.819,896 → 2.819,90;
        // mínimo 5.550 × 9,5 % = 527,25; 2.292,65.
        expect(corte1.cuotaIntegra.autonomico.centimos).toBe(229_265)
        // 4.565,24 − (1.800 + 3.156,12) = −390,88.
        expect(liquidacion.cuotaDiferencialCentimos).toBe(-39_088)
        // Parámetros de 2026 aún no devengado en la fecha de corte.
        expect(liquidacion.procedencia.provisional).toBe(true)
      })
  )

  it.effect(
    "con trabajo: la actividad cuenta como otra renta del art. 20 y se suma a la base general",
    () =>
      Effect.gen(function* () {
        const liquidacion = yield* liquidar({
          ...fisioterapeuta(CATALUNYA_2024),
          trabajo: TRABAJO_15000,
          pagosACuenta: {
            retencionesTrabajoCentimos: 120_000,
            otrasRetencionesCentimos: 0,
          },
        })
        const { corte1 } = liquidacion
        // 15.000 − 952,50 − 2.000 = 12.047,50; sin reducción del art. 20
        // porque la actividad (24.650,60) supera 6.500 € de otras rentas.
        expect(corte1.trabajo?.rendimientoNeto.centimos).toBe(1_204_750)
        expect(corte1.trabajo?.reduccion.aplicada.centimos).toBe(0)
        expect(corte1.bases.baseLiquidableGeneral).toBe(3_669_810)
        // Estatal: 4.362,75 + 18,5 % × 1.498,10 = 4.639,8985 → 4.639,90;
        // − 527,25 = 4.112,65.
        expect(corte1.cuotaIntegra.estatal.centimos).toBe(411_265)
        // Cataluña: 4.200,18 + 18,8 % × 3.690,90 = 4.894,0692 → 4.894,07;
        // − 582,75 = 4.311,32.
        expect(corte1.cuotaIntegra.autonomico.centimos).toBe(431_132)
        // 8.423,97 − (1.200 + 1.800 + 3.130,12) = 2.293,85 a ingresar.
        expect(liquidacion.pagosACuenta.totalCentimos).toBe(613_012)
        expect(liquidacion.cuotaDiferencialCentimos).toBe(229_385)
      })
  )

  it.effect(
    "pérdida de la actividad: rendimiento negativo integrado en la base general",
    () =>
      Effect.gen(function* () {
        const consulta: Consulta = {
          ...MADRID_2025,
          ingresos: 12000,
          mutua: 0,
        }
        const hechos = fisioterapeuta(consulta)
        const liquidacion = yield* liquidar({
          ...hechos,
          capitalInmobiliario: [
            {
              _tag: "Neto",
              rendimientoNetoCentimos: 1_200_000,
              irregularConReduccionCentimos: 0,
              obtenidoEnCeutaMelilla: false,
            },
          ],
        })
        const { actividad, corte1 } = liquidacion
        // 12.000 − 16.074,80 = −4.074,80; sin difícil justificación ni
        // reducciones (exigen rendimiento positivo).
        expect(actividad.dificilJustificacionCentimos).toBe(0)
        expect(actividad.rendimientoNetoReducidoCentimos).toBe(-407_480)
        // Art. 48.a: 12.000 del inmueble − 4.074,80 = 7.925,20.
        expect(corte1.bases.general.rendimientos).toBe(792_520)
        expect(corte1.bases.baseLiquidableGeneral).toBe(792_520)
        // Estatal: 9,5 % × 7.925,20 = 752,894 → 752,89; − 527,25 = 225,64.
        // Madrid: 8,5 % × 7.925,20 = 673,642 → 673,64; − 506,32 = 167,32.
        expect(liquidacion.cuotaLiquidaTotalCentimos).toBe(39_296)
        // Sin rendimiento acumulado positivo ni retenciones, ningún pago.
        expect(pagos130(liquidacion)).toEqual([0, 0, 0, 0])
        expect(liquidacion.cuotaDiferencialCentimos).toBe(39_296)

        // Sola, la pérdida deja la base liquidable general en negativo (art.
        // 50.3) y el mínimo sin aplicar: cuota cero.
        const sola = yield* liquidar(hechos)
        expect(sola.corte1.bases.baseLiquidableGeneral).toBe(-407_480)
        expect(sola.corte1.minimos.estatal.reparto.sinAplicar.centimos).toBe(
          555_000
        )
        expect(sola.cuotaLiquidaTotalCentimos).toBe(0)
        expect(sola.cuotaDiferencialCentimos).toBe(0)
      })
  )

  it.effect(
    "un medio céntimo de la difícil justificación repite la liquidación con el otro céntimo",
    () =>
      Effect.gen(function* () {
        // Previo 25.948,10: 5 % = 1.297,405.
        const liquidacion = yield* liquidar(
          fisioterapeuta({ ...CATALUNYA_2024, ingresos: "42000.10" })
        )
        expect(liquidacion.empates.map((p) => p.id)).toEqual([
          "actividad.dificil-justificacion",
        ])
        expect(liquidacion.actividad.dificilJustificacionCentimos).toBe(129_741)
        const aLaBaja = liquidacion.desempateActividadALaBaja
        assert(aLaBaja !== null)
        expect(aLaBaja.actividad.dificilJustificacionCentimos).toBe(129_740)
        expect(aLaBaja.corte1.bases.baseLiquidableGeneral).toBe(
          liquidacion.corte1.bases.baseLiquidableGeneral + 1
        )
      })
  )

  it.effect(
    "rendimiento irregular del art. 32.1 en el 4T: el modelo 130 lo computa reducido (casilla 03)",
    () =>
      Effect.gen(function* () {
        // De los 45.000 de Madrid 2025, 1.000 de rendimiento neto son un
        // encargo de más de dos años imputado entero en el cuarto trimestre.
        const hechos = conIrregular4T(fisioterapeuta(MADRID_2025), d(1000))
        const liquidacion = yield* liquidar(hechos)
        const { actividad, corte1, modelo130 } = liquidacion

        // Art. 32.1: 30 % × 1.000 = 300; 27.478,94 − 300 = 27.178,94.
        expect(actividad.reduccionesCentimos.irregulares).toBe(30_000)
        expect(corte1.bases.baseLiquidableGeneral).toBe(2_717_894)
        // Estatal: 2.112,75 + 15 % × 6.978,94 = 3.159,591 → 3.159,59;
        // − 527,25 = 2.632,34. Madrid: 1.739,53 + 12,8 % × 8.174,31 =
        // 2.785,84168 → 2.785,84; − 506,32 = 2.279,52.
        expect(liquidacion.cuotaLiquidaTotalCentimos).toBe(491_186)
        // T1-T3 sin parte irregular. T4: 20 % × (27.478,94 − 300) =
        // 5.435,788 − 2.532,59 − 2.100 = 803,198 → 803,20 (no 863,20).
        expect(pagos130(liquidacion)).toEqual([84_420, 84_419, 84_420, 80_320])
        expect(
          modelo130?.trimestres.map((t) => t.reduccionIrregulares.toString())
        ).toEqual(["0", "0", "0", "300"])
        expect(
          liquidacion.pasos.find((p) => p.id === "modelo130.t4")?.operacion
        ).toBe("803.2 − 0 de minoración")
        expect(
          actividad.pasos.find(
            (p) => p.id === "modelo130.t4.rendimiento-reducido"
          )?.fundamentos
        ).toEqual(["pendiente.pago-fraccionado.reduccion-irregulares"])
        // 4.911,86 − (2.100 + 3.335,79) = −523,93, no −583,93.
        expect(liquidacion.pagosACuenta.pagosFraccionadosCentimos).toBe(333_579)
        expect(liquidacion.cuotaDiferencialCentimos).toBe(-52_393)

        // Si la actividad los obtiene de forma habitual, ni el año ni el
        // modelo 130 los reducen: vuelve el caso de Madrid 2025.
        const habitual = yield* liquidar(
          conActividad(hechos, {
            reducciones: {
              ...hechos.actividad.reducciones,
              irregularObtenidoDeFormaHabitual: true,
            },
          })
        )
        expect(pagos130(habitual)).toEqual([84_420, 84_419, 84_420, 86_320])
        expect(habitual.cuotaDiferencialCentimos).toBe(-50_053)
      })
  )

  it.effect(
    "inicio de actividad coherente con el modelo 130: reducción del art. 32.3",
    () =>
      Effect.gen(function* () {
        const liquidacion = yield* liquidar(
          inicioEn2025(fisioterapeuta(MADRID_2025))
        )
        // 20 % × 27.478,94 = 5.495,788 → 5.495,79.
        expect(liquidacion.actividad.reduccionesCentimos.inicioActividad).toBe(
          549_579
        )
        // Sin dispensa (31 % de cada trimestre con retención) y 100 € de
        // minoración por trimestre al no haber actividad el año anterior.
        expect(pagos130(liquidacion)).toEqual([74_420, 74_419, 74_420, 76_320])
      })
  )

  it.effect(
    "2025, Madrid, estimación directa normal: tabla IS (art. 12.1.a), sin difícil justificación y modelo 130 en 4 trimestres",
    () =>
      Effect.gen(function* () {
        const servidor = (coeficiente: number, diasAfecto: number) => ({
          descripcion: "servidor clínico",
          grupo: "equipos-informaticos" as const,
          adquisicion: gasto("servidor clínico", d(4000), d(840)),
          coeficiente: d(coeficiente),
          diasAfecto,
          diasEjercicio: 365,
        })
        const diasTrimestre = [73, 146, 219, 365] as const
        const conServidor = (
          metodo: "directa-normal" | "directa-simplificada",
          coeficiente: number
        ): HechosCorte2 => {
          const base = fisioterapeuta(MADRID_2025)
          const [t1, t2, t3, t4] = base.actividad.modelo130.trimestres
          const enTrimestre = (t: TrimestreCorte2, dias: number): TrimestreCorte2 => ({
            ...t,
            rendimiento: {
              ...t.rendimiento,
              amortizaciones: [servidor(coeficiente, dias)],
            },
          })
          return conActividad(base, {
            metodo,
            datos: {
              ...base.actividad.datos,
              amortizaciones: [servidor(coeficiente, 365)],
            },
            modelo130: {
              ...base.actividad.modelo130,
              trimestres: [
                enTrimestre(t1, diasTrimestre[0]),
                enTrimestre(t2, diasTrimestre[1]),
                enTrimestre(t3, diasTrimestre[2]),
                enTrimestre(t4, diasTrimestre[3]),
              ],
            },
          })
        }

        // Directa normal (25 % LIS art. 12.1.a, 0 € difícil justificación):
        // Gastos: 11.430 + 4.144,80 + 500 + 1.210 (4.840 × 25 %) = 17.284,80.
        // Neto = 45.000 − 17.284,80 = 27.715,20.
        const normal = yield* liquidar(conServidor("directa-normal", 25))
        expect(normal.actividad.gastosDeduciblesCentimos).toBe(1_728_480)
        expect(normal.actividad.dificilJustificacionCentimos).toBe(0)
        expect(normal.actividad.rendimientoNetoReducidoCentimos).toBe(2_771_520)
        // Estatal: 2.112,75 + 15 % × 7.515,20 = 3.240,03; − 527,25 = 2.712,78.
        expect(normal.corte1.cuotaIntegra.estatal.centimos).toBe(271_278)
        // Madrid: 1.739,53 + 12,8 % × 8.710,57 = 2.854,48296 → 2.854,48; − 506,32 = 2.348,16.
        expect(normal.corte1.cuotaIntegra.autonomico.centimos).toBe(234_816)
        expect(normal.cuotaLiquidaTotalCentimos).toBe(506_094)
        // Modelo 130 (20 % acumulado sin difícil justificación):
        // T1: 20 % × 6.964,30 − 525 = 867,86; T2: 2.785,72 − 867,86 − 1.050 = 867,86;
        // T3: 4.178,58 − 1.735,72 − 1.575 = 867,86; T4: 5.543,04 − 2.603,58 − 2.100 = 839,46.
        expect(pagos130(normal)).toEqual([86_786, 86_786, 86_786, 83_946])
        expect(normal.pagosACuenta.pagosFraccionadosCentimos).toBe(344_304)
        // 5.060,94 − (2.100 + 3.443,04) = −482,10.
        expect(normal.cuotaDiferencialCentimos).toBe(-48_210)

        // Mismo bien al 25 % en directa simplificada: añade 5 % de difícil justificación (1.385,76).
        const simplificada25 = yield* liquidar(
          conServidor("directa-simplificada", 25)
        )
        expect(simplificada25.actividad.gastosDeduciblesCentimos).toBe(
          1_728_480
        )
        expect(simplificada25.actividad.dificilJustificacionCentimos).toBe(
          138_576
        )
        expect(simplificada25.actividad.rendimientoNetoReducidoCentimos).toBe(
          2_632_944
        )

        // Al 26 %: válido en simplificada (Orden 27-3-1998), pero falla cerrado en directa normal (tope 25 % LIS).
        const simplificada26 = yield* liquidar(
          conServidor("directa-simplificada", 26)
        )
        expect(simplificada26.actividad.gastosDeduciblesCentimos).toBe(
          1_733_320
        )
        const errorNormal26 = yield* fallo(conServidor("directa-normal", 26))
        assert(errorNormal26._tag === "LiquidacionCorte2NoDeterminada")
        expect(errorNormal26.motivo).toBe("DatosIncompletos")
      })
  )

  it.effect(
    "2025, Madrid, estimación objetiva (autotaxis 721.2 y agrícola Anexo I): conciliación completa con modelo 131",
    () =>
      Effect.gen(function* () {
        // Autotaxi 721.2 (> 100.000 hab.): 2×7.656,89 + 100×45,08 = 19.821,78;
        // − amortización 1.821,78 = 18.000; × 1,00 = 18.000; − DA 1.ª 5 % (900) = 17.100 €.
        const autotaxi: HechosCorte2 = {
          ...SIN_OTRAS_RENTAS,
          ejercicio: 2025,
          residencia: "madrid",
          actividad: {
            perfil: EMPRESARIAL_MODULOS,
            metodo: "objetiva",
            enAtribucionRentas: false,
            datosObjetiva: {
              anexo: "anexo-ii",
              epigrafe: "721.2",
              exclusion: {
                ingresosAnioAnterior: d(65000),
                ingresosConFacturaEmpresariosAnioAnterior: d(12000),
                comprasAnioAnterior: d(18000),
                vehiculosMaximosCualquierDia: 1,
              },
              unidades: {
                personalAsalariado: d(0),
                personalNoAsalariado: d(2),
                milesKilometros: d(100),
              },
              minoracionIncentivosEmpleo: d(0),
              minoracionAmortizacion: d("1821.78"),
              poblacionMunicipio: "mas-de-100000",
              gastosExtraordinarios: d(0),
              otrasPercepcionesEmpresariales: d(0),
            },
            reta: { cuotasPagadas: d("3600"), basesProvisionales: null },
            reducciones: {
              rendimientoIrregular: d(0),
              irregularObtenidoDeFormaHabitual: false,
            },
            modelo131: {
              clase: "empresarial-modulos",
              rendimientoNetoDatosBase: d(17100),
              personasAsalariadasDatosBase: 0,
              trimestres: [
                { retencionesTrimestre: d(0) },
                { retencionesTrimestre: d(0) },
                { retencionesTrimestre: d(0) },
                { retencionesTrimestre: d(0) },
              ],
              rendimientoEjercicioAnterior: {
                _tag: "Conocido",
                importe: d(15000),
              },
            },
          },
          pagosACuenta: {
            retencionesTrabajoCentimos: 0,
            otrasRetencionesCentimos: 0,
          },
        }
        const liqTaxi = yield* liquidar(autotaxi)
        expect(liqTaxi.actividad.rendimientoNetoReducidoCentimos).toBe(
          1_710_000
        )
        expect(liqTaxi.modelo130).toBeNull()
        expect(liqTaxi.modelo131).not.toBeNull()
        // Estatal: 1.740,75 − 527,25 = 1.213,50; Madrid: 1.535,73 − 506,32 = 1.029,41; total 2.242,91.
        expect(liqTaxi.corte1.cuotaIntegra.estatal.centimos).toBe(121_350)
        expect(liqTaxi.corte1.cuotaIntegra.autonomico.centimos).toBe(102_941)
        expect(liqTaxi.cuotaLiquidaTotalCentimos).toBe(224_291)
        // Modelo 131: 2 % × 17.100 = 342 €/trimestre × 4 = 1.368 €.
        expect(pagos131(liqTaxi)).toEqual([34_200, 34_200, 34_200, 34_200])
        expect(liqTaxi.pagosACuenta.pagosFraccionadosCentimos).toBe(136_800)
        // 2.242,91 − 1.368,00 = 874,91 a ingresar.
        expect(liqTaxi.cuotaDiferencialCentimos).toBe(87_491)

        // Agrícola Anexo I (cereales/olivar): 100.000 × 0,26 = 26.000; − 2.000 = 24.000;
        // × 0,90 (tierras arrendadas) = 21.600; − DA 1.ª 5 % (1.080) = 20.520 €.
        const agricola: HechosCorte2 = {
          ...SIN_OTRAS_RENTAS,
          ejercicio: 2025,
          residencia: "madrid",
          actividad: {
            perfil: AGRICOLA_MODULOS,
            metodo: "objetiva",
            enAtribucionRentas: false,
            datosObjetiva: {
              anexo: "anexo-i",
              actividad: "cereales-citricos-horticolas-olivar",
              exclusion: {
                ingresosAnioAnterior: d(95000),
                comprasAnioAnterior: d(40000),
              },
              ingresosComputables: d(100000),
              transformacion: false,
              amortizacionInmovilizado: d(2000),
              mediosProduccionAjenos: false,
              tierrasArrendadas: true,
              agricultorJoven: false,
              gastosExtraordinarios: d(0),
              otrasPercepcionesEmpresariales: d(0),
            },
            reta: { cuotasPagadas: d("3600"), basesProvisionales: null },
            reducciones: {
              rendimientoIrregular: d(0),
              irregularObtenidoDeFormaHabitual: false,
            },
            modelo131: {
              clase: "agricola-modulos",
              trimestres: [
                { ingresosTrimestre: d(25000), retencionesTrimestre: d(300) },
                { ingresosTrimestre: d(25000), retencionesTrimestre: d(300) },
                { ingresosTrimestre: d(25000), retencionesTrimestre: d(300) },
                { ingresosTrimestre: d(25000), retencionesTrimestre: d(300) },
              ],
              rendimientoEjercicioAnterior: {
                _tag: "Conocido",
                importe: d(18000),
              },
              referenciaDispensa: {
                _tag: "EjercicioAnterior",
                ingresos: d(95000),
                ingresosConRetencion: d(40000), // 42,11 % < 70 % → obligado
              },
            },
          },
          pagosACuenta: {
            retencionesTrabajoCentimos: 0,
            otrasRetencionesCentimos: 0,
          },
        }
        // Regresión art. 109.3 RIRPF: omitir referenciaDispensa en agrícola falla
        // cerrado (`DatosIncompletos`) en lugar de fabricar 800 € descontados en F9.
        assert(agricola.actividad.metodo === "objetiva")
        assert(agricola.actividad.modelo131.clase === "agricola-modulos")
        const modeloSinRef = {
          clase: agricola.actividad.modelo131.clase,
          trimestres: agricola.actividad.modelo131.trimestres,
          rendimientoEjercicioAnterior:
            agricola.actividad.modelo131.rendimientoEjercicioAnterior,
        }
        const errSinRef = yield* Effect.flip(
          liquidar({
            ...agricola,
            actividad: {
              ...agricola.actividad,
              modelo131: modeloSinRef,
            },
          })
        )
        expect(errSinRef._tag).toBe("LiquidacionCorte2NoDeterminada")
        if (errSinRef._tag === "LiquidacionCorte2NoDeterminada") {
          expect(errSinRef.motivo).toBe("DatosIncompletos")
        }

        const liqAgro = yield* liquidar(agricola)
        expect(liqAgro.actividad.rendimientoNetoReducidoCentimos).toBe(
          2_052_000
        )
        // Estatal: 2.160,75 − 527,25 = 1.633,50; Madrid: 1.933,50 − 506,32 = 1.427,18; total 3.060,68.
        expect(liqAgro.corte1.cuotaIntegra.estatal.centimos).toBe(163_350)
        expect(liqAgro.corte1.cuotaIntegra.autonomico.centimos).toBe(142_718)
        expect(liqAgro.cuotaLiquidaTotalCentimos).toBe(306_068)
        // Modelo 131: 2 % × 25.000 = 500 − 300 ret = 200 × 4 = 800 € + 1.200 € retenciones = 2.000 €.
        expect(pagos131(liqAgro)).toEqual([20_000, 20_000, 20_000, 20_000])
        expect(liqAgro.pagosACuenta.retencionesActividadCentimos).toBe(120_000)
        expect(liqAgro.pagosACuenta.pagosFraccionadosCentimos).toBe(80_000)
        // 3.060,68 − 2.000,00 = 1.060,68 a ingresar.
        expect(liqAgro.cuotaDiferencialCentimos).toBe(106_068)

        // Misma actividad agrícola con dispensa RIRPF art. 109.3 (≥ 70 % ingresos
        // con retención el año anterior): 0 € de pagos fraccionados en F9 (sin
        // pagos ficticios) y 1.200 € de retenciones reales → 3.060,68 − 1.200,00 = 1.860,68 €.
        assert(agricola.actividad.metodo === "objetiva")
        assert(agricola.actividad.modelo131.clase === "agricola-modulos")
        const liqAgroDispensado = yield* liquidar({
          ...agricola,
          actividad: {
            ...agricola.actividad,
            modelo131: {
              ...agricola.actividad.modelo131,
              referenciaDispensa: {
                _tag: "EjercicioAnterior",
                ingresos: d(95000),
                ingresosConRetencion: d(76000),
              },
            },
          },
        })
        expect(pagos131(liqAgroDispensado)).toEqual([0, 0, 0, 0])
        expect(liqAgroDispensado.pagosACuenta.pagosFraccionadosCentimos).toBe(0)
        expect(
          liqAgroDispensado.pagosACuenta.retencionesActividadCentimos
        ).toBe(120_000)
        expect(liqAgroDispensado.cuotaDiferencialCentimos).toBe(186_068)
      })
  )

  describe("falla cerrado", () => {
    const base = fisioterapeuta(MADRID_2025)

    it.effect(
      "el cuarto trimestre del modelo 130 acumula otros ingresos que el año",
      () =>
        Effect.gen(function* () {
          // 55.000 acumulados en el 4T frente a 45.000 anuales: el 4T daría
          // 2.763,20 y la diferencial pasaría de −500,53 a −2.400,53.
          const [t1, t2, t3, t4] = base.actividad.modelo130.trimestres
          const error = yield* fallo(
            conActividad(base, {
              modelo130: {
                ...base.actividad.modelo130,
                trimestres: [
                  t1,
                  t2,
                  t3,
                  {
                    ...t4,
                    rendimiento: { ...t4.rendimiento, ingresos: d(55000) },
                  },
                ],
              },
            })
          )
          assert(error._tag === "LiquidacionCorte2NoDeterminada")
          expect([error.etapa, error.motivo]).toEqual([
            "pagos-a-cuenta",
            "HechosContradictorios",
          ])
          expect(error.detalle).toContain("ingresos 55000 € frente a 45000 €")
        })
    )

    it.effect("rendimiento irregular del 4T distinto del anual", () =>
      Effect.gen(function* () {
        const error = yield* fallo(
          conActividad(base, {
            reducciones: {
              ...base.actividad.reducciones,
              rendimientoIrregular: d(1000),
            },
          })
        )
        assert(error._tag === "LiquidacionCorte2NoDeterminada")
        expect([error.etapa, error.motivo]).toEqual([
          "pagos-a-cuenta",
          "HechosContradictorios",
        ])
      })
    )

    it.effect("retenciones del trabajo sin rendimientos del trabajo", () =>
      Effect.gen(function* () {
        // Restarlas llevaría la diferencial a −1.700,53.
        const error = yield* fallo({
          ...base,
          pagosACuenta: {
            retencionesTrabajoCentimos: 120_000,
            otrasRetencionesCentimos: 0,
          },
        })
        assert(error._tag === "LiquidacionCorte2NoDeterminada")
        expect([error.etapa, error.motivo]).toEqual([
          "pagos-a-cuenta",
          "HechosContradictorios",
        ])
      })
    )

    it.effect(
      "opción del art. 32.2.1.º sin los requisitos del art. 32.2.2.º",
      () =>
        Effect.gen(function* () {
          // Sin cliente único, con gastos del 35,7 % y 14.000 de 45.000 con
          // retención: suprimir la difícil justificación (1.446,26) sin
          // reducción daría una diferencial de −387,72.
          const error = yield* fallo(
            conActividad(base, {
              datos: { ...base.actividad.datos, optaReduccionArt32_2: true },
            })
          )
          assert(error._tag === "LiquidacionCorte2NoDeterminada")
          expect([error.etapa, error.motivo]).toEqual([
            "reducciones-actividad",
            "HechosContradictorios",
          ])
          expect(error.detalle).toContain("b) cliente único o TRADE: no")
        })
    )

    it.effect(
      "inicio de actividad en el ejercicio con ingresos y rendimiento del año anterior en el modelo 130",
      () =>
        Effect.gen(function* () {
          // El 130 conserva 42.000 de ingresos y 24.000 de rendimiento del
          // año anterior: con la reducción de 5.495,79 la diferencial
          // llegaría a −2.028,36.
          const error = yield* fallo(
            conActividad(base, {
              reducciones: {
                ...base.actividad.reducciones,
                inicioActividad: INICIO_2025,
              },
            })
          )
          assert(error._tag === "LiquidacionCorte2NoDeterminada")
          expect([error.etapa, error.motivo]).toEqual([
            "reducciones-actividad",
            "HechosContradictorios",
          ])
          expect(error.detalle).toContain("rendimiento anterior de 24000 €")
          expect(error.detalle).toContain("42000 € de ingresos de ese año")
        })
    )

    it.effect(
      "primer rendimiento positivo posterior a un ejercicio con rendimiento positivo",
      () =>
        Effect.gen(function* () {
          const coherente = inicioEn2025(base)
          const error = yield* fallo(
            conActividad(coherente, {
              reducciones: {
                ...coherente.actividad.reducciones,
                inicioActividad: {
                  ...INICIO_2025,
                  primerEjercicioPositivo: 2026,
                },
              },
            })
          )
          assert(error._tag === "LiquidacionCorte2NoDeterminada")
          expect([error.etapa, error.motivo]).toEqual([
            "reducciones-actividad",
            "HechosContradictorios",
          ])
        })
    )

    it.effect(
      "primer rendimiento positivo en el ejercicio con rendimiento positivo el año anterior en el modelo 130",
      () =>
        Effect.gen(function* () {
          // Inicio en 2023 y primer positivo en 2025, pero el 130 parte de
          // 24.000 positivos en 2024: concedería 5.495,79 del art. 32.3.
          const error = yield* fallo(
            conActividad(base, {
              reducciones: {
                ...base.actividad.reducciones,
                inicioActividad: {
                  ...INICIO_2025,
                  ejercicioInicio: 2023,
                  primerEjercicioPositivo: 2025,
                },
              },
            })
          )
          assert(error._tag === "LiquidacionCorte2NoDeterminada")
          expect([error.etapa, error.motivo]).toEqual([
            "reducciones-actividad",
            "HechosContradictorios",
          ])
          expect(error.detalle).toContain(
            "rendimiento positivo de 24000 € en 2024"
          )
        })
    )

    it.effect(
      "retenciones del primer trimestre por encima de sus ingresos con retención",
      () =>
        Effect.gen(function* () {
          // 4.000 € retenidos sobre 3.500 € con retención en el T1.
          const [t1, t2, t3, t4] = base.actividad.modelo130.trimestres
          const error = yield* fallo(
            conActividad(base, {
              modelo130: {
                ...base.actividad.modelo130,
                trimestres: [
                  { ...t1, retencionesAcumuladas: d(4000) },
                  t2,
                  t3,
                  t4,
                ],
              },
            })
          )
          assert(error._tag === "LiquidacionCorte2NoDeterminada")
          expect([error.etapa, error.motivo]).toEqual([
            "pagos-a-cuenta",
            "HechosContradictorios",
          ])
          expect(error.detalle).toContain("T1")
        })
    )

    it.effect(
      "estimación directa normal antes de 2015 con amortizaciones",
      () =>
        Effect.gen(function* () {
          const base2014 = fisioterapeuta({
            ...CATALUNYA_2024,
            ejercicio: 2014,
            camilla: [91, 182, 273, 365],
          })
          const error = yield* fallo(
            conActividad(base2014, { metodo: "directa-normal" })
          )
          assert(error._tag === "ReglaPendienteCorte2")
          expect(error.regla).toBe("SupuestoFueraDelModuloAutonomos")
        })
    )

    it.effect("estimación objetiva (módulos) excluida por superar magnitudes", () =>
      Effect.gen(function* () {
        const error = yield* fallo({
          ...SIN_OTRAS_RENTAS,
          ejercicio: 2025,
          residencia: "madrid",
          actividad: {
            perfil: EMPRESARIAL_MODULOS,
            metodo: "objetiva",
            enAtribucionRentas: false,
            datosObjetiva: {
              anexo: "anexo-ii",
              epigrafe: "721.2",
              exclusion: {
                ingresosAnioAnterior: d(65000),
                ingresosConFacturaEmpresariosAnioAnterior: d(10000),
                comprasAnioAnterior: d(15000),
                vehiculosMaximosCualquierDia: 4,
              },
              unidades: {
                personalAsalariado: d(0),
                personalNoAsalariado: d(1),
                milesKilometros: d(60),
              },
              minoracionIncentivosEmpleo: d(0),
              minoracionAmortizacion: d(0),
              poblacionMunicipio: "mas-de-100000",
              gastosExtraordinarios: d(0),
              otrasPercepcionesEmpresariales: d(0),
            },
            reta: { cuotasPagadas: d(3600), basesProvisionales: null },
            reducciones: {
              rendimientoIrregular: d(0),
              irregularObtenidoDeFormaHabitual: false,
            },
            modelo131: {
              clase: "empresarial-modulos",
              rendimientoNetoDatosBase: d(10000),
              personasAsalariadasDatosBase: 0,
              trimestres: [
                { retencionesTrimestre: d(0) },
                { retencionesTrimestre: d(0) },
                { retencionesTrimestre: d(0) },
                { retencionesTrimestre: d(0) },
              ],
              rendimientoEjercicioAnterior: {
                _tag: "Conocido",
                importe: d(10000),
              },
            },
          },
          pagosACuenta: {
            retencionesTrabajoCentimos: 0,
            otrasRetencionesCentimos: 0,
          },
        })
        assert(error._tag === "LiquidacionCorte2NoDeterminada")
        expect(error.motivo).toBe("DatosIncompletos")
      })
    )

    it.effect("actividad en atribución de rentas", () =>
      Effect.gen(function* () {
        const error = yield* fallo(
          conActividad(base, { enAtribucionRentas: true })
        )
        assert(error._tag === "ReglaPendienteCorte2")
        expect(error.regla).toBe("AtribucionRentas")
      })
    )

    it.effect("con derecho a la deducción del art. 68.4", () =>
      Effect.gen(function* () {
        const error = yield* fallo({
          ...base,
          ceutaMelilla: { _tag: "Residente" },
        })
        assert(error._tag === "ReglaPendienteCorte2")
        expect(error.regla).toBe("ActividadCeutaMelilla")
      })
    )

    it.effect(
      "art. 32.2.1.º (cliente único) con rendimientos del trabajo",
      () =>
        Effect.gen(function* () {
          const error = yield* fallo({
            ...conActividad(base, {
              reducciones: {
                ...base.actividad.reducciones,
                hechosDependiente: {
                  clienteUnicoOTrade: true,
                  obligacionesFormales: true,
                },
              },
            }),
            trabajo: TRABAJO_15000,
          })
          assert(error._tag === "ReglaPendienteCorte2")
          expect(error.regla).toBe("ReduccionDependienteConTrabajo")
        })
    )

    it.effect("art. 32.2.3.º (rentas bajas) con rendimientos del trabajo", () =>
      Effect.gen(function* () {
        // Actividad de 8.478,94: la reducción llegaría a 1.426,03 sin el trabajo.
        const error = yield* fallo({
          ...fisioterapeuta({ ...MADRID_2025, ingresos: 25000, mutua: 0 }),
          trabajo: TRABAJO_15000,
        })
        assert(error._tag === "ReglaPendienteCorte2")
        expect(error.regla).toBe("ReduccionRentasBajasConTrabajo")
      })
    )

    it.effect(
      "la reducción por rentas bajas cambia según qué otras rentas cuenten",
      () =>
        Effect.gen(function* () {
          // Ganancia del ahorro de 4.000: con ella las rentas son 12.478,94
          // (sin reducción); sin ella, 8.478,94 (1.426,03 de reducción).
          const error = yield* fallo({
            ...fisioterapeuta({ ...MADRID_2025, ingresos: 25000, mutua: 0 }),
            transmisiones: [
              {
                naturaleza: "valores",
                resultadoCentimos: 400_000,
                antiguedad: { _tag: "MasDeUnAnio" },
                adquisicionOnerosa: true,
                operacionConVinculado: false,
                recompraValoresHomogeneos: false,
                reinversionRentaVitalicia: false,
                viviendaHabitual: false,
                obtenidaEnCeutaMelilla: false,
              },
            ],
          })
          assert(error._tag === "LiquidacionCorte2NoDeterminada")
          expect(error.motivo).toBe("RentasDistintasDeLaActividad")
        })
    )

    it.effect("RETA con un mes de alta parcial", () =>
      Effect.gen(function* () {
        const error = yield* fallo(
          conActividad(base, {
            reta: {
              cuotasPagadas: d("4144.80"),
              basesProvisionales: [
                { mes: 1, baseProvisional: d(1100), diasRegularizables: 15 },
              ],
            },
          })
        )
        assert(error._tag === "LiquidacionCorte2NoDeterminada")
        expect([error.etapa, error.motivo]).toEqual([
          "reta",
          "DatosIncompletos",
        ])
      })
    )

    it.effect("cuotas del RETA que no casan con las bases provisionales", () =>
      Effect.gen(function* () {
        // 12 × 1.000 × 31,4 % = 3.768 en 2025, no 4.144,80.
        const error = yield* fallo(
          conActividad(base, {
            reta: {
              cuotasPagadas: d("4144.80"),
              basesProvisionales: Array.from({ length: 12 }, (_, i) => ({
                mes: i + 1,
                baseProvisional: d(1000),
                diasRegularizables: diasDelMes(2025, i + 1),
              })),
            },
          })
        )
        assert(error._tag === "LiquidacionCorte2NoDeterminada")
        expect([error.etapa, error.motivo]).toEqual([
          "reta",
          "HechosContradictorios",
        ])
      })
    )

    it.effect("modelo 130 de inicio con acumulados que no crecen", () =>
      Effect.gen(function* () {
        const [t1, t2, t3, t4] = base.actividad.modelo130.trimestres
        const error = yield* fallo(
          conActividad(base, {
            modelo130: {
              ...base.actividad.modelo130,
              trimestres: [t2, t1, t3, t4],
              referenciaDispensa: { _tag: "InicioActividad" },
            },
          })
        )
        assert(error._tag === "LiquidacionCorte2NoDeterminada")
        expect([error.etapa, error.motivo]).toEqual([
          "pagos-a-cuenta",
          "DatosIncompletos",
        ])
      })
    )
  })

  it.effect(
    "integra la actividad en F8 como único dueño de bases sin volver a reducirla",
    () =>
      Effect.gen(function* () {
        const liq = yield* liquidar(
          fisioterapeuta({
            ejercicio: 2025,
            residencia: "madrid",
            ingresos: 46_000,
            mutua: 12_000,
            cuotaMensualReta: "345.40",
            camilla: null,
          })
        )

        expect(
          liq.corte1.bases.calculoF8.rentaGeneral.actividadesEconomicasCentimos
        ).toBe(liq.actividad.rendimientoNetoReducidoCentimos)
        // F8 recibe el rendimiento ya calculado por autónomos y no re-calcula difícil justificación.
        expect(
          liq.corte1.bases.calculoF8.detalle.actividadesEconomicas.actividades
        ).toEqual([])
        expect(liq.corte1.bases.baseImponibleGeneral).toBe(
          liq.actividad.rendimientoNetoReducidoCentimos
        )
      })
  )

  it.effect(
    "asigna retenciones a 0597 (intereses) y 0598 (alquiler) con desglose explícito y falla cerrado ante agregado ambiguo",
    () =>
      Effect.gen(function* () {
        const base = fisioterapeuta(MADRID_2025)
        const conCapitales: HechosCorte2 = {
          ...base,
          capitalMobiliario: [
            {
              rendimientoIntegroCentimos: 100_000,
              gastosDeduciblesCentimos: 0,
              origen: { _tag: "CesionCapitales", entidadVinculada: false },
              obtenidoEnCeutaMelilla: false,
            },
          ],
          capitalInmobiliario: [
            {
              _tag: "Neto",
              rendimientoNetoCentimos: 1_000_000,
              irregularConReduccionCentimos: 0,
              obtenidoEnCeutaMelilla: false,
            },
          ],
        }

        // Con desglose explícito: 190 € intereses → 0597, 1.900 € alquiler → 0598.
        const liq = yield* liquidar({
          ...conCapitales,
          pagosACuenta: {
            retencionesTrabajoCentimos: 0,
            desgloseOtrasRetenciones: {
              capitalMobiliarioCentimos: 19_000,
              arrendamientosInmueblesUrbanosCentimos: 190_000,
            },
          },
        })
        const casilla = (numero: string) =>
          liq.cierre.casillas.find(
            (c) => Option.isSome(c.numero) && c.numero.value === numero
          )
        expect(casilla("0597")?.liquidado.toFixed(2)).toBe("190.00")
        expect(casilla("0598")?.liquidado.toFixed(2)).toBe("1900.00")
        expect(liq.pagosACuenta.otrasRetencionesCentimos).toBe(209_000)

        // Sin desglose (agregado ambiguo de 2.090 €): falla cerrado en lugar de volcarlo a 0597.
        const ambiguo = yield* fallo({
          ...conCapitales,
          pagosACuenta: {
            retencionesTrabajoCentimos: 0,
            otrasRetencionesCentimos: 209_000,
          },
        })
        assert(ambiguo._tag === "LiquidacionCorte2NoDeterminada")
        expect([ambiguo.etapa, ambiguo.motivo]).toEqual([
          "pagos-a-cuenta",
          "DatosIncompletos",
        ])

        // Desglose que contradice el agregado informado: falla cerrado.
        const contradictorio = yield* fallo({
          ...conCapitales,
          pagosACuenta: {
            retencionesTrabajoCentimos: 0,
            otrasRetencionesCentimos: 100_000,
            desgloseOtrasRetenciones: {
              capitalMobiliarioCentimos: 19_000,
              arrendamientosInmueblesUrbanosCentimos: 190_000,
            },
          },
        })
        assert(contradictorio._tag === "LiquidacionCorte2NoDeterminada")
        expect([contradictorio.etapa, contradictorio.motivo]).toEqual([
          "pagos-a-cuenta",
          "HechosContradictorios",
        ])
      })
  )
})
