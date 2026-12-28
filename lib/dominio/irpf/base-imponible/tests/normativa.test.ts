import { describe, expect, it } from "@effect/vitest"

import { aniosFiscalesLegacy } from "../../../normativa/anio-fiscal"
import { vencimientoPlazoEnAnios } from "../fechas"
import {
  aportacionMaximaTrabajadorLey31_2022,
  limiteAportacionesConyuge,
  ordenReducciones,
  porcentajeImputacionConValorCatastral,
  provisionesYGastosDificilJustificacion,
  REFERENCIAS,
  reglaIntegracionTransmisiones,
  regimenCompensacionAhorro,
  regimenCompensacionGeneral,
  regimenLimitePrevisionSocial,
  regimenReduccionArrendamientoVivienda,
} from "../normativa"
import { construirPaso, urlApiBloqueBoe, urlBloqueBoe } from "../traza"

describe("normativa versionada de las bases (cotejo BOE)", () => {
  it("cada referencia identifica norma, bloque consolidado, redacción y fecha de efectos", () => {
    for (const referencia of Object.values(REFERENCIAS)) {
      expect(referencia.norma).toMatch(/^BOE-A-\d{4}-\d+$/)
      expect(referencia.redaccion).toMatch(/^BOE-A-\d{4}-\d+$/)
      expect(referencia.aplicableDesde).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(referencia.bloque.length).toBeGreaterThan(0)
    }
    expect(urlBloqueBoe(REFERENCIAS.compensacionGeneral2013)).toBe(
      "https://www.boe.es/buscar/act.php?id=BOE-A-2006-20764#a48"
    )
    expect(
      urlApiBloqueBoe(REFERENCIAS.porcentajeCompensacionAhorroTransitorio)
    ).toBe(
      "https://www.boe.es/datosabiertos/api/legislacion-consolidada/id/BOE-A-2006-20764/texto/bloque/daduodecima"
    )
  })

  it("límite de compensación de pérdidas en la base general: 25 % (2012), 10 % (2013-2014), 25 % (desde 2015)", () => {
    const porAnio = Object.fromEntries(
      aniosFiscalesLegacy.map((anio) => [
        anio,
        regimenCompensacionGeneral(anio).valor.porcentajeLimite.toString(),
      ])
    )
    expect(porAnio).toMatchObject({
      2012: "0.25",
      2013: "0.1",
      2014: "0.1",
      2015: "0.25",
      2018: "0.25",
      2026: "0.25",
    })
    expect(regimenCompensacionGeneral(2012).referencias[0]?.redaccion).toBe(
      "BOE-A-2006-20764"
    )
    expect(
      regimenCompensacionGeneral(2013).referencias.map((r) => r.redaccion)
    ).toEqual(["BOE-A-2012-15650", "BOE-A-2012-15650"])
    expect(
      regimenCompensacionGeneral(
        2014
      ).valor.porcentajePerdidasHasta2012?.toString()
    ).toBe("0.25")
    expect(
      regimenCompensacionGeneral(2016).valor.transmisiones2013y2014AlAhorro
    ).toBe(true)
    expect(
      regimenCompensacionGeneral(2019).valor.transmisiones2013y2014AlAhorro
    ).toBe(false)
  })

  it("compensación cruzada en el ahorro: 0 % hasta 2014, 10/15/20 % en 2015-2017 (DA 12.ª) y 25 % desde 2018", () => {
    const porAnio = aniosFiscalesLegacy.map((anio) =>
      regimenCompensacionAhorro(anio).valor.porcentajeCruzado.toString()
    )
    expect(porAnio).toEqual([
      "0",
      "0",
      "0",
      "0.1",
      "0.15",
      "0.2",
      "0.25",
      "0.25",
      "0.25",
      "0.25",
      "0.25",
      "0.25",
      "0.25",
      "0.25",
      "0.25",
    ])
    expect(
      regimenCompensacionAhorro(2016).referencias.map((r) => r.bloque)
    ).toContain("daduodecima")
  })

  it("integración de transmisiones: 2013-2014 solo las de más de un año van al ahorro", () => {
    expect(reglaIntegracionTransmisiones(2012).valor).toBe(
      "transmisiones-al-ahorro"
    )
    expect(reglaIntegracionTransmisiones(2013).valor).toBe(
      "solo-transmisiones-de-mas-de-un-anio-al-ahorro"
    )
    expect(reglaIntegracionTransmisiones(2014).valor).toBe(
      "solo-transmisiones-de-mas-de-un-anio-al-ahorro"
    )
    expect(reglaIntegracionTransmisiones(2015).valor).toBe(
      "transmisiones-al-ahorro"
    )
  })

  it("plazo civil de un año (art. 5.1 CC): del 29 de febrero vence el 28 de febrero", () => {
    expect(vencimientoPlazoEnAnios("2012-02-29", 1)).toBe("2013-02-28")
    expect(vencimientoPlazoEnAnios("2013-03-15", 1)).toBe("2014-03-15")
    expect(vencimientoPlazoEnAnios("2015-02-28", 1)).toBe("2016-02-28")
  })

  it("límites de previsión social por régimen: 2012-2014, 2015-2020, 2021, 2022 y desde 2023", () => {
    expect(regimenLimitePrevisionSocial(2014).valor).toMatchObject({
      _tag: "LimiteUnico",
      importeCentimos: 1_000_000,
      importeMayores50Centimos: 1_250_000,
    })
    const limite2013 = regimenLimitePrevisionSocial(2013).valor
    expect(
      limite2013._tag === "LimiteUnico" &&
        limite2013.porcentajeRendimientosMayores50.toString()
    ).toBe("0.5")
    expect(regimenLimitePrevisionSocial(2015).valor).toMatchObject({
      _tag: "LimiteUnico",
      importeCentimos: 800_000,
      importeMayores50Centimos: 800_000,
    })
    expect(regimenLimitePrevisionSocial(2021).valor).toMatchObject({
      _tag: "LimiteConIncrementos",
      importeBaseCentimos: 200_000,
      incrementoEmpresarialCentimos: 800_000,
      aportacionTrabajador: "no-cualifica",
    })
    const limite2022 = regimenLimitePrevisionSocial(2022)
    expect(limite2022.valor).toMatchObject({
      importeBaseCentimos: 150_000,
      incrementoEmpresarialCentimos: 850_000,
      aportacionTrabajador: "hasta-la-contribucion-empresarial",
    })
    expect(limite2022.verificacion.estado).toBe("pendiente_verificacion")
    expect(regimenLimitePrevisionSocial(2023).valor).toMatchObject({
      aportacionTrabajador: "cuadro-ley-31-2022",
      incrementoAutonomosCentimos: 425_000,
    })
    expect(regimenLimitePrevisionSocial(2023).verificacion.estado).toBe(
      "verificado_boe"
    )
  })

  it("cuadro de aportación máxima del trabajador (Ley 31/2022)", () => {
    expect(aportacionMaximaTrabajadorLey31_2022(40_000, false)).toBe(100_000)
    expect(aportacionMaximaTrabajadorLey31_2022(50_000, false)).toBe(125_000)
    expect(aportacionMaximaTrabajadorLey31_2022(100_000, false)).toBe(137_500)
    expect(aportacionMaximaTrabajadorLey31_2022(150_000, false)).toBe(150_000)
    expect(aportacionMaximaTrabajadorLey31_2022(200_000, false)).toBe(200_000)
    expect(aportacionMaximaTrabajadorLey31_2022(40_000, true)).toBe(40_000)
    expect(aportacionMaximaTrabajadorLey31_2022(50_001, false)).toBe(125_000)
  })

  it("aportaciones al cónyuge: 2.000 (hasta 2014), 2.500 (2015-2020) y 1.000 euros (desde 2021)", () => {
    expect(limiteAportacionesConyuge(2014).valor.limiteCentimos).toBe(200_000)
    expect(limiteAportacionesConyuge(2015).valor.limiteCentimos).toBe(250_000)
    expect(limiteAportacionesConyuge(2020).valor.limiteCentimos).toBe(250_000)
    expect(limiteAportacionesConyuge(2021).valor.limiteCentimos).toBe(100_000)
    expect(
      limiteAportacionesConyuge(2026).valor.umbralRendimientosConyugeCentimos
    ).toBe(800_000)
  })

  it("gastos de difícil justificación: 5 % sin tope (2012-2014), 5 % con 2.000 (2015-2022), 7 % (2023) y 5 % (desde 2024)", () => {
    const valor = (
      anio: Parameters<typeof provisionesYGastosDificilJustificacion>[0]
    ) => {
      const regla = provisionesYGastosDificilJustificacion(anio).valor
      return [regla.porcentaje.toString(), regla.topeAnualCentimos]
    }
    expect(valor(2014)).toEqual(["0.05", undefined])
    expect(valor(2015)).toEqual(["0.05", 200_000])
    expect(valor(2022)).toEqual(["0.05", 200_000])
    expect(valor(2023)).toEqual(["0.07", 200_000])
    expect(valor(2024)).toEqual(["0.05", 200_000])
    expect(
      provisionesYGastosDificilJustificacion(2023).referencias.map(
        (r) => r.bloque
      )
    ).toContain("da-12")
  })

  it("reducción por arrendamiento de vivienda según ejercicio y fecha del contrato", () => {
    const regimen = (anio: 2014 | 2015 | 2023 | 2024 | 2026, fecha: string) =>
      regimenReduccionArrendamientoVivienda(anio, fecha).valor._tag
    expect(regimen(2014, "2010-01-01")).toBe(
      "Reduccion60O100SobreRendimientoNeto"
    )
    expect(regimen(2015, "2010-01-01")).toBe(
      "Reduccion60SobreRendimientoPositivo"
    )
    expect(regimen(2023, "2023-06-01")).toBe(
      "Reduccion60SobreRendimientoPositivo"
    )
    expect(regimen(2024, "2023-05-25")).toBe(
      "Reduccion60SobreRendimientoPositivo"
    )
    expect(regimen(2024, "2023-05-26")).toBe("ReduccionEscalonadaLey12_2023")
    expect(regimen(2026, "2026-12-01")).toBe("ReduccionEscalonadaLey12_2023")
    expect(regimen(2026, "2026-12-02")).toBe("RegimenRealDecretoLey29_2026")
    expect(
      regimenReduccionArrendamientoVivienda(2024, "2020-01-01").referencias.map(
        (r) => r.bloque
      )
    ).toContain("dt-6")
  })

  it("imputación de rentas: 1,1 % por revisión desde 1994 (hasta 2014), en los diez períodos anteriores (desde 2015) o desde 2012 (DA 55.ª, 2023-2026)", () => {
    const porcentaje = (
      anio: 2014 | 2015 | 2022 | 2023 | 2024 | 2025,
      anioEntradaEnVigor: number
    ) =>
      porcentajeImputacionConValorCatastral(anio, {
        _tag: "RevisionColectiva",
        anioEntradaEnVigor,
      }).valor.toString()
    expect(porcentaje(2014, 1994)).toBe("0.011")
    expect(porcentaje(2014, 1993)).toBe("0.02")
    expect(porcentaje(2015, 2005)).toBe("0.011")
    expect(porcentaje(2015, 2004)).toBe("0.02")
    expect(porcentaje(2022, 2012)).toBe("0.011")
    expect(porcentaje(2023, 2012)).toBe("0.011")
    expect(porcentaje(2023, 2011)).toBe("0.02")
    expect(porcentaje(2024, 2013)).toBe("0.011")
    expect(
      porcentajeImputacionConValorCatastral(2015, {
        _tag: "SinRevisionColectiva",
      }).valor.toString()
    ).toBe("0.02")
    const derogada = porcentajeImputacionConValorCatastral(2025, {
      _tag: "RevisionColectiva",
      anioEntradaEnVigor: 2012,
    })
    expect(derogada.referencias.map((r) => r.redaccion)).toContain(
      "BOE-A-2025-26458"
    )
    expect(derogada.notas.length).toBe(1)
  })

  it("orden legal de las reducciones: art. 61 bis solo hasta 2014", () => {
    expect(ordenReducciones(2014).valor.orden).toEqual([
      "tributacion-conjunta",
      "prevision-social",
      "prevision-social-conyuge",
      "prevision-discapacidad",
      "patrimonio-protegido",
      "pensiones-compensatorias",
      "mutualidad-deportistas",
      "partidos-politicos",
    ])
    expect(ordenReducciones(2015).valor.orden).not.toContain(
      "partidos-politicos"
    )
    expect(ordenReducciones(2015).valor.conRemanenteEnAhorro).toEqual([
      "tributacion-conjunta",
      "pensiones-compensatorias",
    ])
  })

  it("un paso de 2026 queda pendiente por no devengado y nunca sin motivo", () => {
    const paso = construirPaso({
      anio: 2026,
      id: "prueba",
      titulo: "Prueba",
      formula: "x",
      importesCentimos: {},
      parametros: [regimenCompensacionGeneral(2026)],
    })
    expect(paso.verificacion.estado).toBe("pendiente_verificacion")
    expect(
      paso.verificacion.estado === "pendiente_verificacion" &&
        paso.verificacion.motivos[0]
    ).toContain("no devengado")
    const paso2025 = construirPaso({
      anio: 2025,
      id: "prueba",
      titulo: "Prueba",
      formula: "x",
      importesCentimos: {},
      parametros: [regimenCompensacionGeneral(2025)],
    })
    expect(paso2025.verificacion).toEqual({ estado: "verificado_boe" })
  })
})
