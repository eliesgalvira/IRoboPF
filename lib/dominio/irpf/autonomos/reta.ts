// Cotización al RETA de una persona física en estimación directa:
// - 2022: base elegida dentro de los límites de la orden anual.
// - 2023–2026: cotización por ingresos reales y regularización anual
//   (art. 308.1.c) LGSS, redacción del RDL 13/2022).
// Las cuotas pagadas son un hecho de entrada para el IRPF; aquí se calcula
// la cotización que corresponde y la diferencia de la regularización.
import Decimal from "decimal.js"
import { Option } from "effect"

import { redondearHalfUp } from "../../dinero/redondeo"
import { crearAcumulador, fmt, suma, type Acumulador } from "./acumulador"
import {
  COTIZACION_2022,
  COTIZACION_HISTORICA_2012_2021,
  COTIZACION_INGRESOS_REALES,
  RETA_DEDUCCION_GASTOS_GENERICOS,
  RETA_DEVOLUCION,
  RETA_DIAS_REGULARIZABLES,
  RETA_DISTRIBUCION_PROPORCIONAL,
  RETA_HISTORICO_2012_2021,
  RETA_MESES_COMPLETOS,
  RETA_PORCENTAJE_GASTOS_GENERICOS,
  RETA_REDONDEO_CUOTA,
  RETA_REGULARIZACION,
  RETA_RENDIMIENTO_COMPUTABLE,
  type EjercicioBaseElegida,
  type EjercicioIngresosReales,
  type ExtremoBase,
  type TiposReta,
  type TramoReta,
} from "./datos-reta"
import {
  comoFraccion,
  valorDecimal,
  type ParametroNormativo,
} from "./parametro"
import type { Resultado } from "./traza"

const parametrosTipos = (
  tipos: TiposReta
): ReadonlyArray<ParametroNormativo> => [
  tipos.contingenciasComunes,
  tipos.contingenciasProfesionales,
  tipos.ceseActividad,
  tipos.formacionProfesional,
  ...(tipos.mei === null ? [] : [tipos.mei]),
]

const tipoTotal = (t: Acumulador, tipos: TiposReta): Decimal => {
  const parametros = parametrosTipos(tipos)
  return t.paso(
    "tipo-total",
    "Tipo de cotización total (puntos)",
    parametros.map((parametro) => parametro.valor).join(" + "),
    suma(parametros.map(valorDecimal)),
    { parametros }
  )
}

// Cuota mensual: base × tipo total, redondeada al céntimo.
const cuotaMensual = (base: Decimal, tipo: Decimal): Decimal =>
  redondearHalfUp(base.mul(tipo).div(100), 2)

const MESES_MAXIMOS = 12

const mesesValidos = (
  t: Acumulador,
  bases: ReadonlyArray<Decimal>
): boolean => {
  if (bases.length >= 1 && bases.length <= MESES_MAXIMOS) return true
  t.falta({
    concepto: "Meses de alta",
    motivo: `Se esperan entre 1 y ${MESES_MAXIMOS} bases mensuales; hay ${bases.length}.`,
    fundamentos: [RETA_MESES_COMPLETOS.id],
  })
  return false
}

// ---------------------------------------------------------------------------
// 2022: base elegida.

export interface DatosBaseElegida2022 {
  readonly edadA1DeEnero: number
  // Una base por mes completo de alta, en orden.
  readonly basesMensuales: ReadonlyArray<Decimal>
}

export interface CotizacionBaseElegida {
  readonly baseMinima: Decimal
  readonly baseMaxima: Decimal
  readonly tipoTotal: Decimal
  readonly cuotasMensuales: ReadonlyArray<Decimal>
  readonly cuotaAnual: Decimal
}

