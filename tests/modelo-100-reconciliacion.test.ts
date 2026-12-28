// @effect-diagnostics effect/strictEffectProvide:off
import Decimal from "decimal.js"
import { Effect, Option } from "effect"
import { describe, expect, it } from "@effect/vitest"

import { CatalogoNormativo } from "../lib/catalogo/catalogo-normativo"
import { sinDiscapacidad } from "../lib/dominio/irpf/caso-fiscal-anual"
import {
  casillasModelo100CierreAnual,
  estadoModelo100,
  ordenModelo100,
} from "../lib/dominio/irpf/cuota-diferencial/casillas-modelo-100"
import { MODELO_CUOTA_GENERAL } from "../lib/dominio/irpf/cuota-general/modelo-cuota-general"
import {
  CORRESPONDENCIA_ANUAL_MODELO_100,
  correspondenciaAnualModelo100,
  numeroCasillaUnificada,
} from "../lib/dominio/irpf/cuotas/casilla-modelo-100"
import { liquidarAnualUnificada } from "../lib/dominio/irpf/liquidar-anual-unificada"
import type { HechosCorte1 } from "../lib/dominio/irpf/liquidar-corte1"
import {
  sinMovilidad,
  todoElTrabajo,
} from "../lib/dominio/irpf/trabajo/rendimiento-trabajo"
import { DEVENGO_ORDINARIO } from "../lib/dominio/irpf/trabajo/traza-normativa"
import type { AnioFiscal } from "../lib/dominio/normativa/anio-fiscal"
import bancoCasos from "./contraste/suites/banco-normativo-2026-11-29/casos.json"

const ANIOS_DEFINITIVOS: ReadonlyArray<AnioFiscal> = [
  2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024,
  2025,
]

