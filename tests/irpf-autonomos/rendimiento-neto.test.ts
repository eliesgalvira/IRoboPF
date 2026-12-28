// Rendimiento neto en estimación directa: importes calculados a mano.
import type Decimal from "decimal.js"
import { describe, expect, it } from "vitest"

import {
  LIMITE_DIFICIL_JUSTIFICACION,
  MANUTENCION_LIMITES,
  SEGURO_ENFERMEDAD_LIMITE_DISCAPACIDAD,
} from "../../lib/dominio/irpf/autonomos/datos-rendimiento"
import {
  calcularRendimientoNeto,
  type GastoManutencion,
} from "../../lib/dominio/irpf/autonomos/rendimiento-neto"
import {
  calculado,
  d,
  datosRendimiento,
  expectImporte,
  gasto,
  paso,
  sinTramos,
} from "./ayudas"

describe("estimación directa simplificada", () => {
  it("fisioterapia 2024: IVA soportado como gasto y gastos con límite propio", () => {
    const resultado = calculado(
      calcularRendimientoNeto(
        datosRendimiento({
          ejercicio: 2024,
          regimenIva: "exenta-sin-deduccion",
          ingresos: d(48000),
          gastos: [
            gasto("alquiler del local", 9600, 2016),
            gasto("material sanitario", 1000, 210),
            gasto("colegio profesional", 300),
          ],
          cuotasSeguridadSocial: d(3600),
          primasSeguroEnfermedad: [
            { asegurado: "titular", prima: d(700), discapacidad: false },
            { asegurado: "hijo", prima: d(300), discapacidad: false },
          ],
          suministrosVivienda: {
            gasto: gasto("luz, agua e internet", 1200, 252),
            metrosAfectos: d(20),
            metrosTotales: d(100),
          },
          manutencion: [
            {
              dia: "2024-03-04",
              gasto: gasto("menú", "18.18", "1.82"),
              destino: "espana",
              pernocta: false,
              establecimientoRestauracion: true,
              pagoElectronico: true,
            },
            {
              dia: "2024-03-05",
              gasto: gasto("menú", 40, 4),
              destino: "espana",
              pernocta: false,
              establecimientoRestauracion: true,
              pagoElectronico: true,
            },
            {
              dia: "2024-03-06",
              gasto: gasto("menú", 15, "1.5"),
              destino: "espana",
              pernocta: false,
              establecimientoRestauracion: true,
              pagoElectronico: false,
            },
          ],
          amortizaciones: [
            {
              descripcion: "ordenador",
              grupo: "equipos-informaticos",
              adquisicion: gasto("ordenador", 1000, 210),
              coeficiente: d(26),
              diasAfecto: 366,
              diasEjercicio: 366,
            },
            {
              descripcion: "camilla",
              grupo: "instalaciones-mobiliario",
              adquisicion: gasto("camilla", 2000, 420),
              coeficiente: d(10),
              diasAfecto: 183,
              diasEjercicio: 366,
            },
          ],
        })
      )
    )
    const { valor, pasos } = resultado
    // 9.600 + 2.016 + 1.000 + 210 + 300
    expectImporte(paso(pasos, "gastos-generales").resultado, "13126")
    // min(700, 500) + min(300, 500)
    expectImporte(paso(pasos, "seguro-enfermedad").resultado, "800")
    // 1.452 × 30 % × 20/100
    expectImporte(paso(pasos, "suministros-vivienda").resultado, "87.12")
    // 20 + min(44, 26,67) + 0 (sin pago electrónico)
    expectImporte(paso(pasos, "manutencion").resultado, "46.67")
    // 1.210 × 26 % y 2.420 × 10 % × 183/366
    expectImporte(paso(pasos, "amortizacion.1").resultado, "314.6")
    expectImporte(paso(pasos, "amortizacion.2").resultado, "121")
    expectImporte(valor.gastosDeducibles, "18095.39")
    expectImporte(valor.rendimientoNetoPrevio, "29904.61")
    // 5 % de 29.904,61, por debajo de 2.000
    expectImporte(valor.dificilJustificacion, "1495.2305")
    expectImporte(valor.rendimientoNeto, "28409.3795")
    // IVA como gasto, cuota RETA y prorrata por días: método sin literal.
    expect(resultado.estado).toBe("pendiente_verificacion")
    expect(paso(pasos, "amortizacion.1").fundamentos).not.toContain(
      "pendiente.amortizacion-prorrata-dias"
    )
    expect(paso(pasos, "amortizacion.2").fundamentos).toContain(
      "pendiente.amortizacion-prorrata-dias"
    )
    expect(paso(pasos, "amortizacion.2").fundamentos).toContain(
      "pendiente.iva-soportado-no-deducible-mayor-gasto"
    )
    expect(resultado.provisional).toBe(false)
  })

  it("con derecho a deducir, el IVA soportado no es gasto", () => {
    const datos = { ingresos: d(10000), gastos: [gasto("alquiler", 1000, 210)] }
    const exenta = calculado(
      calcularRendimientoNeto(
        datosRendimiento({ ...datos, regimenIva: "exenta-sin-deduccion" })
      )
    )
    const plena = calculado(
      calcularRendimientoNeto(
        datosRendimiento({ ...datos, regimenIva: "con-deduccion-plena" })
      )
    )
    expectImporte(exenta.valor.gastosDeducibles, "1210")
    expectImporte(plena.valor.gastosDeducibles, "1000")
    expect(paso(plena.pasos, "gastos-generales").estado).toBe("verificado_boe")
  })

  const previo35000 = (cambios: Parameters<typeof datosRendimiento>[0]) =>
    calculado(
      calcularRendimientoNeto(
        datosRendimiento({
          ingresos: d(40000),
          gastos: [gasto("compras", 5000)],
          ...cambios,
        })
      )
    )

  it("difícil justificación por ejercicio: 5 %, 7 % (2023), tope de 2.000 y 2026", () => {
    expectImporte(
      previo35000({ ejercicio: 2025 }).valor.dificilJustificacion,
      "1750"
    )
    expectImporte(
      previo35000({ ejercicio: 2023 }).valor.dificilJustificacion,
      "2000"
    )
    const anual2026 = previo35000({ ejercicio: 2026 })
    // 10 % de 35.000 = 3.500, tope 3.000 (DA 67.ª LIRPF)
    expectImporte(anual2026.valor.dificilJustificacion, "3000")
    expect(anual2026.provisional).toBe(true)
    expect(anual2026.estado).toBe("verificado_boe")
  })

  it("2012–2014 sin tope; desde 2015 con tope de 2.000", () => {
    const datos = { ingresos: d(55000), gastos: [gasto("compras", 5000)] }
    expectImporte(
      calculado(
        calcularRendimientoNeto(datosRendimiento({ ...datos, ejercicio: 2014 }))
      ).valor.dificilJustificacion,
      "2500"
    )
    expectImporte(
      calculado(
        calcularRendimientoNeto(datosRendimiento({ ...datos, ejercicio: 2015 }))
      ).valor.dificilJustificacion,
      "2000"
    )
  })

  it("2026: los pagos fraccionados T1–T3 siguen en el 5 % y el T4 aplica la DA 67.ª", () => {
    const tercer = previo35000({
      ejercicio: 2026,
      periodo: { _tag: "PagoFraccionado", trimestre: 3 },
    })
    expectImporte(tercer.valor.dificilJustificacion, "1750")
    const cuarto = previo35000({
      ejercicio: 2026,
      periodo: { _tag: "PagoFraccionado", trimestre: 4 },
    })
    expectImporte(cuarto.valor.dificilJustificacion, "3000")
    expect(paso(cuarto.pasos, "dificil-justificacion").fundamentos).toContain(
      "rdl-43-2026.da67.apartado-3"
    )
  })

  it("la opción por el art. 32.2 anula la difícil justificación", () => {
    const resultado = previo35000({
      ejercicio: 2024,
      optaReduccionArt32_2: true,
    })
    expectImporte(resultado.valor.dificilJustificacion, "0")
    expect(
      paso(resultado.pasos, "dificil-justificacion").fundamentos
    ).toContain("lirpf.a32.2015.apartado-2-2-a")
  })

  it("con rendimiento previo negativo no hay difícil justificación y el paso queda pendiente", () => {
    const resultado = calculado(
      calcularRendimientoNeto(
        datosRendimiento({
          ingresos: d(1000),
          gastos: [gasto("compras", 3000)],
        })
      )
    )
    expectImporte(resultado.valor.rendimientoNeto, "-2000")
    expect(paso(resultado.pasos, "dificil-justificacion").estado).toBe(
      "pendiente_verificacion"
    )
  })

  it("seguro de enfermedad con discapacidad: 500 en 2015, 1.500 desde 2016", () => {
    const primas = [
      { asegurado: "titular", prima: d(2000), discapacidad: true },
    ]
    const de = (ejercicio: 2015 | 2016) =>
      paso(
        calculado(
          calcularRendimientoNeto(
            datosRendimiento({
              ejercicio,
              ingresos: d(10000),
              primasSeguroEnfermedad: primas,
            })
          )
        ).pasos,
        "seguro-enfermedad"
      ).resultado
    expectImporte(de(2015), "500")
    expectImporte(de(2016), "1500")
  })
})