export const calcularCotizacion2022 = (
  datos: DatosBaseElegida2022
): Resultado<CotizacionBaseElegida> => {
  const t = crearAcumulador(2022)
  const cotizacion = COTIZACION_2022
  if (datos.edadA1DeEnero === 47) {
    return t.cerrar(
      t.falta({
        concepto: "Límite de base a los 47 años",
        motivo:
          "Con 47 años a 1 de enero el tope depende de la base de diciembre anterior y de una opción antes del 30 de junio; no está modelado.",
        fundamentos: [],
      })
    )
  }
  if (!mesesValidos(t, datos.basesMensuales)) return t.cerrar(Option.none())
  const mayor48 = datos.edadA1DeEnero >= 48
  const minimaParametro = mayor48
    ? cotizacion.baseMinimaMayores48
    : cotizacion.baseMinimaGeneral
  const maximaParametro = mayor48
    ? cotizacion.baseMaximaMayores48
    : cotizacion.tipos.baseMaxima
  const baseMinima = t.paso(
    "base-minima",
    "Base mínima elegible",
    mayor48 ? "48 o más años a 1 de enero" : "general",
    valorDecimal(minimaParametro),
    { parametros: [minimaParametro] }
  )
  const baseMaxima = t.paso(
    "base-maxima",
    "Base máxima elegible",
    mayor48 ? "48 o más años a 1 de enero" : "general",
    valorDecimal(maximaParametro),
    { parametros: [maximaParametro] }
  )
  const fuera = datos.basesMensuales.filter(
    (base) => base.lt(baseMinima) || base.gt(baseMaxima)
  )
  if (fuera.length > 0) {
    return t.cerrar(
      t.falta({
        concepto: "Base elegida",
        motivo: `Bases fuera de [${fmt(baseMinima)}, ${fmt(baseMaxima)}]: ${fuera.map(fmt).join(", ")}.`,
        fundamentos: [
          ...minimaParametro.lecturas,
          ...maximaParametro.lecturas,
        ].map((lectura) => lectura.evidencia),
      })
    )
  }
  const tipo = tipoTotal(t, cotizacion.tipos)
  const cuotas = datos.basesMensuales.map((base) => cuotaMensual(base, tipo))
  const cuotaAnual = t.paso(
    "cuota-anual",
    "Cuota anual",
    `Σ redondeo(base × ${fmt(tipo)} %) en ${cuotas.length} meses`,
    suma(cuotas),
    {
      parametros: parametrosTipos(cotizacion.tipos),
      fundamentos: [RETA_REDONDEO_CUOTA.id],
    }
  )
  return t.cerrar(
    Option.some({
      baseMinima,
      baseMaxima,
      tipoTotal: tipo,
      cuotasMensuales: cuotas,
      cuotaAnual,
    })
  )
}

export interface DatosBaseElegida extends DatosBaseElegida2022 {
  readonly ejercicio: EjercicioBaseElegida
  /** En 2012-2018 indica si cubre incapacidad temporal (29,80 % frente a 26,50 %). Desde 2019 es obligatoria (RDL 28/2018). */
  readonly coberturaIt?: boolean
  /**
   * En 2012-2018 indica si cubre contingencias profesionales (AT/EP).
   * Cuando es false u omitido, aplica la cotización adicional obligatoria del
   * 0,10 % por riesgo durante el embarazo y lactancia (Orden ESS/184/2012 art. 15).
   */
  readonly coberturaAtEp?: boolean
  /** Puntos porcentuales adicionales por coberturas voluntarias (AT/EP o cese en 2012-2018). */
  readonly tipoAdicionalPuntos?: Decimal
  /** Mes de inicio de la secuencia de bases (1 a 12, por defecto 1). Útil en 2017/2018/2021 por cambios a mitad de año. */
  readonly mesInicio?: number
}

/**
 * Cotización al RETA por base elegida para el bloque histórico 2012-2022.
 * En 2022 delega en `calcularCotizacion2022` (verificado BOE); en 2012-2021
 * valida mes a mes frente a los límites vigentes (incluidos los cambios de
 * julio 2017 y agosto 2018) y aplica el tipo de cotización del ejercicio.
 */
