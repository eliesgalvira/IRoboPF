// Caso completo: fisioterapeuta con consulta propia, pacientes particulares y
// facturación parcial a una mutua (2024 y 2025). Importes calculados a mano.
// @effect-diagnostics effect/strictEffectProvide:off
import Decimal from "decimal.js"
import { Effect } from "effect"
import { describe, expect, it } from "@effect/vitest"

import type {
  EvidenciaId,
  FechaCivil,
} from "../../lib/dominio/irpf/autonomos/evidencia"
import {
  calcularModelo130,
  type TrimestreAcumulado,
} from "../../lib/dominio/irpf/autonomos/modelo-130"
import { FISIOTERAPIA } from "../../lib/dominio/irpf/autonomos/perfiles-actividad"
import { calcularReducciones } from "../../lib/dominio/irpf/autonomos/reducciones"
import {
  calcularRendimientoNeto,
  type DatosRendimiento,
} from "../../lib/dominio/irpf/autonomos/rendimiento-neto"
import { calcularRegularizacion } from "../../lib/dominio/irpf/autonomos/reta"
import { calcularRetencion } from "../../lib/dominio/irpf/autonomos/retenciones"
import { CalculoAutonomos } from "../../lib/dominio/irpf/autonomos/servicio"
import { calculado, d, doceMeses, expectImporte, gasto } from "./ayudas"

// Gastos anuales de 2024: alquiler 600 + IVA al mes, material, seguro de
// responsabilidad civil (exento), colegio y gestoría. `fraccion` reparte el
// año en trimestres acumulados.
const gastosConsulta = (fraccion: Decimal) => [
  gasto("alquiler de la consulta", fraccion.mul(7200), fraccion.mul(1512)),
  gasto("material sanitario", fraccion.mul(1200), fraccion.mul(252)),
  gasto("seguro de responsabilidad civil", fraccion.mul(300)),
  gasto("colegio profesional", fraccion.mul(240)),
  gasto("gestoría", fraccion.mul(600), fraccion.mul(126)),
]

// Camilla eléctrica: 3.000 + 660 de IVA no deducible, 10 % anual = 1 € al día en 2024.
const camilla = (diasAfecto: number, diasEjercicio: number) => ({
  descripcion: "camilla eléctrica",
  grupo: "instalaciones-mobiliario" as const,
  adquisicion: gasto("camilla eléctrica", 3000, 660),
  coeficiente: d(10),
  diasAfecto,
  diasEjercicio,
})

const actividad2024 = (
  trimestres: number,
  diasAfecto: number
): Omit<DatosRendimiento, "ejercicio" | "periodo"> => {
  const fraccion = new Decimal(trimestres).div(4)
  return {
    territorio: "general",
    modalidad: "simplificada",
    regimenIva: FISIOTERAPIA.regimenIva,
    // Particulares 30.000 + mutua 12.000 al año.
    ingresos: fraccion.mul(42000),
    gastos: gastosConsulta(fraccion),
    // Base provisional 1.000: 313 al mes.
    cuotasSeguridadSocial: fraccion.mul(3756),
    primasSeguroEnfermedad: [
      { asegurado: "titular", prima: fraccion.mul(600), discapacidad: false },
    ],
    suministrosVivienda: null,
    manutencion: [],
    amortizaciones: [camilla(diasAfecto, 366)],
    optaReduccionArt32_2: false,
  }
}

const trimestre2024 = (
  numero: 1 | 2 | 3 | 4,
  dias: number
): TrimestreAcumulado => ({
  rendimiento: actividad2024(numero, dias),
  rendimientoIrregularAcumulado: d(0),
  // La mutua retiene el 15 % de 3.000 por trimestre.
  retencionesAcumuladas: d(450 * numero),
  ingresosConRetencionAcumulados: d(3000 * numero),
})