describe("supuestos sin regla o fuera de alcance", () => {
  it("suministros de la vivienda antes de 2018: incompleto, sin importe de reserva", () => {
    const resultado = calcularRendimientoNeto(
      datosRendimiento({
        ejercicio: 2017,
        ingresos: d(10000),
        suministrosVivienda: {
          gasto: gasto("luz", 600),
          metrosAfectos: d(10),
          metrosTotales: d(80),
        },
      })
    )
    expect(resultado._tag).toBe("Incompleto")
    if (resultado._tag === "Incompleto")
      expect(resultado.causas[0].concepto).toBe("Suministros de la vivienda")
  })

  it("manutención antes de 2018: incompleto", () => {
    const resultado = calcularRendimientoNeto(
      datosRendimiento({
        ejercicio: 2017,
        ingresos: d(10000),
        manutencion: [
          {
            dia: "2017-05-02",
            gasto: gasto("menú", 20),
            destino: "espana",
            pernocta: false,
            establecimientoRestauracion: true,
            pagoElectronico: true,
          },
        ],
      })
    )
    expect(resultado._tag).toBe("Incompleto")
  })

  it("coeficiente de amortización por encima del máximo de la tabla: incompleto", () => {
    const resultado = calcularRendimientoNeto(
      datosRendimiento({
        ingresos: d(10000),
        amortizaciones: [
          {
            descripcion: "ordenador",
            grupo: "equipos-informaticos",
            adquisicion: gasto("ordenador", 1000),
            coeficiente: d(30),
            diasAfecto: 366,
            diasEjercicio: 366,
          },
        ],
      })
    )
    expect(resultado._tag).toBe("Incompleto")
  })

  it("amortización en estimación directa normal antes de 2015: fuera de alcance", () => {
    const resultado = calcularRendimientoNeto(
      datosRendimiento({
        ejercicio: 2014,
        modalidad: "normal",
        ingresos: d(10000),
        amortizaciones: [
          {
            descripcion: "camilla",
            grupo: "instalaciones-mobiliario",
            adquisicion: gasto("camilla", 2000),
            coeficiente: d(10),
            diasAfecto: 365,
            diasEjercicio: 365,
          },
        ],
      })
    )
    expect(resultado._tag).toBe("FueraDeAlcance")
  })

  it("estimación directa normal 2015–2026: tabla LIS art. 12.1.a, sin difícil justificación y límite propio frente a simplificada", () => {
    const equipo = {
      descripcion: "servidor clínico",
      grupo: "equipos-informaticos" as const,
      adquisicion: gasto("servidor clínico", 4000),
      coeficiente: d(26),
      diasAfecto: 365,
      diasEjercicio: 365,
    }
    // 26 % es válido en simplificada (Orden 27-3-1998), pero excede el 25 % del art. 12.1.a LIS en normal.
    const simplificada26 = calculado(
      calcularRendimientoNeto(
        datosRendimiento({
          ejercicio: 2025,
          modalidad: "simplificada",
          ingresos: d(30000),
          amortizaciones: [equipo],
        })
      )
    )
    expectImporte(
      paso(simplificada26.pasos, "amortizacion.1").resultado,
      "1040"
    )

    const normal26 = calcularRendimientoNeto(
      datosRendimiento({
        ejercicio: 2025,
        modalidad: "normal",
        ingresos: d(30000),
        amortizaciones: [equipo],
      })
    )
    expect(normal26._tag).toBe("Incompleto")

    const normal25 = calculado(
      calcularRendimientoNeto(
        datosRendimiento({
          ejercicio: 2025,
          modalidad: "normal",
          ingresos: d(30000),
          amortizaciones: [
            { ...equipo, coeficiente: d(25) },
            {
              descripcion: "ecógrafo",
              grupo: "equipos-medicos",
              adquisicion: gasto("ecógrafo", 10000),
              coeficiente: d(15),
              diasAfecto: 365,
              diasEjercicio: 365,
            },
          ],
        })
      )
    )
    // 4.000 × 25 % = 1.000; 10.000 × 15 % = 1.500; difícil justificación = 0.
    expectImporte(paso(normal25.pasos, "amortizacion.1").resultado, "1000")
    expectImporte(paso(normal25.pasos, "amortizacion.2").resultado, "1500")
    expectImporte(normal25.valor.gastosDeducibles, "2500")
    expectImporte(normal25.valor.dificilJustificacion, "0")
    expectImporte(normal25.valor.rendimientoNeto, "27500")
    expect(paso(normal25.pasos, "amortizacion.1").fundamentos).toContain(
      "lis.a12.2015.apartado-1-a"
    )

    // LIS art. 12.1.a / RIS art. 4.1: equipos informáticos [100/8 = 12,5 %, 25 %].
    // Un 5 % sobre 10.000 € queda por debajo del coeficiente lineal mínimo de tablas → Incompleto.
    const normalBajoMinimo = calcularRendimientoNeto(
      datosRendimiento({
        ejercicio: 2025,
        modalidad: "normal",
        ingresos: d(30000),
        amortizaciones: [
          {
            descripcion: "equipo informático",
            grupo: "equipos-informaticos",
            adquisicion: gasto("equipo informático", 10000),
            coeficiente: d(5),
            diasAfecto: 365,
            diasEjercicio: 365,
          },
        ],
      })
    )
    expect(normalBajoMinimo._tag).toBe("Incompleto")

    const normalEnMinimo = calculado(
      calcularRendimientoNeto(
        datosRendimiento({
          ejercicio: 2025,
          modalidad: "normal",
          ingresos: d(30000),
          amortizaciones: [
            {
              descripcion: "equipo informático",
              grupo: "equipos-informaticos",
              adquisicion: gasto("equipo informático", 10000),
              coeficiente: d("12.5"),
              diasAfecto: 365,
              diasEjercicio: 365,
            },
          ],
        })
      )
    )
    expectImporte(
      paso(normalEnMinimo.pasos, "amortizacion.1").resultado,
      "1250"
    )
  })
})