export const calcularCotizacionBaseElegida = (
  datos: DatosBaseElegida
): Resultado<CotizacionBaseElegida> => {
  if (datos.ejercicio === 2022) {
    return calcularCotizacion2022(datos)
  }
  const t = crearAcumulador(datos.ejercicio)
  if (datos.edadA1DeEnero === 47) {
    return t.cerrar(
      t.falta({
        concepto: "Límite de base a los 47 años",
        motivo:
          "Con 47 años a 1 de enero el tope depende de la base de diciembre anterior y de una opción antes del 30 de junio; no está modelado.",
        fundamentos: [RETA_HISTORICO_2012_2021.id],
      })
    )
  }
  if (!mesesValidos(t, datos.basesMensuales)) return t.cerrar(Option.none())
  const mesInicio = datos.mesInicio ?? 1
  if (
    !Number.isInteger(mesInicio) ||
    mesInicio < 1 ||
    mesInicio + datos.basesMensuales.length - 1 > MESES_MAXIMOS
  ) {
    return t.cerrar(
      t.falta({
        concepto: "Meses de alta",
        motivo: `Rango de meses inválido: inicio ${mesInicio} con ${datos.basesMensuales.length} meses.`,
        fundamentos: [RETA_MESES_COMPLETOS.id],
      })
    )
  }
  const tabla = COTIZACION_HISTORICA_2012_2021[datos.ejercicio]
  const coberturaIt = datos.coberturaIt ?? true
  if (!coberturaIt && tabla.tipoSinIt === null) {
    return t.cerrar(
      t.falta({
        concepto: "Cobertura obligatoria de IT",
        motivo: `En ${datos.ejercicio} la cobertura de IT, CP, cese y FP es obligatoria (RDL 28/2018): no existe tipo sin IT.`,
        fundamentos: [RETA_HISTORICO_2012_2021.id],
      })
    )
  }
  const mayor48 = datos.edadA1DeEnero >= 48
  const fuera: Array<string> = []
  let ultimaMinima = new Decimal(0)
  let ultimaMaxima = new Decimal(0)
  for (let i = 0; i < datos.basesMensuales.length; i++) {
    const mes = mesInicio + i
    const base = datos.basesMensuales[i]!
    const tramo = tabla.tramosMeses.find(
      (tr) => mes >= tr.desdeMes && mes <= tr.hastaMes
    )!
    const minMes = new Decimal(
      mayor48 ? tramo.baseMinimaMayores48 : tramo.baseMinimaGeneral
    )
    const maxMes = new Decimal(
      mayor48 ? tramo.baseMaximaMayores48 : tramo.baseMaximaGeneral
    )
    ultimaMinima = minMes
    ultimaMaxima = maxMes
    if (base.lt(minMes) || base.gt(maxMes)) {
      fuera.push(`mes ${mes}: ${fmt(base)} fuera de [${fmt(minMes)}, ${fmt(maxMes)}]`)
    }
  }
  if (fuera.length > 0) {
    return t.cerrar(
      t.falta({
        concepto: "Base elegida",
        motivo: `Bases fuera de los límites del ejercicio ${datos.ejercicio}: ${fuera.join("; ")}.`,
        fundamentos: [RETA_HISTORICO_2012_2021.id],
      })
    )
  }

  const baseMinima = t.paso(
    "base-minima",
    "Base mínima elegible",
    `${tabla.norma} (${mayor48 ? "48 o más años" : "general"})`,
    ultimaMinima,
    { fundamentos: [RETA_HISTORICO_2012_2021.id] }
  )
  const baseMaxima = t.paso(
    "base-maxima",
    "Base máxima elegible",
    `${tabla.norma} (${mayor48 ? "48 o más años" : "general"})`,
    ultimaMaxima,
    { fundamentos: [RETA_HISTORICO_2012_2021.id] }
  )
  const adicional = datos.tipoAdicionalPuntos ?? new Decimal(0)
  if (adicional.lt(0)) {
    return t.cerrar(
      t.falta({
        concepto: "Tipo adicional",
        motivo: "El tipo adicional por coberturas voluntarias no puede ser negativo.",
        fundamentos: [RETA_HISTORICO_2012_2021.id],
      })
    )
  }
  const coberturaAtEp = datos.coberturaAtEp ?? false
  const adicionalSinAtEp =
    !coberturaAtEp && tabla.tipoAdicionalSinAtEp !== null
      ? new Decimal(tabla.tipoAdicionalSinAtEp)
      : new Decimal(0)
  const tiposMensuales = datos.basesMensuales.map((_, i) => {
    const mes = mesInicio + i
    const tramo = tabla.tramosMeses.find(
      (tr) => mes >= tr.desdeMes && mes <= tr.hastaMes
    )!
    const tipoBaseMes = new Decimal(
      coberturaIt ? (tramo.tipoConIt ?? tabla.tipoConIt) : tabla.tipoSinIt!
    )
    return tipoBaseMes.plus(adicionalSinAtEp).plus(adicional)
  })
  const tipoRepresentativo = tiposMensuales[tiposMensuales.length - 1]!
  const tiposDistintos = new Set(tiposMensuales.map((x) => x.toFixed(2)))
  const tipo = t.paso(
    "tipo-total",
    "Tipo de cotización total (puntos)",
    tiposDistintos.size > 1
      ? `${[...tiposDistintos].join(" / ")} % (${tabla.norma})`
      : `${fmt(tipoRepresentativo)} % (${tabla.norma})`,
    tipoRepresentativo,
    { fundamentos: [RETA_HISTORICO_2012_2021.id] }
  )
  const cuotas = datos.basesMensuales.map((base, i) =>
    cuotaMensual(base, tiposMensuales[i]!)
  )
  const cuotaAnual = t.paso(
    "cuota-anual",
    "Cuota anual",
    `Σ redondeo(base × tipo mes) en ${cuotas.length} meses`,
    suma(cuotas),
    { fundamentos: [RETA_HISTORICO_2012_2021.id, RETA_REDONDEO_CUOTA.id] }
  )
  return t.cerrar(
    Option.some({
      baseMinima,
      baseMaxima,
      tipoTotal: tipo,
      cuotasMensuales: cuotas,
      cuotaAnual,
    })
  )
}

