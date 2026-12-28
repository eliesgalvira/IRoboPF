import { describe, expect, it } from "@effect/vitest"

import { calcularEficienciaEnergetica } from "../eficiencia-energetica"
import { calcularEmpresasNuevaCreacion } from "../empresas-nueva-creacion"
import type {
  EficienciaEnergetica,
  ExcesoPendiente,
  VehiculosElectricos,
} from "../entrada"
import { calcularVehiculosElectricos } from "../vehiculos-electricos"
import { cuotas } from "./entradas"

describe("empresas de nueva o reciente creación (art. 68.1)", () => {
  const suscripcion = (fecha: string, importeCentimos: number) => ({
    fecha,
    importeCentimos,
  })

  it("no existe en 2012", () => {
    expect(
      calcularEmpresasNuevaCreacion(2012, [
        suscripcion("2012-06-01", 1_000_000),
      ])._tag
    ).toBe("NoAplicable")
  })

  it("en 2013 solo cuentan las suscripciones desde el 29 de septiembre", () => {
    const resultado = calcularEmpresasNuevaCreacion(2013, [
      suscripcion("2013-09-28", 1_000_000),
      suscripcion("2013-09-29", 1_000_000),
    ])
    expect(cuotas(resultado)).toEqual({ estatal: 200_000, autonomica: 0 })
  })

  it.each([
    [2014, 1_000_000], // 20 % de 50.000
    [2017, 1_000_000],
    [2018, 1_800_000], // 30 % de 60.000
    [2022, 1_800_000],
    [2023, 5_000_000], // 50 % de 100.000
    [2026, 5_000_000],
  ])("%i: porcentaje y base máxima vigentes", (ejercicio, estatal) => {
    const resultado = calcularEmpresasNuevaCreacion(ejercicio, [
      suscripcion(`${ejercicio}-03-01`, 12_000_000),
    ])
    expect(cuotas(resultado)).toEqual({ estatal, autonomica: 0 })
  })

  it("excluye suscripciones de otro ejercicio", () => {
    expect(
      calcularEmpresasNuevaCreacion(2024, [
        suscripcion("2023-12-31", 1_000_000),
      ])._tag
    ).toBe("NoAplicable")
  })
})

const eficiencia = (
  cambios: Partial<EficienciaEnergetica> = {},
  edificio: Partial<EficienciaEnergetica["rehabilitacionEdificio"]> = {}
): EficienciaEnergetica => ({
  reduccionDemandaCentimos: 0,
  mejoraConsumoCentimos: 0,
  ...cambios,
  rehabilitacionEdificio: {
    cantidadesEjercicioCentimos: 0,
    excesosPendientes: [],
    baseAcumuladaPreviaCentimos: 0,
    ...edificio,
  },
})

const exceso = (
  ejercicioOrigen: number,
  centimos: number
): ExcesoPendiente => ({
  ejercicioOrigen,
  centimos,
})

