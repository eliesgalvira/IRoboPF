import { describe, expect, it } from "@effect/vitest"

import {
  aplicarDeduccionesEstatales,
  type LiquidacionDeduccionesEstatales,
} from "../liquidar-deducciones-estatales"
import { donativo, donativos, entradaVacia } from "./entradas"

const aplicada = (l: LiquidacionDeduccionesEstatales) => {
  if (l._tag !== "Aplicada") throw new Error(`Esperaba Aplicada: ${l._tag}`)
  return l
}

describe("P15 · arts. 68.2, 68.5, 68.6, 70 y DA 62.ª", () => {
  it("art. 68.5 patrimonio histórico tiene tope del 10 % independiente de donativos (art. 69.1)", () => {
    // Base liquidable = 20.000 € → 10 % = 2.000 €.
    // Donativos 2.000 € (agotarían su propio 10 %) + Patrimonio Histórico 3.000 € (tope independiente 2.000 € × 15 % = 300 € → 150 estatal + 150 autonómica).
    const res = aplicada(
      aplicarDeduccionesEstatales(
        entradaVacia(2025, {
          donativos: donativos({ ley49: [donativo(200_000)] }),
          patrimonioHistorico: { inversionesYGastosCentimos: 300_000 },
        })
      )
    )
    const ph = res.deducciones.find((d) => d.clave === "patrimonio-historico")
    expect(ph?._tag).toBe("Calculada")
    if (ph?._tag === "Calculada") {
      expect(ph.estatal.centimos).toBe(15_000)
      expect(ph.autonomica.centimos).toBe(15_000)
    }
  })

  it("art. 68.6 cuenta ahorro-empresa aplica 15 % sobre máximo 9.000 € hasta 2014 y se suprime en 2015", () => {
    const en2014 = aplicada(
      aplicarDeduccionesEstatales(
        entradaVacia(2014, {
          cuentaAhorroEmpresa: { aportacionesCentimos: 1_200_000 },
        })
      )
    )
    const cae14 = en2014.deducciones.find(
      (d) => d.clave === "cuenta-ahorro-empresa"
    )
    expect(cae14?._tag).toBe("Calculada")
    if (cae14?._tag === "Calculada") {
      // 9.000 × 15 % = 1.350 € → 675 € estatal + 675 € autonómica.
      expect(cae14.estatal.centimos).toBe(67_500)
      expect(cae14.autonomica.centimos).toBe(67_500)
    }

    const en2015 = aplicada(
      aplicarDeduccionesEstatales(
        entradaVacia(2015, {
          cuentaAhorroEmpresa: { aportacionesCentimos: 900_000 },
        })
      )
    )
    const cae15 = en2015.deducciones.find(
      (d) => d.clave === "cuenta-ahorro-empresa"
    )
    expect(cae15?._tag).toBe("NoAplicable")
  })

  it("art. 68.2 inversión empresarial aplica límite del 25 % o 50 % sobre cuota íntegra minorada (art. 69.2)", () => {
    // Cuota íntegra total = 20.000 € (10.000 + 10.000); patrimonio histórico = 300 € → minorada = 19.700 €.
    // Límite 25 % = 4.925 € → 2.462,50 € estatal + 2.462,50 € autonómica.
    const lim25 = aplicada(
      aplicarDeduccionesEstatales(
        entradaVacia(2025, {
          patrimonioHistorico: { inversionesYGastosCentimos: 200_000 },
          inversionEmpresarial: {
            deduccionGeneradaCentimos: 800_000,
            limiteElevado50PorCiento: false,
          },
        })
      )
    )
    const ie25 = lim25.deducciones.find(
      (d) => d.clave === "inversion-empresarial"
    )
    expect(ie25?._tag).toBe("Calculada")
    if (ie25?._tag === "Calculada") {
      expect(ie25.estatal.centimos).toBe(246_250)
      expect(ie25.autonomica.centimos).toBe(246_250)
    }

    // Con límite elevado 50 % (9.850 €): caben íntegros los 8.000 € (4.000 + 4.000).
    const lim50 = aplicada(
      aplicarDeduccionesEstatales(
        entradaVacia(2025, {
          patrimonioHistorico: { inversionesYGastosCentimos: 200_000 },
          inversionEmpresarial: {
            deduccionGeneradaCentimos: 800_000,
            limiteElevado50PorCiento: true,
          },
        })
      )
    )
    const ie50 = lim50.deducciones.find(
      (d) => d.clave === "inversion-empresarial"
    )
    expect(ie50?._tag).toBe("Calculada")
    if (ie50?._tag === "Calculada") {
      expect(ie50.estatal.centimos).toBe(400_000)
      expect(ie50.autonomica.centimos).toBe(400_000)
    }

    // Regresión art. 69.2 LIRPF: descontar la deducción por empresas de nueva creación (art. 68.1)
    // antes del límite del 25 % (20.000 € cuota − 5.000 € art. 68.1 = 15.000 € × 25 % = 3.750 €, no 5.000 €).
    const conNuevaEmpresa = aplicada(
      aplicarDeduccionesEstatales(
        entradaVacia(2025, {
          empresasNuevaCreacion: [
            { fecha: "2025-05-01", importeCentimos: 1_000_000 }, // 50 % = 5.000 €
          ],
          inversionEmpresarial: {
            deduccionGeneradaCentimos: 600_000,
            limiteElevado50PorCiento: false,
          },
        })
      )
    )
    const ieCon681 = conNuevaEmpresa.deducciones.find(
      (d) => d.clave === "inversion-empresarial"
    )
    expect(ieCon681?._tag).toBe("Calculada")
    if (ieCon681?._tag === "Calculada") {
      expect(ieCon681.estatal.centimos + ieCon681.autonomica.centimos).toBe(
        375_000
      )
      expect(ieCon681.estatal.centimos).toBe(187_500)
      expect(ieCon681.autonomica.centimos).toBe(187_500)
    }
  })

  it("art. 70 comprobación patrimonial recorta vivienda habitual y empresas cuando el incremento patrimonial es insuficiente", () => {
    // Inversión en empresas nueva creación: 10.000 € → 50 % = 5.000 € estatales.
    // Patrimonio inicial 50.000 €, final 54.000 € (incremento 4.000 € < 10.000 €) → recorte al 40 % → 2.000 €.
    const res = aplicada(
      aplicarDeduccionesEstatales(
        entradaVacia(2025, {
          empresasNuevaCreacion: [
            { fecha: "2025-05-01", importeCentimos: 1_000_000 },
          ],
          comprobacionPatrimonial: {
            patrimonioInicialCentimos: 5_000_000,
            patrimonioFinalCentimos: 5_400_000,
          },
        })
      )
    )
    const emp = res.deducciones.find((d) => d.clave === "empresas-nueva-creacion")
    expect(emp?._tag).toBe("Calculada")
    if (emp?._tag === "Calculada") {
      expect(emp.estatal.centimos).toBe(200_000)
      expect(
        emp.pasos.some((p) => p.id.endsWith(".comprobacion-patrimonial-art70"))
      ).toBe(true)
    }
  })

  it("DA 62.ª autoconsumo 2026 aplica 10 % en individual (incluso con batería), 20 % en edificio residencial y falla cerrado si concurren", () => {
    // 5.000 € en instalación individual con almacenamiento (batería) → 10 % = 500 € (no 1.000 €).
    const individualConBateria = aplicada(
      aplicarDeduccionesEstatales(
        entradaVacia(2026, {
          autoconsumo2026: {
            cantidadesIndividual10Centimos: 500_000,
            cantidadesEdificioResidencial20Centimos: 0,
            conAlmacenamiento: true,
          },
        })
      )
    )
    const a10 = individualConBateria.deducciones.find(
      (d) => d.clave === "autoconsumo-2026"
    )
    expect(a10?._tag).toBe("Calculada")
    if (a10?._tag === "Calculada") {
      expect(a10.estatal.centimos).toBe(50_000)
    }

    // 5.000 € en edificio residencial (DA 62.ª.2) → 20 % = 1.000 €.
    const edificio20 = aplicada(
      aplicarDeduccionesEstatales(
        entradaVacia(2026, {
          autoconsumo2026: {
            cantidadesIndividual10Centimos: 0,
            cantidadesEdificioResidencial20Centimos: 500_000,
          },
        })
      )
    )
    const a20 = edificio20.deducciones.find(
      (d) => d.clave === "autoconsumo-2026"
    )
    expect(a20?._tag).toBe("Calculada")
    if (a20?._tag === "Calculada") {
      expect(a20.estatal.centimos).toBe(100_000)
    }

    const mixto = aplicarDeduccionesEstatales(
      entradaVacia(2026, {
        autoconsumo2026: {
          cantidadesIndividual10Centimos: 200_000,
          cantidadesEdificioResidencial20Centimos: 300_000,
        },
      })
    )
    expect(mixto._tag).toBe("Incompleta")
  })
})