// ---------------------------------------------------------------------------
// 2023–2026: ingresos reales (art. 46.2 RD 2064/1995).

export interface MesProvisional {
  // Mes natural, de 1 a 12.
  readonly mes: number
  readonly baseProvisional: Decimal
  // Días del mes que entran en la regularización (regla 1.ª): días de alta
  // menos los excluidos (art. 44.3 c), d) y e), art. 38 ter LETA y periodos
  // con prestaciones del apartado 1).
  readonly diasRegularizables: number
}

export interface DatosIngresosReales {
  readonly ejercicio: EjercicioIngresosReales
  // Rendimiento neto de la actividad en estimación directa (antes de las
  // reducciones del art. 32 LIRPF).
  readonly rendimientoNeto: Decimal
  // Cuotas de la Seguridad Social del titular deducidas en ese rendimiento.
  readonly cuotasSeguridadSocial: Decimal
  // Cada mes con alta en el ejercicio, con su base provisional.
  readonly meses: ReadonlyArray<MesProvisional>
}

export interface MesRegularizado {
  readonly mes: number
  readonly diasRegularizables: number
  readonly baseProvisional: Decimal
  readonly cuotaProvisional: Decimal
  readonly baseDefinitiva: Decimal
  readonly cuotaDefinitiva: Decimal
}

// Regla 5.ª: posición de la base provisional promedio frente al tramo.
export type ContrasteBasePromedio = "inferior" | "dentro" | "superior"