describe("eficiencia energética de viviendas (DA 50.ª)", () => {
  const completa = eficiencia(
    { reduccionDemandaCentimos: 600_000, mejoraConsumoCentimos: 800_000 },
    { cantidadesEjercicioCentimos: 600_000 }
  )

  it("no existe antes de 2021", () => {
    expect(calcularEficienciaEnergetica(2020, completa)._tag).toBe(
      "NoAplicable"
    )
  })

  it.each([2021, 2024, 2025, 2026])(
    "%i: 20 % de 5.000, 40 % de 7.500 y 60 % de 5.000, solo en la cuota estatal",
    (ejercicio) => {
      const resultado = calcularEficienciaEnergetica(ejercicio, completa)
      expect(cuotas(resultado)).toEqual({ estatal: 700_000, autonomica: 0 })
      expect(resultado._tag === "Calculada" && resultado.grupo).toBe(
        "disposiciones-adicionales"
      )
      expect(resultado._tag === "Calculada" && resultado.arrastre).toEqual({
        excesosPendientes: [exceso(ejercicio, 100_000)],
        excesosCaducados: [],
        excesosRechazados: [],
        baseAcumuladaCentimos: 500_000,
      })
    }
  )

  it("2025 y 2026 citan la prórroga del RDL 7/2026 con las derogaciones previas", () => {
    const resultado = calcularEficienciaEnergetica(2025, completa)
    const demanda = resultado.pasos.find((p) => p.id === "eficiencia.demanda")
    expect(demanda?.evidencias.map((e) => e.localizador.redaccion)).toContain(
      "BOE-A-2026-6544"
    )
    expect(demanda?.vigencia.historial).toHaveLength(4)
  })

  it("arrastra excesos de los cuatro ejercicios anteriores, del más antiguo al más reciente", () => {
    const resultado = calcularEficienciaEnergetica(
      2025,
      eficiencia(
        {},
        {
          cantidadesEjercicioCentimos: 100_000,
          excesosPendientes: [
            exceso(2024, 400_000),
            exceso(2020, 100_000),
            exceso(2021, 200_000),
          ],
          baseAcumuladaPreviaCentimos: 900_000,
        }
      )
    )
    expect(cuotas(resultado)).toEqual({ estatal: 300_000, autonomica: 0 })
    expect(resultado._tag === "Calculada" && resultado.arrastre).toEqual({
      excesosPendientes: [exceso(2024, 100_000), exceso(2025, 100_000)],
      excesosCaducados: [],
      excesosRechazados: [exceso(2020, 100_000)],
      baseAcumuladaCentimos: 1_400_000,
    })
    const edificio = resultado.pasos.find((p) => p.id === "eficiencia.edificio")
    expect(edificio?.estado).toBe("pendiente_verificacion")
  })

  it.each([
    [2020, 0], // anterior a la DA 50.ª: rechazado
    [2021, 300_000], // 60 % de 5.000
  ] as const)(
    "2024: un exceso de 5.000 € originado en %i deduce %i céntimos",
    (origen, estatal) => {
      const resultado = calcularEficienciaEnergetica(
        2024,
        eficiencia(
          {},
          {
            excesosPendientes: [exceso(origen, 500_000)],
            baseAcumuladaPreviaCentimos: 500_000,
          }
        )
      )
      expect(cuotas(resultado)).toEqual({ estatal, autonomica: 0 })
      const arrastre = resultado._tag === "Calculada" && resultado.arrastre
      expect(arrastre && arrastre.excesosRechazados).toEqual(
        origen === 2020 ? [exceso(2020, 500_000)] : []
      )
      expect(arrastre && arrastre.baseAcumuladaCentimos).toBe(
        origen === 2020 ? 500_000 : 1_000_000
      )
      expect(arrastre && arrastre.excesosPendientes).toEqual([])
      const edificio = resultado.pasos.find(
        (p) => p.id === "eficiencia.edificio"
      )
      expect(
        edificio?.evidencias.some((e) => e.id.endsWith("#apartado-3-origen"))
      ).toBe(origen === 2020)
    }
  )

  it("en 2026 caduca el exceso de 2021", () => {
    const resultado = calcularEficienciaEnergetica(
      2026,
      eficiencia(
        {},
        { excesosPendientes: [exceso(2021, 100_000), exceso(2022, 100_000)] }
      )
    )
    expect(cuotas(resultado)).toEqual({ estatal: 60_000, autonomica: 0 })
    expect(
      resultado._tag === "Calculada" && resultado.arrastre?.excesosCaducados
    ).toEqual([exceso(2021, 100_000)])
  })

  it("la base acumulada no pasa de 15.000 €", () => {
    const resultado = calcularEficienciaEnergetica(
      2023,
      eficiencia(
        {},
        {
          cantidadesEjercicioCentimos: 500_000,
          baseAcumuladaPreviaCentimos: 1_300_000,
        }
      )
    )
    expect(cuotas(resultado)).toEqual({ estatal: 120_000, autonomica: 0 })
    expect(
      resultado._tag === "Calculada" &&
        resultado.arrastre?.baseAcumuladaCentimos
    ).toBe(1_500_000)
  })

  it("sin excesos anteriores el paso del edificio queda verificado", () => {
    const resultado = calcularEficienciaEnergetica(2022, completa)
    expect(resultado.pasos.every((p) => p.estado === "verificado_boe")).toBe(
      true
    )
  })
})

const vehiculos = (
  cambios: Partial<VehiculosElectricos> = {}
): VehiculosElectricos => ({
  vehiculo: null,
  puntoRecargaCentimos: 0,
  ...cambios,
})

