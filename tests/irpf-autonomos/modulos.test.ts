// Estimación objetiva (módulos Anexo I y II, 2025–2026) y modelo 131:
// importes comprobados a mano frente a las órdenes HAC/1347/2024 y HAC/1425/2025
// y el art. 110 RIRPF.
import { describe, expect, it } from "vitest"

import {
  calcularModelo131,
  calcularRendimientoModulos,
  type DatosAgricolaAnexoI,
  type DatosAutotaxis721_2,
  type DatosCafesBares673_2,
} from "../../lib/dominio/irpf/autonomos/modulos"
import { calculado, d, expectImporte } from "./ayudas"

const baseAutotaxi = (
  cambios: Partial<DatosAutotaxis721_2> = {}
): DatosAutotaxis721_2 => ({
  anexo: "anexo-ii",
  epigrafe: "721.2",
  ejercicio: 2025,
  territorio: "general",
  exclusion: {
    ingresosAnioAnterior: d(65000),
    ingresosConFacturaEmpresariosAnioAnterior: d(10000),
    comprasAnioAnterior: d(15000),
    vehiculosMaximosCualquierDia: 1,
  },
  unidades: {
    personalAsalariado: d(0),
    personalNoAsalariado: d(1),
    milesKilometros: d(60),
  },
  minoracionIncentivosEmpleo: d(0),
  minoracionAmortizacion: d(2000),
  poblacionMunicipio: "10001-a-50000",
  gastosExtraordinarios: d(0),
  otrasPercepcionesEmpresariales: d(0),
  ...cambios,
})

const baseBar = (
  cambios: Partial<DatosCafesBares673_2> = {}
): DatosCafesBares673_2 => ({
  anexo: "anexo-ii",
  epigrafe: "673.2",
  ejercicio: 2026,
  territorio: "general",
  exclusion: {
    ingresosAnioAnterior: d(120000),
    ingresosConFacturaEmpresariosAnioAnterior: d(5000),
    comprasAnioAnterior: d(40000),
    personasEmpleadasAnioAnterior: d(2),
  },
  unidades: {
    personalAsalariado: d(1),
    personalNoAsalariado: d(1),
    potenciaElectricaKw: d(10),
    mesas: d(8),
    longitudBarraMetros: d(6),
    maquinasTipoA: d(0),
    maquinasTipoB: d(1),
  },
  minoracionIncentivosEmpleo: d(500),
  minoracionAmortizacion: d(1500),
  empresaPequenaDimension: {
    sinAsalariados: false,
    hastaDosAsalariados: true,
  },
  gastosExtraordinarios: d(0),
  otrasPercepcionesEmpresariales: d(0),
  ...cambios,
})

const baseAgricola = (
  cambios: Partial<DatosAgricolaAnexoI> = {}
): DatosAgricolaAnexoI => ({
  anexo: "anexo-i",
  actividad: "cereales-citricos-horticolas-olivar",
  ejercicio: 2025,
  territorio: "general",
  exclusion: {
    ingresosAnioAnterior: d(80000),
    comprasAnioAnterior: d(30000),
  },
  ingresosComputables: d(80000),
  transformacion: false,
  amortizacionInmovilizado: d(2800),
  mediosProduccionAjenos: false,
  tierrasArrendadas: true,
  agricultorJoven: true,
  gastosExtraordinarios: d(0),
  otrasPercepcionesEmpresariales: d(0),
  ...cambios,
})