describe("fisioterapeuta autónomo", () => {
  it("perfil: IVA exento sin deducción, retención según pagador y pago fraccionado dispensable", () => {
    expect(FISIOTERAPIA.regimenIva).toBe("exenta-sin-deduccion")
    expect(FISIOTERAPIA.retencion).toBe("segun-pagador")
    expect(FISIOTERAPIA.fundamentos).toContain("liva.a20.uno.3" as EvidenciaId)
  })

  it("retenciones: el paciente particular no retiene y la mutua retiene el 15 %", () => {
    const fecha = "2024-03-31" as FechaCivil
    const particular = calculado(
      calcularRetencion({
        fecha,
        pagador: "particular",
        territorio: "general",
        ingresoIntegro: d(60),
        inicio: null,
      })
    )
    const mutua = calculado(
      calcularRetencion({
        fecha,
        pagador: "obligado-a-retener",
        territorio: "general",
        ingresoIntegro: d(3000),
        inicio: null,
      })
    )
    expectImporte(particular.valor.importe, "0")
    expectImporte(mutua.valor.importe, "450")
  })

  it("2024: rendimiento neto anual con el IVA soportado como gasto", () => {
    const { valor } = calculado(
      calcularRendimientoNeto({
        ...actividad2024(4, 366),
        ejercicio: 2024,
        periodo: { _tag: "Anual" },
      })
    )
    // 11.430 (con IVA) + 3.756 + 500 + 366
    expectImporte(valor.gastosDeducibles, "16052")
    expectImporte(valor.rendimientoNetoPrevio, "25948")
    expectImporte(valor.dificilJustificacion, "1297.4")
    expectImporte(valor.rendimientoNeto, "24650.6")
  })

  it("2024: modelo 130 trimestral con las retenciones de la mutua", () => {
    const resultado = calculado(
      calcularModelo130({
        ejercicio: 2024,
        naturaleza: FISIOTERAPIA.naturaleza,
        trimestres: [
          trimestre2024(1, 91),
          trimestre2024(2, 182),
          trimestre2024(3, 274),
          trimestre2024(4, 366),
        ],
        // 2023: 11.000 de 40.000 con retención (27,5 %): no hay dispensa.
        referenciaDispensa: {
          _tag: "EjercicioAnterior",
          ingresos: d(40000),
          ingresosConRetencion: d(11000),
        },
        rendimientoEjercicioAnterior: { _tag: "Conocido", importe: d(22000) },
        irregularObtenidoDeFormaHabitual: false,
      })
    )
    const { trimestres, totalIngresado } = resultado.valor
    expect(
      trimestres.map((trimestre) =>
        trimestre.rendimientoNetoAcumulado.toString()
      )
    ).toEqual(["6139.375", "12278.75", "18417.175", "24650.6"])
    // T1: 1.227,875 − 450 = 777,875 → 777,88
    // T2: 2.455,75 − 777,88 − 900 = 777,87
    // T3: 3.683,435 − 1.555,75 − 1.350 = 777,685 → 777,69
    // T4: 4.930,12 − 2.333,44 − 1.800 = 796,68
    expect(
      trimestres.map((trimestre) => trimestre.aIngresar.toString())
    ).toEqual(["777.88", "777.87", "777.69", "796.68"])
    // Cuadra con el 20 % del rendimiento anual menos las retenciones.
    expectImporte(totalIngresado, "3130.12")
    expect(resultado.estado).toBe("pendiente_verificacion")
  })

  it("2024: sin cliente único ni rentas bajas, no hay reducción del art. 32", () => {
    const rendimiento = calculado(
      calcularRendimientoNeto({
        ...actividad2024(4, 366),
        ejercicio: 2024,
        periodo: { _tag: "Anual" },
      })
    ).valor
    const { valor } = calculado(
      calcularReducciones({
        ejercicio: 2024,
        rendimiento,
        rendimientoIrregular: d(0),
        irregularObtenidoDeFormaHabitual: false,
        ingresosSujetosARetencion: d(12000),
        otrasRentasNoExentas: d(0),
        discapacidad: "ninguna",
        hechosDependiente: {
          clienteUnicoOTrade: false,
          obligacionesFormales: true,
          sinRendimientosTrabajo: true,
          sinAtribucionRentas: true,
        },
        reduccionArt20: d(0),
        inicioActividad: null,
      })
    )
    expectImporte(valor.rendimientoNetoReducido, "24650.6")
  })

  it("2024 y 2025: regularización del RETA a partir del rendimiento neto", () => {
    const rn2024 = calculado(
      calcularRendimientoNeto({
        ...actividad2024(4, 366),
        ejercicio: 2024,
        periodo: { _tag: "Anual" },
      })
    ).valor.rendimientoNeto
    const reta2024 = calculado(
      calcularRegularizacion({
        ejercicio: 2024,
        rendimientoNeto: rn2024,
        cuotasSeguridadSocial: d(3756),
        meses: doceMeses(2024, 1000),
      })
    )
    expectImporte(reta2024.valor.diferencia, "294.6")

    // 2025: particulares 31.000 + mutua 14.000; base provisional 1.100 (345,40 al mes).
    const rn2025 = calculado(
      calcularRendimientoNeto({
        ...actividad2024(4, 365),
        ejercicio: 2025,
        periodo: { _tag: "Anual" },
        ingresos: d(45000),
        cuotasSeguridadSocial: d("4144.80"),
        amortizaciones: [camilla(365, 365)],
      })
    ).valor
    expectImporte(rn2025.rendimientoNeto, "27131.24")
    const reta2025 = calculado(
      calcularRegularizacion({
        ejercicio: 2025,
        rendimientoNeto: rn2025.rendimientoNeto,
        cuotasSeguridadSocial: d("4144.80"),
        meses: doceMeses(2025, 1100),
      })
    )
    expectImporte(reta2025.valor.diferencia, "965.4")
  })

  it.effect("el servicio Effect devuelve la misma traza", () =>
    Effect.gen(function* () {
      const servicio = yield* CalculoAutonomos
      const resultado = yield* servicio.rendimientoNeto({
        ...actividad2024(4, 366),
        ejercicio: 2024,
        periodo: { _tag: "Anual" },
      })
      expect(resultado._tag).toBe("Calculado")
      if (resultado._tag === "Calculado")
        expectImporte(resultado.valor.rendimientoNeto, "24650.6")
    }).pipe(Effect.provide(CalculoAutonomos.layer))
  )
})