describe("vehículos eléctricos y puntos de recarga (DA 58.ª)", () => {
  const matriculado = (fechaAdquisicion: string, fechaMatriculacion: string) =>
    vehiculos({
      vehiculo: {
        _tag: "Matriculacion",
        fechaAdquisicion,
        fechaMatriculacion,
        valorAdquisicionCentimos: 3_000_000,
      },
    })

  it("no existe antes de 2023", () => {
    expect(
      calcularVehiculosElectricos(
        2022,
        vehiculos({ puntoRecargaCentimos: 100_000 })
      )._tag
    ).toBe("NoAplicable")
  })

  it("exige adquisición desde el 30 de junio de 2023", () => {
    expect(
      calcularVehiculosElectricos(2023, matriculado("2023-06-29", "2023-07-10"))
        ._tag
    ).toBe("NoAplicable")
    // 15 % de la base máxima de 20.000 €.
    expect(
      cuotas(
        calcularVehiculosElectricos(
          2023,
          matriculado("2023-06-30", "2023-07-10")
        )
      )
    ).toEqual({ estatal: 300_000, autonomica: 0 })
  })

  it("exige adquirir dentro del plazo aunque se matricule en el ejercicio", () => {
    // Matrícula de 2026 con adquisición en 2027, fuera del plazo prorrogado
    // hasta el 31-12-2026 por el RDL 7/2026.
    const fueraDePlazo = calcularVehiculosElectricos(
      2026,
      matriculado("2027-01-02", "2026-12-29")
    )
    expect(fueraDePlazo._tag).toBe("NoAplicable")
    expect(
      fueraDePlazo._tag === "NoAplicable" ? fueraDePlazo.motivo : ""
    ).toContain("31-12-2026")
    const vehiculo = fueraDePlazo.pasos.find(
      (p) => p.id === "vehiculos.vehiculo"
    )
    expect(vehiculo?.resultado).toBe("0.00")
    expect(
      vehiculo?.evidencias.some((e) =>
        e.literal.startsWith("a) Cuando el vehículo se adquiera desde")
      )
    ).toBe(true)
    expect(
      cuotas(
        calcularVehiculosElectricos(
          2026,
          matriculado("2026-12-28", "2026-12-29")
        )
      )
    ).toEqual({ estatal: 300_000, autonomica: 0 })
  })

  it("una adquisición posterior a la matriculación queda pendiente", () => {
    expect(
      calcularVehiculosElectricos(2026, matriculado("2026-05-10", "2026-05-01"))
        ._tag
    ).toBe("Pendiente")
  })

  it("se deduce en el ejercicio de la matriculación", () => {
    const resultado = calcularVehiculosElectricos(
      2024,
      matriculado("2024-12-20", "2025-01-08")
    )
    expect(resultado._tag).toBe("NoAplicable")
    expect(
      cuotas(
        calcularVehiculosElectricos(
          2025,
          matriculado("2024-12-20", "2025-01-08")
        )
      )
    ).toEqual({ estatal: 300_000, autonomica: 0 })
  })

  it("el pago a cuenta debe llegar al 25 % del valor", () => {
    const aCuenta = (cantidadACuentaCentimos: number) =>
      vehiculos({
        vehiculo: {
          _tag: "PagoACuenta",
          fechaPago: "2025-03-01",
          cantidadACuentaCentimos,
          valorAdquisicionCentimos: 4_000_000,
        },
      })
    expect(
      cuotas(calcularVehiculosElectricos(2025, aCuenta(1_000_000)))
    ).toEqual({ estatal: 300_000, autonomica: 0 })
    expect(calcularVehiculosElectricos(2025, aCuenta(999_999))._tag).toBe(
      "NoAplicable"
    )
  })

  it.each([
    [2023, 30_000], // 15 % de 2.000
    [2026, 60_000], // 15 % de la base máxima de 4.000
  ])("%i: punto de recarga", (ejercicio, estatal) => {
    const recarga = ejercicio === 2023 ? 200_000 : 500_000
    expect(
      cuotas(
        calcularVehiculosElectricos(
          ejercicio,
          vehiculos({ puntoRecargaCentimos: recarga })
        )
      )
    ).toEqual({ estatal, autonomica: 0 })
  })

  it("2026 cita la prórroga del RDL 7/2026 y suma vehículo y recarga", () => {
    const resultado = calcularVehiculosElectricos(
      2026,
      vehiculos({
        vehiculo: {
          _tag: "Matriculacion",
          fechaAdquisicion: "2026-02-01",
          fechaMatriculacion: "2026-02-15",
          valorAdquisicionCentimos: 1_000_000,
        },
        puntoRecargaCentimos: 100_000,
      })
    )
    // 10.000 × 15 % + 1.000 × 15 %.
    expect(cuotas(resultado)).toEqual({ estatal: 165_000, autonomica: 0 })
    const vehiculo = resultado.pasos.find((p) => p.id === "vehiculos.vehiculo")
    expect(vehiculo?.evidencias.map((e) => e.localizador.redaccion)).toContain(
      "BOE-A-2026-6544"
    )
  })
})