describe("estimación objetiva (módulos)", () => {
  it("Anexo II epígrafe 721.2 (autotaxis, 2025): fases 1–3 y reducción DA 1.ª del 5 %", () => {
    const res = calculado(calcularRendimientoModulos(baseAutotaxi()))
    // 1 × 7.656,89 + 60 × 45,08 = 10.361,69; − 2.000 = 8.361,69
    // × 0,85 (10.001–50.000 hab.) = 7.107,4365; − 5 % (355,371825) = 6.752,064675
    expectImporte(res.valor.rendimientoNetoPrevio, "10361.69")
    expectImporte(res.valor.rendimientoNetoMinorado, "8361.69")
    expectImporte(res.valor.rendimientoNetoModulos, "7107.4365")
    expectImporte(res.valor.reduccionGeneral, "355.371825")
    expectImporte(res.valor.rendimientoNetoActividad, "6752.064675")
    expect(res.estado).toBe("verificado_boe")
    expect(res.provisional).toBe(false)
  })

  it("Anexo II epígrafe 673.2 (otros cafés y bares, 2026): b.1 pequeña dimensión vs b.3 exceso", () => {
    // 1.643,93 + 11.413,08 + 10×94,48 (944,80) + 8×119,67 (957,36) + 6×163,76 (982,56) + 2.947,75 = 18.889,48
    // Minorado: 18.889,48 − 500 − 1.500 = 16.889,48
    // Con b.1 (hasta 2 asalariados → 0,90): 15.200,532; − 5 % (760,0266) = 14.440,5054
    const b1 = calculado(calcularRendimientoModulos(baseBar()))
    expectImporte(b1.valor.rendimientoNetoPrevio, "18889.48")
    expectImporte(b1.valor.rendimientoNetoMinorado, "16889.48")
    expectImporte(b1.valor.rendimientoNetoModulos, "15200.532")
    expectImporte(b1.valor.rendimientoNetoActividad, "14440.5054")
    expect(b1.provisional).toBe(true)

    // Sin pequeña dimensión y con 2 máquinas tipo B (+2.947,75 → previo 21.837,23, minorado 19.837,23 > 19.084,78):
    // Exceso: 752,45 × 1,30 = 978,185 → módulos = 19.084,78 + 978,185 = 20.062,965; − 5 % = 19.059,81675
    const b3 = calculado(
      calcularRendimientoModulos(
        baseBar({
          empresaPequenaDimension: null,
          unidades: {
            ...baseBar().unidades,
            maquinasTipoB: d(2),
          },
        })
      )
    )
    expectImporte(b3.valor.rendimientoNetoMinorado, "19837.23")
    expectImporte(b3.valor.rendimientoNetoModulos, "20062.965")
    expectImporte(b3.valor.rendimientoNetoActividad, "19059.81675")
  })

  it("Anexo I agrícola (cereales/olivar, 2025): índice 0,26, tierras arrendadas 0,90, DA 1.ª 5 % y agricultor joven 25 %", () => {
    const res = calculado(calcularRendimientoModulos(baseAgricola()))
    // 80.000 × 0,26 = 20.800; − 2.800 = 18.000; × 0,90 = 16.200; − 5 % (810) = 15.390; − 25 % (3.847,50) = 11.542,50
    expectImporte(res.valor.rendimientoNetoPrevio, "20800")
    expectImporte(res.valor.rendimientoNetoMinorado, "18000")
    expectImporte(res.valor.rendimientoNetoModulos, "16200")
    expectImporte(res.valor.reduccionGeneral, "810")
    expectImporte(res.valor.reduccionAgricultorJoven, "3847.5")
    expectImporte(res.valor.rendimientoNetoActividad, "11542.5")
    expect(res.estado).toBe("verificado_boe")

    // Anexo I, instrucción 2.3.g): cereales 30.000 € sin agricultor joven →
    // 30.000 × 0,26 = 7.800 ≤ 9.447,91 → × 0,90 = 7.020 → × 0,95 (DA 1.ª) = 6.669 € (no 7.410 €).
    const bajoUmbral = calculado(
      calcularRendimientoModulos(
        baseAgricola({
          ingresosComputables: d(30000),
          amortizacionInmovilizado: d(0),
          tierrasArrendadas: false,
          agricultorJoven: false,
        })
      )
    )
    expectImporte(bajoUmbral.valor.rendimientoNetoPrevio, "7800")
    expectImporte(bajoUmbral.valor.rendimientoNetoMinorado, "7800")
    expectImporte(bajoUmbral.valor.rendimientoNetoModulos, "7020")
    expectImporte(bajoUmbral.valor.reduccionGeneral, "351")
    expectImporte(bajoUmbral.valor.rendimientoNetoActividad, "6669")

    // Incompatibilidad con agricultor joven (25 %): no aplica el 0,90 de 2.3.g).
    const jovenBajoUmbral = calculado(
      calcularRendimientoModulos(
        baseAgricola({
          ingresosComputables: d(30000),
          amortizacionInmovilizado: d(0),
          tierrasArrendadas: false,
          agricultorJoven: true,
        })
      )
    )
    expectImporte(jovenBajoUmbral.valor.rendimientoNetoModulos, "7800")
  })

  it("falla cerrado cuando se superan las magnitudes excluyentes del art. 31 LIRPF / art. 3 Orden módulos", () => {
    const casos = [
      baseAutotaxi({
        exclusion: { ...baseAutotaxi().exclusion, ingresosAnioAnterior: d(250001) },
      }),
      baseAutotaxi({
        exclusion: {
          ...baseAutotaxi().exclusion,
          ingresosConFacturaEmpresariosAnioAnterior: d(125001),
        },
      }),
      baseAutotaxi({
        exclusion: { ...baseAutotaxi().exclusion, comprasAnioAnterior: d(250001) },
      }),
      baseAutotaxi({
        exclusion: {
          ...baseAutotaxi().exclusion,
          vehiculosMaximosCualquierDia: 4,
        },
      }),
      baseBar({
        exclusion: {
          ...baseBar().exclusion,
          personasEmpleadasAnioAnterior: d("8.5"),
        },
      }),
      baseAgricola({
        exclusion: { ...baseAgricola().exclusion, ingresosAnioAnterior: d(250001) },
      }),
    ]
    for (const caso of casos) {
      const res = calcularRendimientoModulos(caso)
      expect(res._tag).toBe("Incompleto")
    }
    expect(
      calcularRendimientoModulos(baseAutotaxi({ ejercicio: 2024 }))._tag
    ).toBe("FueraDeAlcance")
  })
})