const comida = (
  dia: string,
  importe: Decimal.Value,
  cambios: Partial<GastoManutencion> = {}
): GastoManutencion => ({
  dia,
  gasto: gasto("menú", importe),
  destino: "espana",
  pernocta: false,
  establecimientoRestauracion: true,
  pagoElectronico: true,
  ...cambios,
})

describe("límites por persona asegurada y por día", () => {
  it("seguro: dos pólizas del mismo asegurado comparten un único tope de 500", () => {
    const { valor, pasos } = calculado(
      calcularRendimientoNeto(
        datosRendimiento({
          ejercicio: 2024,
          modalidad: "normal",
          ingresos: d(30000),
          primasSeguroEnfermedad: [
            { asegurado: "titular", prima: d(400), discapacidad: false },
            { asegurado: "titular", prima: d(400), discapacidad: false },
            { asegurado: "cónyuge", prima: d(300), discapacidad: false },
          ],
        })
      )
    )
    // min(800, 500) + min(300, 500)
    expectImporte(paso(pasos, "seguro-enfermedad").resultado, "800")
    expectImporte(valor.gastosDeducibles, "800")
  })

  it("seguro: un asegurado con discapacidad tiene un único tope de 1.500", () => {
    const { pasos } = calculado(
      calcularRendimientoNeto(
        datosRendimiento({
          ejercicio: 2024,
          modalidad: "normal",
          ingresos: d(30000),
          primasSeguroEnfermedad: [
            { asegurado: "titular", prima: d(1000), discapacidad: true },
            { asegurado: "titular", prima: d(1000), discapacidad: true },
          ],
        })
      )
    )
    expectImporte(paso(pasos, "seguro-enfermedad").resultado, "1500")
  })

  it("seguro: discapacidad contradictoria para el mismo asegurado, incompleto", () => {
    expect(
      calcularRendimientoNeto(
        datosRendimiento({
          ejercicio: 2024,
          ingresos: d(30000),
          primasSeguroEnfermedad: [
            { asegurado: "titular", prima: d(400), discapacidad: false },
            { asegurado: "titular", prima: d(400), discapacidad: true },
          ],
        })
      )._tag
    ).toBe("Incompleto")
  })

  it("manutención: dos comidas el mismo día en España sin pernocta, un tope de 26,67", () => {
    const { pasos } = calculado(
      calcularRendimientoNeto(
        datosRendimiento({
          ejercicio: 2024,
          modalidad: "normal",
          ingresos: d(30000),
          manutencion: [
            comida("2024-03-04", 20),
            comida("2024-03-04", 20),
            comida("2024-03-05", 20),
            comida("2024-03-05", 20, { pagoElectronico: false }),
          ],
        })
      )
    )
    // 4-mar: min(40, 26,67); 5-mar: min(20, 26,67); la comida en efectivo, 0
    expectImporte(paso(pasos, "manutencion").resultado, "46.67")
  })

  it("manutención: pernocta contradictoria el mismo día, incompleto", () => {
    expect(
      calcularRendimientoNeto(
        datosRendimiento({
          ejercicio: 2024,
          ingresos: d(30000),
          manutencion: [
            comida("2024-03-04", 20),
            comida("2024-03-04", 20, { pernocta: true }),
          ],
        })
      )._tag
    ).toBe("Incompleto")
  })

  it("manutención: pernocta contradictoria el mismo día con una comida en efectivo, incompleto", () => {
    expect(
      calcularRendimientoNeto(
        datosRendimiento({
          ejercicio: 2024,
          ingresos: d(30000),
          manutencion: [
            comida("2024-03-04", 20),
            comida("2024-03-04", 20, {
              pernocta: true,
              pagoElectronico: false,
            }),
          ],
        })
      )._tag
    ).toBe("Incompleto")
  })
})

