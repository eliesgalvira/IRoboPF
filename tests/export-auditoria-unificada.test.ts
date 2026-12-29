// @effect-diagnostics effect/strictEffectProvide:off
import Decimal from "decimal.js"
import { Effect, Option } from "effect"
import { describe, expect, it } from "@effect/vitest"

import { CatalogoNormativo } from "../lib/catalogo/catalogo-normativo"
import { sinDiscapacidad } from "../lib/dominio/irpf/caso-fiscal-anual"
import { liquidarAnualUnificada } from "../lib/dominio/irpf/liquidar-anual-unificada"
import type { HechosCorte1 } from "../lib/dominio/irpf/liquidar-corte1"
import {
  sinMovilidad,
  todoElTrabajo,
} from "../lib/dominio/irpf/trabajo/rendimiento-trabajo"
import { DEVENGO_ORDINARIO } from "../lib/dominio/irpf/trabajo/traza-normativa"
import type { AnioFiscal } from "../lib/dominio/normativa/anio-fiscal"
import {
  exportarBufferXlsxLiquidacionUnificada,
  formatearCentimosExacto,
  leerAuditoriaLiquidacionUnificada,
} from "../lib/export/auditoria-liquidacion-unificada"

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

describe("exportación local de auditoría desde liquidarAnualUnificada", () => {
  it("formatea céntimos enteros exactos con signo en BigInt sin coma flotante", () => {
    expect(formatearCentimosExacto(0)).toBe("0.00")
    expect(formatearCentimosExacto(81_100)).toBe("811.00")
    expect(formatearCentimosExacto(-188_900)).toBe("-1889.00")
    expect(formatearCentimosExacto(-5)).toBe("-0.05")
  })

  it.effect(
    "exporta y reabre una devolución definitiva de 2025 preservando año, casillas, signos, céntimos y fuentes",
    () =>
      Effect.gen(function* () {
        const liq = yield* liquidarAnualUnificada({
          declaracion: {
            _tag: "General",
            hechos: hechosN024(2025),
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

        const bytes = yield* exportarBufferXlsxLiquidacionUnificada(liq)
        expect(bytes.byteLength).toBeGreaterThan(5_000)

        const leido = yield* leerAuditoriaLiquidacionUnificada(bytes)
        expect(leido.ejercicio).toBe(2025)
        expect(leido.residencia).toBe("castilla-la-mancha")
        expect(leido.estadoModelo100).toBe("definitivo")
        expect(leido.ordenBoe).toBe("BOE-A-2026-7041")
        expect(leido.notaProvisional).toBeNull()
        expect(leido.catalogoIdentidadSha256).toBe(
          liq.corte1.catalogo.identidad
        )
        expect(leido.sentidoResultado).toBe("a_devolver")
        expect(leido.resultadoSigno).toBe("negativo")
        expect(leido.cuotaLiquidaTotalCentimos).toBe(581_100)
        expect(leido.totalPagosACuentaCentimos).toBe(650_000)
        expect(leido.cuotaDiferencialCentimos).toBe(-68_900)
        expect(leido.resultadoDeclaracionCentimos).toBe(-188_900)
        expect(leido.fuentesCount).toBeGreaterThanOrEqual(13)
        expect(leido.trazaCount).toBeGreaterThan(10)

        const cBlg = leido.casillas.find(
          (c) => c.concepto === "base_liquidable_general"
        )
        const cMat = leido.casillas.find(
          (c) => c.concepto === "deduccion_maternidad"
        )
        const cRes = leido.casillas.find(
          (c) => c.concepto === "resultado_declaracion"
        )
        expect(cBlg).toMatchObject({
          casilla: "0500",
          centimos: 2_900_000,
          euros: "29000.00",
          signo: "positivo",
          estadoModelo: "definitivo",
          fuenteBoe: "BOE-A-2026-7041",
        })
        expect(cMat).toMatchObject({
          casilla: "0611",
          centimos: 120_000,
          euros: "1200.00",
        })
        expect(cRes).toMatchObject({
          casilla: "0670",
          centimos: -188_900,
          euros: "-1889.00",
          signo: "negativo",
          estadoModelo: "definitivo",
        })
      }).pipe(Effect.provide(CatalogoNormativo.layer))
  )

  it.effect(
    "exporta y reabre ejercicio histórico (2013) y ejercicio provisional (2026) con su numeración o provisionalidad intactas",
    () =>
      Effect.gen(function* () {
        const liq2013 = yield* liquidarAnualUnificada({
          declaracion: {
            _tag: "General",
            hechos: hechosN024(2013),
            pagosACuenta: [
              {
                clase: "rendimientos_trabajo",
                importe: new Decimal("5000.00"),
                origen: "certificado-2013",
              },
            ],
          },
        })
        const leido2013 = yield* exportarBufferXlsxLiquidacionUnificada(
          liq2013
        ).pipe(Effect.flatMap(leerAuditoriaLiquidacionUnificada))

        expect(leido2013.ejercicio).toBe(2013)
        expect(leido2013.estadoModelo100).toBe("definitivo")
        expect(leido2013.ordenBoe).toBe("BOE-A-2014-3123")
        expect(
          leido2013.casillas.find((c) => c.concepto === "resultado_declaracion")
            ?.casilla
        ).toBe("530")

        const liq2026 = yield* liquidarAnualUnificada({
          declaracion: {
            _tag: "General",
            hechos: hechosN024(2026),
            pagosACuenta: [
              {
                clase: "rendimientos_trabajo",
                importe: new Decimal("5000.00"),
                origen: "certificado-2026",
              },
            ],
          },
        })
        const leido2026 = yield* exportarBufferXlsxLiquidacionUnificada(
          liq2026
        ).pipe(Effect.flatMap(leerAuditoriaLiquidacionUnificada))

        expect(leido2026.ejercicio).toBe(2026)
        expect(leido2026.estadoModelo100).toBe("provisional")
        expect(leido2026.ordenBoe).toBeNull()
        expect(leido2026.notaProvisional).not.toBeNull()
        expect(leido2026.casillas.every((c) => c.casilla === null)).toBe(true)
        expect(
          leido2026.casillas.every((c) => c.estadoModelo === "provisional")
        ).toBe(true)
        expect(leido2026.resultadoDeclaracionCentimos).toBe(
          liq2026.resultadoDeclaracionCentimos
        )
      }).pipe(Effect.provide(CatalogoNormativo.layer))
  )
})