describe("modelo 131 (pagos fraccionados en estimación objetiva)", () => {
  it("empresarial: 2 % (0 asalariados), 3 % (1 asalariado) y 4 % (≥ 2) con minoración art. 110.3.c", () => {
    const sinAsalariados = calculado(
      calcularModelo131({
        clase: "empresarial-modulos",
        ejercicio: 2025,
        territorio: "general",
        rendimientoNetoDatosBase: d(10000),
        personasAsalariadasDatosBase: 0,
        trimestres: [
          { retencionesTrimestre: d(0) },
          { retencionesTrimestre: d(0) },
          { retencionesTrimestre: d(0) },
          { retencionesTrimestre: d(0) },
        ],
        // Rendimiento anterior 9.500 → minoración 75 €/trimestre.
        rendimientoEjercicioAnterior: { _tag: "Conocido", importe: d(9500) },
      })
    )
    // 2 % × 10.000 = 200; − 75 = 125 × 4 = 500
    expectImporte(sinAsalariados.valor.porcentajeAplicado, "2")
    expect(
      sinAsalariados.valor.trimestres.map((t) => t.aIngresar.toFixed(2))
    ).toEqual(["125.00", "125.00", "125.00", "125.00"])
    expectImporte(sinAsalariados.valor.totalIngresado, "500")

    const unAsalariado = calculado(
      calcularModelo131({
        clase: "empresarial-modulos",
        ejercicio: 2025,
        territorio: "general",
        rendimientoNetoDatosBase: d(15000),
        personasAsalariadasDatosBase: 1,
        trimestres: [
          { retencionesTrimestre: d(0) },
          { retencionesTrimestre: d(0) },
          { retencionesTrimestre: d(0) },
          { retencionesTrimestre: d(0) },
        ],
        rendimientoEjercicioAnterior: { _tag: "Conocido", importe: d(15000) },
      })
    )
    expectImporte(unAsalariado.valor.porcentajeAplicado, "3")
    expectImporte(unAsalariado.valor.totalIngresado, "1800")

    const dosAsalariados = calculado(
      calcularModelo131({
        clase: "empresarial-modulos",
        ejercicio: 2025,
        territorio: "general",
        rendimientoNetoDatosBase: d(15000),
        personasAsalariadasDatosBase: 2,
        trimestres: [
          { retencionesTrimestre: d(0) },
          { retencionesTrimestre: d(0) },
          { retencionesTrimestre: d(0) },
          { retencionesTrimestre: d(0) },
        ],
        rendimientoEjercicioAnterior: { _tag: "Conocido", importe: d(15000) },
      })
    )
    expectImporte(dosAsalariados.valor.porcentajeAplicado, "4")
    expectImporte(dosAsalariados.valor.totalIngresado, "2400")
  })

  it("agrícola: 2 % trimestral con arrastre de retenciones excesivas (art. 110.3.b.1.º) y fallo cerrado si falta referenciaDispensa", () => {
    // Regresión art. 109.3 RIRPF: omitir referenciaDispensa no puede fabricar 800 € de pagos fraccionados.
    const sinReferencia = calcularModelo131({
      clase: "agricola-modulos",
      ejercicio: 2025,
      territorio: "general",
      trimestres: [
        { ingresosTrimestre: d(10000), retencionesTrimestre: d(300) },
        { ingresosTrimestre: d(20000), retencionesTrimestre: d(0) },
        { ingresosTrimestre: d(15000), retencionesTrimestre: d(100) },
        { ingresosTrimestre: d(25000), retencionesTrimestre: d(200) },
      ],
      rendimientoEjercicioAnterior: { _tag: "Conocido", importe: d(20000) },
    })
    expect(sinReferencia._tag).toBe("Incompleto")

    const res = calculado(
      calcularModelo131({
        clase: "agricola-modulos",
        ejercicio: 2025,
        territorio: "general",
        trimestres: [
          { ingresosTrimestre: d(10000), retencionesTrimestre: d(300) }, // bruto 200, ret 300 → 0, arrastre 100
          { ingresosTrimestre: d(20000), retencionesTrimestre: d(0) }, // bruto 400 − 100 arrastre = 300
          { ingresosTrimestre: d(15000), retencionesTrimestre: d(100) }, // bruto 300 − 100 = 200
          { ingresosTrimestre: d(25000), retencionesTrimestre: d(200) }, // bruto 500 − 200 = 300
        ],
        rendimientoEjercicioAnterior: { _tag: "Conocido", importe: d(20000) },
        referenciaDispensa: {
          _tag: "EjercicioAnterior",
          ingresos: d(70000),
          ingresosConRetencion: d(30000), // 42,86 % < 70 % → obligado
        },
      })
    )
    expect(res.valor.trimestres.map((t) => t.aIngresar.toFixed(2))).toEqual([
      "0.00",
      "300.00",
      "200.00",
      "300.00",
    ])
    expectImporte(res.valor.totalIngresado, "800")
    expectImporte(res.valor.totalRetenciones, "600")
  })

  it("agrícola dispensado del Modelo 131 (RIRPF art. 109.3, ≥ 70 % con retención año anterior): 0 pagos fraccionados y retenciones intactas", () => {
    const dispensado = calculado(
      calcularModelo131({
        clase: "agricola-modulos",
        ejercicio: 2025,
        territorio: "general",
        trimestres: [
          { ingresosTrimestre: d(15000), retencionesTrimestre: d(250) },
          { ingresosTrimestre: d(15000), retencionesTrimestre: d(250) },
          { ingresosTrimestre: d(15000), retencionesTrimestre: d(250) },
          { ingresosTrimestre: d(15000), retencionesTrimestre: d(250) },
        ],
        rendimientoEjercicioAnterior: { _tag: "Conocido", importe: d(15000) },
        referenciaDispensa: {
          _tag: "EjercicioAnterior",
          ingresos: d(50000),
          ingresosConRetencion: d(40000), // 80 % ≥ 70 %
        },
      })
    )
    expect(dispensado.valor.trimestres.every((t) => !t.obligado)).toBe(true)
    expectImporte(dispensado.valor.totalIngresado, "0")
    expectImporte(dispensado.valor.totalRetenciones, "1000")
  })
})