const hechosBase = (anio: AnioFiscal): HechosCorte1 => ({
  ejercicio: anio,
  residencia: "madrid",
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
  capitalMobiliario: [
    {
      rendimientoIntegroCentimos: 200_000,
      gastosDeduciblesCentimos: 0,
      origen: { _tag: "CesionCapitales", entidadVinculada: false },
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

describe("P28 · conciliación anual del Modelo 100 (2012–2025 definitivo y 2026 provisional)", () => {
  it("concilia 2012–2025 sin divergencias entre cuota-general, cuota-diferencial y banco normativo", () => {
    for (const anio of ANIOS_DEFINITIVOS) {
      const corr = correspondenciaAnualModelo100(anio)
      expect(corr.estado, String(anio)).toBe("definitivo")
      expect(estadoModelo100(anio), String(anio)).toBe("definitivo")
      expect(corr.orden, String(anio)).not.toBeNull()
      expect(corr.notaProvisional, String(anio)).toBeNull()

      const modGen = MODELO_CUOTA_GENERAL[anio]
      expect(modGen._tag).toBe("ModeloPublicado")
      if (modGen._tag === "ModeloPublicado") {
        expect(corr.orden?.idBoe).toBe(modGen.boe)
        expect(corr.sha256PdfBoe).toBe(modGen.sha256)
        expect(corr.casillas.base_liquidable_general_sometida_gravamen).toBe(
          modGen.casillas.baseLiquidableGeneral
        )
        expect(corr.casillas.minimo_estatal).toBe(modGen.casillas.minimo.estatal)
        expect(corr.casillas.minimo_autonomico).toBe(
          modGen.casillas.minimo.autonomico
        )
        expect(corr.casillas.cuota_general_estatal).toBe(
          modGen.casillas.cuotaGeneral.estatal
        )
        expect(corr.casillas.cuota_integra_estatal).toBe(
          modGen.casillas.cuotaIntegra.estatal
        )
      }

      const cierre = casillasModelo100CierreAnual(anio)
      expect(corr.casillas.total_pagos_a_cuenta).toBe(
        cierre.total_pagos_a_cuenta
      )
      expect(corr.casillas.cuota_diferencial).toBe(cierre.cuota_diferencial)
      expect(corr.casillas.resultado_declaracion).toBe(
        cierre.resultado_declaracion
      )

      const refBanco = (
        bancoCasos.modelo100 as Readonly<
          Record<
            string,
            { readonly casillas: Readonly<Record<string, string>> | null }
          >
        >
      )[String(anio)]?.casillas
      expect(refBanco).not.toBeNull()
      if (refBanco !== null && refBanco !== undefined) {
        expect(corr.casillas.base_imponible_general).toBe(
          refBanco.base_imponible_general
        )
        expect(corr.casillas.base_imponible_ahorro).toBe(
          refBanco.base_imponible_ahorro
        )
        expect(corr.casillas.base_liquidable_general).toBe(
          refBanco.base_liquidable_general
        )
        expect(corr.casillas.base_liquidable_ahorro).toBe(
          refBanco.base_liquidable_ahorro
        )
        expect(corr.casillas.cuota_liquida_estatal).toBe(
          refBanco.cuota_liquida_estatal
        )
        expect(corr.casillas.cuota_liquida_autonomica).toBe(
          refBanco.cuota_liquida_autonomica
        )
      }
    }

    // 2026 marcado explícitamente como provisional y sin numeración de casillas.
    const m2026 = CORRESPONDENCIA_ANUAL_MODELO_100[2026]
    expect(m2026.estado).toBe("provisional")
    expect(estadoModelo100(2026)).toBe("provisional")
    expect(Option.isNone(ordenModelo100(2026))).toBe(true)
    expect(m2026.orden).toBeNull()
    expect(m2026.casillas).toEqual({})
    expect(numeroCasillaUnificada(2026, "resultado_declaracion")).toBeNull()
  })

  it.effect(
    "proyecta de punta a punta todos los cambios históricos de numeración (2012→2013→2014→2015→2016→2017→2018→2025) y devolución",
    () =>
      Effect.gen(function* () {
        const esperadosResultado: ReadonlyArray<
          readonly [AnioFiscal, string | null, string | null]
        > = [
          [2012, "455", "760"],
          [2013, "366", "530"],
          [2014, "430", "610"],
          [2015, "380", "595"],
          [2016, "392", "600"],
          [2017, "0415", "0620"],
          [2018, "0435", "0670"],
          [2025, "0435", "0670"],
          [2026, null, null],
        ]

        for (const [anio, casillaBig, casillaResultado] of esperadosResultado) {
          const liq = yield* liquidarAnualUnificada({
            declaracion: {
              _tag: "General",
              hechos: hechosBase(anio),
              pagosACuenta: [
                {
                  clase: "rendimientos_trabajo",
                  importe: new Decimal("12000.00"),
                  origen: `certificado-${anio}`,
                },
              ],
            },
          })

          expect(liq.sentido, String(anio)).toBe("a_devolver")
          expect(liq.resultadoDeclaracionCentimos, String(anio)).toBeLessThan(0)
          expect(liq.estadoModelo100, String(anio)).toBe(
            anio === 2026 ? "provisional" : "definitivo"
          )

          const cBig = liq.modelo100.casillas.find(
            (c) => c.concepto === "base_imponible_general"
          )
          const cRes = liq.modelo100.casillas.find(
            (c) => c.concepto === "resultado_declaracion"
          )
          expect(cBig?.numero, `${anio}:BIG`).toBe(casillaBig)
          expect(cRes?.numero, `${anio}:RES`).toBe(casillaResultado)
          expect(cRes?.centimos, `${anio}:RES_CENTIMOS`).toBe(
            liq.resultadoDeclaracionCentimos
          )
          expect(cRes?.estadoModelo, `${anio}:ESTADO`).toBe(
            anio === 2026 ? "provisional" : "definitivo"
          )
        }
      }).pipe(Effect.provide(CatalogoNormativo.layer))
  )
})
