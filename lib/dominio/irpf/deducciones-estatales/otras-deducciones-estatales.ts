import Decimal from "decimal.js"

import type {
  Autoconsumo2026,
  ComprobacionPatrimonialArt70,
  CuentaAhorroEmpresa,
  InversionEmpresarial,
  PatrimonioHistorico,
} from "./entrada"
import { autoconsumo2026, otrasEstatales } from "./evidencias"
import {
  CERO,
  desdeCentimos,
  fmt,
  minimo,
  ninguno,
  porcentajeDe,
  repartirPorMitad,
  type ResultadoDeduccion,
} from "./resultado"
import { consignar, paso, type Vigencia } from "./traza"

const vigenciaGeneral = (ejercicio: number, redaccion: string): Vigencia => ({
  ejercicio,
  redaccion,
  efectosDesde: null,
  efectosHasta: null,
  historial: [],
})

/**
 * Art. 68.5 y art. 69.1 LIRPF: 15 % sobre inversiones y gastos en bienes del
 * Patrimonio Histórico Español y Patrimonio Mundial, con tope propio del 10 %
 * de la base liquidable (independiente del límite de donativos del art. 68.3).
 * Reparto 50 % estatal / 50 % autonómico (arts. 67.1 y 77.1).
 */
export const calcularPatrimonioHistorico = (
  ejercicio: number,
  baseLiquidable: Decimal,
  entrada: PatrimonioHistorico
): ResultadoDeduccion => {
  const inversiones = desdeCentimos(entrada.inversionesYGastosCentimos)
  const limiteBase = porcentajeDe(baseLiquidable, 10)
  const base = minimo(inversiones, limiteBase)
  const total = porcentajeDe(base, 15)
  const { estatal, autonomica, interpretaciones } = repartirPorMitad(total)
  const vigencia = vigenciaGeneral(
    ejercicio,
    "Art. 68.5 y art. 69.1 LIRPF (límite independiente del 10 % de la base liquidable)"
  )
  return {
    _tag: "Calculada",
    clave: "patrimonio-historico",
    grupo: "articulo-67-1",
    estatal,
    autonomica,
    arrastre: null,
    pasos: [
      paso({
        id: "patrimonio-historico.calculo",
        descripcion:
          "Deducción del 15 % por Patrimonio Histórico Español y Mundial (art. 68.5 y tope propio art. 69.1)",
        formula: `min(${fmt(inversiones)}, 10 % × ${fmt(baseLiquidable)} = ${fmt(limiteBase)}) × 15 % = ${fmt(total)} € (50/50)`,
        resultado: fmt(total),
        evidencias: [
          otrasEstatales.patrimonioHistorico,
          otrasEstatales.limitePatrimonioHistorico,
        ],
        interpretaciones,
        vigencia,
      }),
    ],
  }
}

/**
 * Art. 68.6 LIRPF (2012–2014): 15 % sobre aportaciones a cuenta ahorro-empresa
 * con base máxima de 9.000 € anuales (50 % estatal / 50 % autonómica).
 * Suprimida con efectos desde 1-1-2015 por la Ley 26/2014.
 */
export const calcularCuentaAhorroEmpresa = (
  ejercicio: number,
  entrada: CuentaAhorroEmpresa
): ResultadoDeduccion => {
  if (ejercicio >= 2015) {
    return {
      _tag: "NoAplicable",
      clave: "cuenta-ahorro-empresa",
      motivo:
        "La deducción por cuenta ahorro-empresa (art. 68.6 LIRPF) fue suprimida con efectos desde 1 de enero de 2015 por la Ley 26/2014.",
      pasos: [
        paso({
          id: "cuenta-ahorro-empresa.no-vigente",
          descripcion: "Cuenta ahorro-empresa suprimida desde 2015",
          formula: "0 € (art. 68.6 suprimido por Ley 26/2014)",
          resultado: "0.00",
          evidencias: [otrasEstatales.supresionCuentaAhorroEmpresa],
          interpretaciones: [],
          vigencia: vigenciaGeneral(ejercicio, "Ley 26/2014 (suprimida desde 2015)"),
        }),
      ],
    }
  }
  const aportaciones = desdeCentimos(entrada.aportacionesCentimos)
  const base = minimo(aportaciones, new Decimal(9000))
  const total = porcentajeDe(base, 15)
  const { estatal, autonomica, interpretaciones } = repartirPorMitad(total)
  return {
    _tag: "Calculada",
    clave: "cuenta-ahorro-empresa",
    grupo: "articulo-67-1",
    estatal,
    autonomica,
    arrastre: null,
    pasos: [
      paso({
        id: "cuenta-ahorro-empresa.calculo",
        descripcion:
          "Deducción del 15 % por cuenta ahorro-empresa (art. 68.6 LIRPF, máximo 9.000 €)",
        formula: `min(${fmt(aportaciones)}, 9000.00) × 15 % = ${fmt(total)} € (50/50)`,
        resultado: fmt(total),
        evidencias: [otrasEstatales.cuentaAhorroEmpresa],
        interpretaciones,
        vigencia: vigenciaGeneral(ejercicio, "Art. 68.6 LIRPF (vigente 2012–2014)"),
      }),
    ],
  }
}

