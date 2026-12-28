import { describe, expect, it } from "@effect/vitest"

import type { AnioFiscal } from "../../../normativa/anio-fiscal"
import {
  integrarYCompensarRentas,
  sinPartidasPendientesCompensacion,
  type EntradaIntegracionCompensacion,
} from "../integracion-compensacion"

const entrada = (
  anio: AnioFiscal,
  datos: Partial<Omit<EntradaIntegracionCompensacion, "anio">> = {}
): EntradaIntegracionCompensacion => ({
  anio,
  saldoRendimientosEImputacionesCentimos: 0,
  saldoGananciasGeneralCentimos: 0,
  saldoGananciasGeneralDeTransmisionesCentimos: 0,
  saldoRendimientosAhorroCentimos: 0,
  saldoGananciasAhorroCentimos: 0,
  pendientes: sinPartidasPendientesCompensacion,
  ...datos,
})

describe("integración y compensación de rentas (arts. 48 y 49)", () => {
  it("reproduce el caso práctico del Manual AEAT 2025 (capítulo 12)", () => {
    const resultado = integrarYCompensarRentas(
      entrada(2025, {
        saldoRendimientosEImputacionesCentimos: 5_000_000 - 500_000 + 30_000,
        saldoGananciasGeneralCentimos: 450_000 - 960_000,
        saldoRendimientosAhorroCentimos: -80_000,
        saldoGananciasAhorroCentimos: 560_000 - 160_000,
        pendientes: {
          perdidasGeneral: [{ anioOrigen: 2021, importeCentimos: 60_000 }],
          rendimientosAhorroNegativos: [
            { anioOrigen: 2021, importeCentimos: 50_000 },
          ],
          perdidasAhorro: [
            { anioOrigen: 2021, importeCentimos: 70_000 },
            { anioOrigen: 2022, importeCentimos: 210_000 },
          ],
        },
      })
    )
    expect(resultado.baseImponibleGeneralCentimos).toBe(3_960_000)
    expect(resultado.baseImponibleAhorroCentimos).toBe(20_000)
    expect(resultado.pendientesSiguienteEjercicio).toEqual(
      sinPartidasPendientesCompensacion
    )
    expect(resultado.caducadas.rendimientosAhorroNegativos).toEqual([
      { anioOrigen: 2021, importeCentimos: 30_000 },
    ])
    const pendientesAhorro = resultado.pasos.find(
      (paso) => paso.id === "integracion.ahorro.pendientes"
    )
    expect(pendientesAhorro?.importesCentimos).toMatchObject({
      perdidasPendientesConGanancias: 280_000,
      rendimientosPendientesConGanancias: 20_000,
    })
    expect(
      resultado.pasos.every(
        (paso) => paso.verificacion.estado === "verificado_boe"
      )
    ).toBe(true)
  })

  it("limita la compensación de pérdidas generales al 25 % en 2012, al 10 % en 2013-2014 y al 25 % desde 2015", () => {
    const caso = (anio: AnioFiscal) =>
      integrarYCompensarRentas(
        entrada(anio, {
          saldoRendimientosEImputacionesCentimos: 1_000_000,
          saldoGananciasGeneralCentimos: -500_000,
        })
      )
    expect(caso(2012).baseImponibleGeneralCentimos).toBe(750_000)
    expect(caso(2013).baseImponibleGeneralCentimos).toBe(900_000)
    expect(caso(2014).baseImponibleGeneralCentimos).toBe(900_000)
    expect(caso(2015).baseImponibleGeneralCentimos).toBe(750_000)
    expect(caso(2013).pendientesSiguienteEjercicio.perdidasGeneral).toEqual([
      { anioOrigen: 2013, importeCentimos: 400_000 },
    ])
  })

  it("compensación cruzada en el ahorro: 0 % (2014), 10 % (2015), 15 % (2016), 20 % (2017), 25 % (2018)", () => {
    const caso = (anio: AnioFiscal) =>
      integrarYCompensarRentas(
        entrada(anio, {
          saldoRendimientosAhorroCentimos: -300_000,
          saldoGananciasAhorroCentimos: 1_000_000,
        })
      )
    expect(
      ([2014, 2015, 2016, 2017, 2018] as const).map(
        (anio) => caso(anio).baseImponibleAhorroCentimos
      )
    ).toEqual([1_000_000, 900_000, 850_000, 800_000, 750_000])
    expect(
      caso(2014).pendientesSiguienteEjercicio.rendimientosAhorroNegativos
    ).toEqual([{ anioOrigen: 2014, importeCentimos: 300_000 }])
    expect(
      caso(2018).pendientesSiguienteEjercicio.rendimientosAhorroNegativos
    ).toEqual([{ anioOrigen: 2018, importeCentimos: 50_000 }])
  })

  it("una base imponible general negativa no absorbe pérdidas: se integra con su signo", () => {
    const resultado = integrarYCompensarRentas(
      entrada(2020, {
        saldoRendimientosEImputacionesCentimos: -200_000,
        saldoGananciasGeneralCentimos: 50_000,
      })
    )
    expect(resultado.baseImponibleGeneralCentimos).toBe(-150_000)
  })

  it("DT 7.ª.6 en 2013: las pérdidas de 2009-2012 conservan el 25 % sin superar con las nuevas ese 25 %", () => {
    const resultado = integrarYCompensarRentas(
      entrada(2013, {
        saldoRendimientosEImputacionesCentimos: 1_000_000,
        saldoGananciasGeneralCentimos: -200_000,
        pendientes: {
          ...sinPartidasPendientesCompensacion,
          perdidasGeneral: [{ anioOrigen: 2012, importeCentimos: 300_000 }],
        },
      })
    )
    // Del ejercicio: 10 % → 1.000; de 2012: hasta 25 % − 1.000 = 1.500.
    expect(resultado.baseImponibleGeneralCentimos).toBe(750_000)
    expect(resultado.pendientesSiguienteEjercicio.perdidasGeneral).toEqual([
      { anioOrigen: 2012, importeCentimos: 150_000 },
      { anioOrigen: 2013, importeCentimos: 100_000 },
    ])
  })

  it("DT 7.ª.6 desde 2015: la parte de 2013-2014 procedente de transmisiones se compensa con ganancias del ahorro", () => {
    const resultado = integrarYCompensarRentas(
      entrada(2015, {
        saldoRendimientosEImputacionesCentimos: 1_000_000,
        saldoGananciasAhorroCentimos: 300_000,
        pendientes: {
          ...sinPartidasPendientesCompensacion,
          perdidasGeneral: [
            {
              anioOrigen: 2014,
              importeCentimos: 50_000,
              derivadaDeTransmisiones: false,
            },
            {
              anioOrigen: 2014,
              importeCentimos: 100_000,
              derivadaDeTransmisiones: true,
            },
          ],
        },
      })
    )
    expect(resultado.baseImponibleGeneralCentimos).toBe(950_000)
    expect(resultado.baseImponibleAhorroCentimos).toBe(200_000)
    const sinRegimenTransitorio = integrarYCompensarRentas(
      entrada(2014, {
        saldoRendimientosEImputacionesCentimos: 1_000_000,
        saldoGananciasAhorroCentimos: 300_000,
        pendientes: {
          ...sinPartidasPendientesCompensacion,
          perdidasGeneral: [
            {
              anioOrigen: 2013,
              importeCentimos: 100_000,
              derivadaDeTransmisiones: true,
            },
          ],
        },
      })
    )
    expect(sinRegimenTransitorio.baseImponibleGeneralCentimos).toBe(900_000)
    expect(sinRegimenTransitorio.baseImponibleAhorroCentimos).toBe(300_000)
  })

  it("DT 7.ª.7: los saldos del ahorro anteriores a 2015 no se compensan de forma cruzada", () => {
    const resultado = integrarYCompensarRentas(
      entrada(2016, {
        saldoGananciasAhorroCentimos: 1_000_000,
        pendientes: {
          ...sinPartidasPendientesCompensacion,
          rendimientosAhorroNegativos: [
            { anioOrigen: 2014, importeCentimos: 100_000 },
            { anioOrigen: 2015, importeCentimos: 200_000 },
          ],
        },
      })
    )
    // Solo el de 2015 cruza, con el 15 % de 10.000 = 1.500.
    expect(resultado.baseImponibleAhorroCentimos).toBe(850_000)
    expect(
      resultado.pendientesSiguienteEjercicio.rendimientosAhorroNegativos
    ).toEqual([
      { anioOrigen: 2014, importeCentimos: 100_000 },
      { anioOrigen: 2015, importeCentimos: 50_000 },
    ])
  })

  it("2013: separa la parte del saldo negativo general procedente de transmisiones para 2015 y la marca pendiente", () => {
    const resultado = integrarYCompensarRentas(
      entrada(2013, {
        saldoGananciasGeneralCentimos: -250_000,
        saldoGananciasGeneralDeTransmisionesCentimos: -200_000,
      })
    )
    expect(resultado.pendientesSiguienteEjercicio.perdidasGeneral).toEqual([
      {
        anioOrigen: 2013,
        importeCentimos: 50_000,
        derivadaDeTransmisiones: false,
      },
      {
        anioOrigen: 2013,
        importeCentimos: 200_000,
        derivadaDeTransmisiones: true,
      },
    ])
    expect(
      resultado.pasos.find(
        (paso) => paso.id === "integracion.general.ejercicio"
      )?.verificacion.estado
    ).toBe("pendiente_verificacion")
  })

  it("solo compensa partidas de los cuatro años anteriores y hace caducar las del cuarto no aplicadas", () => {
    const resultado = integrarYCompensarRentas(
      entrada(2020, {
        saldoGananciasAhorroCentimos: 100_000,
        pendientes: {
          ...sinPartidasPendientesCompensacion,
          perdidasAhorro: [
            { anioOrigen: 2015, importeCentimos: 500_000 },
            { anioOrigen: 2016, importeCentimos: 300_000 },
          ],
        },
      })
    )
    expect(resultado.baseImponibleAhorroCentimos).toBe(0)
    expect(resultado.fueraDePlazo.perdidasAhorro).toEqual([
      { anioOrigen: 2015, importeCentimos: 500_000 },
    ])
    expect(resultado.caducadas.perdidasAhorro).toEqual([
      { anioOrigen: 2016, importeCentimos: 200_000 },
    ])
  })
})