describe("Ceuta y Melilla", () => {
  it("simplificada con derecho al art. 68.4: fuera de alcance, nunca el porcentaje general", () => {
    const resultado = calcularRendimientoNeto(
      datosRendimiento({
        ejercicio: 2026,
        territorio: "ceuta-melilla",
        ingresos: d(20000),
      })
    )
    expect(resultado._tag).toBe("FueraDeAlcance")
  })
})

describe("parámetros obligatorios ausentes: incompleto, nunca verificado", () => {
  const caso = () =>
    calcularRendimientoNeto(
      datosRendimiento({
        ejercicio: 2024,
        ingresos: d(100000),
        primasSeguroEnfermedad: [
          { asegurado: "titular", prima: d(1500), discapacidad: true },
        ],
        manutencion: [comida("2024-03-04", 20)],
      })
    )

  it("el caso completo es calculable con el catálogo íntegro", () => {
    const { valor } = calculado(caso())
    // 1.500 + 20 = 1.520; difícil justificación tope 2.000
    expectImporte(valor.gastosDeducibles, "1520")
    expectImporte(valor.dificilJustificacion, "2000")
  })

  it.each([
    ["límite de difícil justificación", LIMITE_DIFICIL_JUSTIFICACION],
    [
      "límite de seguro por discapacidad",
      SEGURO_ENFERMEDAD_LIMITE_DISCAPACIDAD,
    ],
    ["límite de manutención", MANUTENCION_LIMITES.espanaSinPernocta],
  ])("sin %s: incompleto", (_, serie) => {
    const resultado = sinTramos(serie, caso)
    expect(resultado._tag).toBe("Incompleto")
    if (resultado._tag === "Incompleto")
      expect(resultado.causas[0]?.concepto).toBe(serie.descripcion)
  })

  it("2014: la ausencia legal del límite de difícil justificación sí permite calcular", () => {
    const { valor } = calculado(
      calcularRendimientoNeto(
        datosRendimiento({ ejercicio: 2014, ingresos: d(100000) })
      )
    )
    expectImporte(valor.dificilJustificacion, "5000")
  })
})