/**
 * Art. 68.2 y art. 69.2 LIRPF + art. 39.1 LIS: incentivos a la inversión
 * empresarial en actividades económicas con límite del 25 % (o 50 % si I+D+i > 10 %)
 * sobre la cuota íntegra total minorada en vivienda habitual y patrimonio histórico.
 */
export const calcularInversionEmpresarial = (
  ejercicio: number,
  cuotaIntegraMinoradaCentimos: number,
  entrada: InversionEmpresarial
): ResultadoDeduccion => {
  const generada = desdeCentimos(
    entrada.deduccionGeneradaCentimos +
      (entrada.deduccionesPendientesCentimos ?? 0)
  )
  const baseCuota = Decimal.max(CERO, desdeCentimos(cuotaIntegraMinoradaCentimos))
  const porcentajeLimite = entrada.limiteElevado50PorCiento ? 50 : 25
  const limiteCuota = porcentajeDe(baseCuota, porcentajeLimite)
  const deducible = minimo(generada, limiteCuota)
  const noAplicablePorLimite = Decimal.max(CERO, generada.minus(deducible))
  const repartoGravamen = entrada.repartoGravamen ?? "mitad"
  const { estatal, autonomica, interpretaciones } =
    repartoGravamen === "estatal"
      ? {
          estatal: consignar(deducible),
          autonomica: ninguno,
          interpretaciones: [],
        }
      : repartirPorMitad(deducible)

  return {
    _tag: "Calculada",
    clave: "inversion-empresarial",
    grupo: "articulo-67-1",
    estatal,
    autonomica,
    arrastre: null,
    pasos: [
      paso({
        id: "inversion-empresarial.calculo",
        descripcion:
          "Deducciones por incentivos a la inversión empresarial (art. 68.2 y 69.2 LIRPF)",
        formula: `min(${fmt(generada)}, ${porcentajeLimite} % × ${fmt(baseCuota)} = ${fmt(limiteCuota)}) = ${fmt(deducible)} € (exceso pendiente: ${fmt(noAplicablePorLimite)} €)`,
        resultado: fmt(deducible),
        evidencias: [
          otrasEstatales.inversionEmpresarial,
          otrasEstatales.limiteInversionEmpresarial,
        ],
        interpretaciones,
        vigencia: vigenciaGeneral(
          ejercicio,
          "Arts. 68.2 y 69.2 LIRPF y art. 39.1 LIS"
        ),
      }),
    ],
  }
}

/**
 * DA 62.ª LIRPF (RDL 7/2026): deducción por autoconsumo eléctrico renovable en 2026.
 * - Apartado 1: 10 % para instalación individual en inmueble del contribuyente
 *   (con o sin almacenamiento / batería), base máxima 5.000 €.
 * - Apartado 2: 20 % para propietarios de viviendas en edificios de uso
 *   predominantemente residencial, base máxima 5.000 €.
 * Cuando concurren simultáneamente cantidades de los apartados 1 y 2, la norma
 * deja ambigua la imputación de la base máxima conjunta y se falla cerrado (`Pendiente`).
 */