export interface RegularizacionReta {
  readonly rendimientoComputable: Decimal
  readonly deduccionGastosGenericos: Decimal
  readonly rendimientoComputableNeto: Decimal
  // Regla 1.ª.
  readonly diasRegularizables: number
  // Regla 2.ª: rendimiento × 30 / días regularizables.
  readonly promedioMensual: Decimal
  readonly tramo: TramoReta
  // Regla 3.ª: Σ bases provisionales × 30 / días regularizables.
  readonly promedioBases: Decimal
  readonly contraste: ContrasteBasePromedio
  readonly tipoTotal: Decimal
  readonly meses: ReadonlyArray<MesRegularizado>
  readonly cuotaProvisional: Decimal
  readonly cuotaDefinitiva: Decimal
  // Positiva: a ingresar (regla 5.ª b). Negativa: devolución de oficio (5.ª c).
  readonly diferencia: Decimal
}

const cumpleDesde = (valor: Decimal, extremo: ExtremoBase | null): boolean => {
  if (extremo === null) return true
  const limite = new Decimal(extremo.valor)
  return extremo.incluido ? valor.gte(limite) : valor.gt(limite)
}

const cumpleHasta = (valor: Decimal, extremo: ExtremoBase | null): boolean => {
  if (extremo === null) return true
  const limite = new Decimal(extremo.valor)
  return extremo.incluido ? valor.lte(limite) : valor.lt(limite)
}

export const buscarTramo = (
  tramos: ReadonlyArray<TramoReta>,
  promedio: Decimal
): Option.Option<TramoReta> => {
  const candidatos = tramos.filter(
    (tramo) =>
      cumpleDesde(promedio, tramo.desde) && cumpleHasta(promedio, tramo.hasta)
  )
  const [unico, ...resto] = candidatos
  return unico !== undefined && resto.length === 0
    ? Option.some(unico)
    : Option.none()
}

const DIAS_POR_MES = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const

const esBisiesto = (anio: number): boolean =>
  (anio % 4 === 0 && anio % 100 !== 0) || anio % 400 === 0

export const diasDelMes = (anio: number, mes: number): number =>
  mes === 2 && esBisiesto(anio) ? 29 : (DIAS_POR_MES[mes - 1] ?? 0)

// Regla 1.ª: meses distintos del ejercicio, cada uno con todos sus días
// regularizables. Un mes parcial exige prorratear base y límites (reglas
// 3.ª b) y 5.ª d)), que no está modelado.
const mesesRegularizables = (
  t: Acumulador,
  ejercicio: EjercicioIngresosReales,
  meses: ReadonlyArray<MesProvisional>
): Option.Option<ReadonlyArray<MesProvisional>> => {
  const concepto = "Días regularizables (regla 1.ª)"
  if (meses.length < 1 || meses.length > MESES_MAXIMOS) {
    return t.falta({
      concepto,
      motivo: `Se esperan entre 1 y ${MESES_MAXIMOS} meses de alta; hay ${meses.length}.`,
      fundamentos: [RETA_DIAS_REGULARIZABLES.id],
    })
  }
  const invalidos = meses.filter(
    (mes) =>
      !Number.isInteger(mes.mes) ||
      mes.mes < 1 ||
      mes.mes > MESES_MAXIMOS ||
      !Number.isInteger(mes.diasRegularizables) ||
      mes.diasRegularizables < 1 ||
      mes.diasRegularizables > diasDelMes(ejercicio, mes.mes)
  )
  const repetidos = meses.filter(
    (mes, indice) => meses.findIndex((otro) => otro.mes === mes.mes) !== indice
  )
  if (invalidos.length > 0 || repetidos.length > 0) {
    return t.falta({
      concepto,
      motivo: `Meses o días fuera del calendario de ${ejercicio}, o meses repetidos: ${[...invalidos, ...repetidos].map((mes) => `${mes.mes} (${mes.diasRegularizables} días)`).join(", ")}.`,
      fundamentos: [RETA_DIAS_REGULARIZABLES.id],
    })
  }
  const parciales = meses.filter(
    (mes) => mes.diasRegularizables < diasDelMes(ejercicio, mes.mes)
  )
  if (parciales.length > 0) {
    return t.falta({
      concepto,
      motivo: `Meses con alta parcial o días excluidos: ${parciales.map((mes) => `${mes.mes} (${mes.diasRegularizables} de ${diasDelMes(ejercicio, mes.mes)} días)`).join(", ")}. El prorrateo de la base y de los límites del tramo no está modelado.`,
      fundamentos: [RETA_MESES_COMPLETOS.id, RETA_DIAS_REGULARIZABLES.id],
    })
  }
  return Option.some([...meses].sort((a, b) => a.mes - b.mes))
}