export const calcularAutoconsumo2026 = (
  ejercicio: number,
  entrada: Autoconsumo2026
): ResultadoDeduccion => {
  if (ejercicio !== 2026) {
    return {
      _tag: "NoAplicable",
      clave: "autoconsumo-2026",
      motivo:
        "La deducción por autoconsumo eléctrico renovable (DA 62.ª LIRPF, RDL 7/2026) solo rige en el ejercicio 2026.",
      pasos: [],
    }
  }
  const c10 = entrada.cantidadesIndividual10Centimos
  const c20 = entrada.cantidadesEdificioResidencial20Centimos
  if (c10 > 0 && c20 > 0) {
    return {
      _tag: "Pendiente",
      clave: "autoconsumo-2026",
      causa:
        "DA 62.ª LIRPF (RDL 7/2026): concurren cantidades del apartado 1 (10 %, instalación individual) y del apartado 2 (20 %, edificio residencial) y la base máxima conjunta resulta ambigua en el texto vigente.",
      pasos: [
        paso({
          id: "autoconsumo-2026.pendiente",
          descripcion:
            "Autoconsumo 2026 con concurrencia de apartados 1 (10 %) y 2 (20 %) pendiente de aclaración",
          formula: "pendiente (base conjunta ambigua entre 10 % y 20 %)",
          resultado: "0.00",
          evidencias: [autoconsumo2026],
          interpretaciones: [],
          vigencia: vigenciaGeneral(ejercicio, "DA 62.ª LIRPF (RDL 7/2026, provisional)"),
        }),
      ],
    }
  }
  const es20 = c20 > 0
  const importe = desdeCentimos(es20 ? c20 : c10)
  const porcentaje = es20 ? 20 : 10
  const modalidadDesc = es20
    ? "edificio residencial (DA 62.ª.2)"
    : entrada.conAlmacenamiento === true
      ? "instalación individual con almacenamiento (DA 62.ª.1)"
      : "instalación individual (DA 62.ª.1)"
  const base = minimo(importe, new Decimal(5000))
  const total = porcentajeDe(base, porcentaje)
  return {
    _tag: "Calculada",
    clave: "autoconsumo-2026",
    grupo: "disposiciones-adicionales",
    estatal: consignar(total),
    autonomica: ninguno,
    arrastre: null,
    pasos: [
      paso({
        id: "autoconsumo-2026.calculo",
        descripcion: `Deducción del ${porcentaje} % por autoconsumo eléctrico renovable 2026 — ${modalidadDesc}`,
        formula: `min(${fmt(importe)}, 5000.00) × ${porcentaje} % = ${fmt(total)} € (100 % estatal, provisional)`,
        resultado: fmt(total),
        evidencias: [autoconsumo2026],
        interpretaciones: [
          {
            id: "autoconsumo-2026-provisional",
            regla:
              "Ejercicio 2026 provisional; la DA 62.ª aplica el 10 % en instalación individual (con o sin batería) y el 20 % en edificios residenciales sobre base máxima de 5.000 € en modalidad única.",
            motivo: "El ejercicio 2026 es provisional al corte documental.",
          },
        ],
        vigencia: vigenciaGeneral(ejercicio, "DA 62.ª LIRPF (RDL 7/2026, provisional)"),
      }),
    ],
  }
}

/**
 * Art. 70 LIRPF: comprobación de la situación patrimonial para vivienda habitual,
 * cuenta ahorro-empresa (2012–2014) y empresas de nueva creación. Si el incremento
 * patrimonial comprobado (excluida variación de valor de bienes preexistentes) es
 * inferior a la suma de inversiones con derecho a deducción, las cuotas deducibles
 * se ajustan proporcionalmente al incremento real en aritmética exacta (`BigInt`).
 */
export const aplicarComprobacionPatrimonialArt70 = ({
  ejercicio,
  comprobacion,
  basesInversionSujetasCentimos,
  deducciones,
}: {
  readonly ejercicio: number
  readonly comprobacion: ComprobacionPatrimonialArt70
  readonly basesInversionSujetasCentimos: number
  readonly deducciones: ReadonlyArray<ResultadoDeduccion>
}): ReadonlyArray<ResultadoDeduccion> => {
  if (basesInversionSujetasCentimos <= 0) return deducciones
  const incrementoBig =
    BigInt(comprobacion.patrimonioFinalCentimos) -
    BigInt(comprobacion.patrimonioInicialCentimos) -
    BigInt(comprobacion.variacionValorSinInversionCentimos ?? 0)
  const inversionBig = BigInt(basesInversionSujetasCentimos)
  if (incrementoBig >= inversionBig) {
    return deducciones
  }
  const incrementoPositivo = incrementoBig > 0n ? incrementoBig : 0n
  const clavesSujetas = new Set([
    "vivienda-habitual",
    "cuenta-ahorro-empresa",
    "empresas-nueva-creacion",
  ])
  const vigencia = vigenciaGeneral(
    ejercicio,
    "Art. 70 LIRPF (comprobación de la situación patrimonial)"
  )
  const escalar = (centimos: number): number =>
    incrementoPositivo === 0n
      ? 0
      : Number(
          (BigInt(centimos) * incrementoPositivo * 2n + inversionBig) /
            (2n * inversionBig)
        )

  return deducciones.map((d) => {
    if (d._tag !== "Calculada" || !clavesSujetas.has(d.clave)) return d
    const nuevoEstatal = escalar(d.estatal.centimos)
    const nuevoAutonomica = escalar(d.autonomica.centimos)
    return {
      ...d,
      estatal: consignar(desdeCentimos(nuevoEstatal)),
      autonomica: consignar(desdeCentimos(nuevoAutonomica)),
      pasos: [
        ...d.pasos,
        paso({
          id: `${d.clave}.comprobacion-patrimonial-art70`,
          descripcion:
            "Ajuste por comprobación de la situación patrimonial (art. 70 LIRPF)",
          formula: `incremento patrimonial ${fmt(desdeCentimos(Number(incrementoPositivo)))} € < inversiones ${fmt(desdeCentimos(basesInversionSujetasCentimos))} € → cuota ajustada estatal ${fmt(desdeCentimos(nuevoEstatal))} €, autonómica ${fmt(desdeCentimos(nuevoAutonomica))} €`,
          resultado: fmt(desdeCentimos(nuevoEstatal + nuevoAutonomica)),
          evidencias: [otrasEstatales.comprobacionPatrimonial],
          interpretaciones: [],
          vigencia,
        }),
      ],
    }
  })
}