const contrastar = (
  promedio: Decimal,
  minima: Decimal,
  maxima: Decimal
): ContrasteBasePromedio =>
  promedio.lt(minima) ? "inferior" : promedio.gt(maxima) ? "superior" : "dentro"

export const calcularRegularizacion = (
  datos: DatosIngresosReales
): Resultado<RegularizacionReta> => {
  const t = crearAcumulador(datos.ejercicio)
  const cotizacion = COTIZACION_INGRESOS_REALES[datos.ejercicio]
  const resultado = Option.flatMap(
    mesesRegularizables(t, datos.ejercicio, datos.meses),
    (meses) => {
      const dias = meses.reduce(
        (total, mes) => total + mes.diasRegularizables,
        0
      )
      const computable = t.paso(
        "rendimiento-computable",
        "Rendimiento computable (art. 308.1.c), regla 1.ª, LGSS)",
        `${fmt(datos.rendimientoNeto)} + ${fmt(datos.cuotasSeguridadSocial)}`,
        datos.rendimientoNeto.plus(datos.cuotasSeguridadSocial),
        { fundamentos: [RETA_RENDIMIENTO_COMPUTABLE.id] }
      )
      const porcentaje = RETA_PORCENTAJE_GASTOS_GENERICOS["persona-fisica"]
      const deduccion = t.paso(
        "gastos-genericos",
        "Deducción por gastos genéricos (art. 308.1.c), regla 2.ª, LGSS)",
        `${fmt(computable)} × ${porcentaje.valor} %`,
        computable.mul(comoFraccion(porcentaje)),
        {
          parametros: [porcentaje],
          fundamentos: [RETA_DEDUCCION_GASTOS_GENERICOS.id],
        }
      )
      const neto = t.paso(
        "rendimiento-computable-neto",
        "Rendimiento computable neto",
        `${fmt(computable)} − ${fmt(deduccion)}`,
        computable.minus(deduccion),
        { fundamentos: [RETA_DEDUCCION_GASTOS_GENERICOS.id] }
      )
      const promedio = t.paso(
        "promedio-mensual",
        "Rendimiento mensual (art. 46.2, regla 2.ª, RD 2064/1995)",
        `redondeo(${fmt(neto)} × 30 / ${dias} días regularizables)`,
        redondearHalfUp(neto.mul(30).div(dias), 2),
        {
          fundamentos: [
            RETA_DISTRIBUCION_PROPORCIONAL.id,
            RETA_DIAS_REGULARIZABLES.id,
          ],
        }
      )
      return Option.match(buscarTramo(cotizacion.tramos, promedio), {
        onNone: () =>
          t.falta<RegularizacionReta>({
            concepto: "Tramo de rendimientos",
            motivo: `Ningún tramo único de ${datos.ejercicio} contiene ${fmt(promedio)}.`,
            fundamentos: cotizacion.tramos.map((tramo) => tramo.evidencia),
          }),
        onSome: (tramo) => {
          const parametrosTramo = parametrosTipos(cotizacion.tipos)
          const minima = t.paso(
            "base-minima-tramo",
            `Base mínima del tramo ${tramo.tramo} (tabla ${tramo.tabla})`,
            `fila de la tabla de ${datos.ejercicio}`,
            new Decimal(tramo.baseMinima),
            { fundamentos: [tramo.evidencia] }
          )
          const maxima = t.paso(
            "base-maxima-tramo",
            `Base máxima del tramo ${tramo.tramo} (tabla ${tramo.tabla})`,
            `fila de la tabla de ${datos.ejercicio}`,
            new Decimal(tramo.baseMaxima),
            { fundamentos: [tramo.evidencia] }
          )
          const bases = meses.map((mes) => mes.baseProvisional)
          const promedioBases = t.paso(
            "promedio-bases",
            "Base provisional promedio (art. 46.2, regla 3.ª, RD 2064/1995)",
            `redondeo(${bases.map(fmt).join(" + ")} × 30 / ${dias} días regularizables)`,
            redondearHalfUp(suma(bases).mul(30).div(dias), 2),
            { fundamentos: [RETA_DIAS_REGULARIZABLES.id] }
          )
          // Regla 5.ª: dentro del tramo, las bases provisionales pasan a
          // definitivas; fuera, todas toman el límite rebasado y se
          // compensan las diferencias de ambos signos.
          const contraste = contrastar(promedioBases, minima, maxima)
          const definitivaDe = (base: Decimal): Decimal =>
            contraste === "dentro"
              ? base
              : contraste === "inferior"
                ? minima
                : maxima
          const tipo = tipoTotal(t, cotizacion.tipos)
          const detalle = meses.map(
            (mes): MesRegularizado => ({
              mes: mes.mes,
              diasRegularizables: mes.diasRegularizables,
              baseProvisional: mes.baseProvisional,
              cuotaProvisional: cuotaMensual(mes.baseProvisional, tipo),
              baseDefinitiva: definitivaDe(mes.baseProvisional),
              cuotaDefinitiva: cuotaMensual(
                definitivaDe(mes.baseProvisional),
                tipo
              ),
            })
          )
          const provisional = t.paso(
            "cuota-provisional",
            "Cotización provisional",
            `Σ redondeo(base provisional × ${fmt(tipo)} %) en ${meses.length} meses`,
            suma(detalle.map((mes) => mes.cuotaProvisional)),
            {
              parametros: parametrosTramo,
              fundamentos: [RETA_REDONDEO_CUOTA.id],
            }
          )
          const definitiva = t.paso(
            "cuota-definitiva",
            "Cotización definitiva",
            contraste === "dentro"
              ? `base promedio ${fmt(promedioBases)} dentro de [${fmt(minima)}, ${fmt(maxima)}]: las bases provisionales son definitivas`
              : `base promedio ${fmt(promedioBases)} ${contraste === "inferior" ? `< mínima ${fmt(minima)}` : `> máxima ${fmt(maxima)}`}: Σ redondeo(${fmt(contraste === "inferior" ? minima : maxima)} × ${fmt(tipo)} %) en ${meses.length} meses`,
            suma(detalle.map((mes) => mes.cuotaDefinitiva)),
            {
              parametros: parametrosTramo,
              fundamentos: [
                tramo.evidencia,
                RETA_DISTRIBUCION_PROPORCIONAL.id,
                RETA_REGULARIZACION.id,
                RETA_DEVOLUCION.id,
                RETA_DIAS_REGULARIZABLES.id,
                RETA_REDONDEO_CUOTA.id,
              ],
            }
          )
          const diferencia = t.paso(
            "diferencia-regularizacion",
            "Diferencia de la regularización (positiva: a ingresar; negativa: a devolver)",
            `${fmt(definitiva)} − ${fmt(provisional)}`,
            definitiva.minus(provisional),
            {
              fundamentos: [
                RETA_REGULARIZACION.id,
                RETA_DEVOLUCION.id,
                RETA_DIAS_REGULARIZABLES.id,
              ],
            }
          )
          return Option.some({
            rendimientoComputable: computable,
            deduccionGastosGenericos: deduccion,
            rendimientoComputableNeto: neto,
            diasRegularizables: dias,
            promedioMensual: promedio,
            tramo,
            promedioBases,
            contraste,
            tipoTotal: tipo,
            meses: detalle,
            cuotaProvisional: provisional,
            cuotaDefinitiva: definitiva,
            diferencia,
          })
        },
      })
    }
  )
  return t.cerrar(resultado)
}
