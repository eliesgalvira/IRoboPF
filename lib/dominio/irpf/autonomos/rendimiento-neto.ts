// Rendimiento neto de actividades económicas en estimación directa, normal y
// simplificada (arts. 28 y 30 LIRPF, art. 30 RIRPF). Cálculo puro: cada
// importe deja un `Paso` con sus fundamentos.
import Decimal from "decimal.js"
import { Option } from "effect"

import { IMPORTE_CERO } from "../../dinero/importe-monetario"
import type { AnioFiscal } from "../../normativa/anio-fiscal"
import {
  crearAcumulador,
  fmt,
  minimo,
  suma,
  type Acumulador,
} from "./acumulador"
import {
  INCOMPATIBILIDAD_DIFICIL_JUSTIFICACION_2011,
  INCOMPATIBILIDAD_DIFICIL_JUSTIFICACION_2015,
} from "./datos-reducciones"
import {
  AMORTIZACION_PRORRATA_TEMPORAL,
  CUOTA_RETA_GASTO,
  DIFICIL_JUSTIFICACION_PAGOS_2026_T1_T3,
  DIFICIL_JUSTIFICACION_SIN_BASE_POSITIVA,
  IVA_SOPORTADO_MAYOR_GASTO,
  LIMITE_DIFICIL_JUSTIFICACION,
  LIRPF_A28_REMISION_IS,
  LIRPF_A30_2007_REGLA_5,
  LIRPF_A30_2016_REGLA_5,
  LIRPF_A30_2018_MANUTENCION,
  LIRPF_A30_2018_REGLA_5,
  LIS_A12_AMORTIZACION,
  LIVA_EXENCION_SANITARIA,
  LIVA_SIN_DERECHO_A_DEDUCIR,
  MANUTENCION_LIMITES,
  PORCENTAJE_DIFICIL_JUSTIFICACION,
  RDL_43_2026_DA67_3,
  RIRPF_A30_2007,
  RIRPF_A30_2015,
  RIRPF_A30_AMORTIZACION,
  RIRPF_A30_AMORTIZACION_2007,
  SEGURO_ENFERMEDAD_LIMITE_DISCAPACIDAD,
  SEGURO_ENFERMEDAD_LIMITE_GENERAL,
  SUMINISTROS_VIVIENDA_PORCENTAJE,
  TABLA_AMORTIZACION_NORMAL_IS,
  TABLA_AMORTIZACION_SIMPLIFICADA,
  type FilaAmortizacion,
  type GrupoAmortizacionElemento,
} from "./datos-rendimiento"
import type { EvidenciaId } from "./evidencia"
import {
  buscarParametro,
  comoFraccion,
  valorDecimal,
  type SerieParametro,
} from "./parametro"
import { fueraDeAlcance, type Resultado } from "./traza"

export type Modalidad = "normal" | "simplificada"

// `exenta-sin-deduccion`: operaciones exentas que no dan derecho a deducir
// (arts. 20 y 94 LIVA); la cuota soportada se suma al gasto.
// `con-deduccion-plena`: la cuota se recupera en el IVA y no es gasto.
export type RegimenIva = "exenta-sin-deduccion" | "con-deduccion-plena"

export interface Gasto {
  readonly concepto: string
  readonly base: Decimal
  readonly cuotaIva: Decimal
}

// Contribuyente, cónyuge o hijo menor de 25 años que conviva (art. 30.2.5.ª).
export interface PrimaSeguroEnfermedad {
  readonly asegurado: string
  readonly prima: Decimal
  readonly discapacidad: boolean
}

// Vivienda habitual afecta parcialmente a la actividad (art. 30.2.5.ª b).
export interface SuministrosVivienda {
  readonly gasto: Gasto
  readonly metrosAfectos: Decimal
  readonly metrosTotales: Decimal
}

export type Destino = "espana" | "extranjero"

export interface GastoManutencion {
  readonly dia: string
  readonly gasto: Gasto
  readonly destino: Destino
  readonly pernocta: boolean
  readonly establecimientoRestauracion: boolean
  readonly pagoElectronico: boolean
}

export interface ElementoAmortizable {
  readonly descripcion: string
  readonly grupo: GrupoAmortizacionElemento
  readonly adquisicion: Gasto
  // Coeficiente lineal elegido, en puntos porcentuales.
  readonly coeficiente: Decimal
  readonly diasAfecto: number
  readonly diasEjercicio: number
}

// `ceuta-melilla`: rendimientos con derecho a la deducción del art. 68.4
// LIRPF. Tienen porcentajes propios de difícil justificación (DA 64.ª y
// 67.ª LIRPF), de pago fraccionado (art. 110.2 RIRPF) y de retención
// (art. 95.1 RIRPF) que este módulo no modela: se devuelve `FueraDeAlcance`
// antes de aplicar las cifras del régimen general.
export type Territorio = "general" | "ceuta-melilla"

export const MOTIVO_CEUTA_MELILLA =
  "Rendimientos con derecho a la deducción del art. 68.4 LIRPF (Ceuta y Melilla): sus porcentajes propios de difícil justificación (DA 64.ª y 67.ª LIRPF), pago fraccionado (art. 110.2 RIRPF) y retención (art. 95.1 RIRPF) no están modelados."

export type Trimestre = 1 | 2 | 3 | 4

export type Periodo =
  | { readonly _tag: "Anual" }
  | { readonly _tag: "PagoFraccionado"; readonly trimestre: Trimestre }

export interface DatosRendimiento {
  readonly ejercicio: AnioFiscal
  readonly periodo: Periodo
  readonly territorio: Territorio
  readonly modalidad: Modalidad
  readonly regimenIva: RegimenIva
  // Ingresos íntegros del periodo, sin IVA repercutido.
  readonly ingresos: Decimal
  // Gastos deducibles sin límite propio (compras, alquiler del local,
  // servicios profesionales, colegio profesional...).
  readonly gastos: ReadonlyArray<Gasto>
  readonly cuotasSeguridadSocial: Decimal
  readonly primasSeguroEnfermedad: ReadonlyArray<PrimaSeguroEnfermedad>
  readonly suministrosVivienda: SuministrosVivienda | null
  readonly manutencion: ReadonlyArray<GastoManutencion>
  readonly amortizaciones: ReadonlyArray<ElementoAmortizable>
  // Opción por la reducción del art. 32.2.1.º LIRPF (incompatible con los
  // gastos de difícil justificación en la modalidad simplificada).
  readonly optaReduccionArt32_2: boolean
}

export interface RendimientoNeto {
  readonly ingresos: Decimal
  // Gastos deducibles sin provisiones ni difícil justificación.
  readonly gastosDeducibles: Decimal
  readonly rendimientoNetoPrevio: Decimal
  readonly dificilJustificacion: Decimal
  readonly rendimientoNeto: Decimal
}

const A28 = LIRPF_A28_REMISION_IS.id

const FUNDAMENTOS_IVA_EXENTO: ReadonlyArray<EvidenciaId> = [
  LIVA_EXENCION_SANITARIA.id,
  LIVA_SIN_DERECHO_A_DEDUCIR.id,
  IVA_SOPORTADO_MAYOR_GASTO.id,
]

interface Contexto {
  readonly t: Acumulador
  readonly datos: DatosRendimiento
  readonly computable: (gasto: Gasto) => Decimal
  readonly fundamentosIva: (
    gastos: ReadonlyArray<Gasto>
  ) => ReadonlyArray<EvidenciaId>
}

const crearContexto = (t: Acumulador, datos: DatosRendimiento): Contexto => {
  const exenta = datos.regimenIva === "exenta-sin-deduccion"
  return {
    t,
    datos,
    computable: (gasto) =>
      exenta ? gasto.base.plus(gasto.cuotaIva) : gasto.base,
    fundamentosIva: (gastos) =>
      exenta && gastos.some((gasto) => gasto.cuotaIva.gt(0))
        ? FUNDAMENTOS_IVA_EXENTO
        : [],
  }
}

// Agrupa por clave conservando el orden de primera aparición.
const agrupar = <A>(
  elementos: ReadonlyArray<A>,
  clave: (elemento: A) => string
): ReadonlyArray<readonly [string, readonly [A, ...ReadonlyArray<A>]]> => {
  const grupos = new Map<string, [A, ...Array<A>]>()
  for (const elemento of elementos) {
    const k = clave(elemento)
    const grupo = grupos.get(k)
    if (grupo === undefined) grupos.set(k, [elemento])
    else grupo.push(elemento)
  }
  return [...grupos.entries()]
}

// El límite de la regla 5.ª a) es por persona asegurada y ejercicio: las
// primas de varias pólizas de un mismo asegurado se suman antes del tope.
const primasSeguro = ({ t, datos }: Contexto): Option.Option<Decimal> => {
  if (datos.primasSeguroEnfermedad.length === 0)
    return Option.some(IMPORTE_CERO)
  const concepto = "Primas de seguro de enfermedad"
  const regla5 =
    t.ejercicio < 2016 ? LIRPF_A30_2007_REGLA_5.id : LIRPF_A30_2016_REGLA_5.id
  const asegurados = agrupar(
    datos.primasSeguroEnfermedad,
    (prima) => prima.asegurado
  ).map(([asegurado, primas]) => ({
    asegurado,
    primas,
    discapacidad: primas[0].discapacidad,
    coherente: primas.every(
      (prima) => prima.discapacidad === primas[0].discapacidad
    ),
  }))
  const incoherentes = asegurados.filter((grupo) => !grupo.coherente)
  if (incoherentes.length > 0) {
    return t.falta({
      concepto,
      motivo: `Discapacidad contradictoria entre pólizas de: ${incoherentes.map((grupo) => grupo.asegurado).join(", ")}. El límite es uno por persona asegurada.`,
      fundamentos: [regla5],
    })
  }
  const general = t.parametro(SEGURO_ENFERMEDAD_LIMITE_GENERAL)
  const conDiscapacidad = asegurados.some((grupo) => grupo.discapacidad)
  // Sin límite propio (antes de 2016) rige el general; en otro ejercicio,
  // su ausencia es una laguna.
  const discapacidad = conDiscapacidad
    ? t.parametroOpcional(SEGURO_ENFERMEDAD_LIMITE_DISCAPACIDAD)
    : Option.some(Option.none())
  return Option.map(
    Option.all([general, discapacidad]),
    ([limiteGeneral, limiteDiscapacidad]) => {
      const lineas = asegurados.map((grupo) => {
        const limite = grupo.discapacidad
          ? Option.getOrElse(limiteDiscapacidad, () => limiteGeneral)
          : limiteGeneral
        const primas = suma(grupo.primas.map((prima) => prima.prima))
        return {
          grupo,
          limite,
          primas,
          deducible: minimo(primas, valorDecimal(limite)),
        }
      })
      return t.paso(
        "seguro-enfermedad",
        concepto,
        lineas
          .map(
            ({ grupo, limite }) =>
              `min(${grupo.primas.map((prima) => fmt(prima.prima)).join(" + ")}, ${limite.valor}) [${grupo.asegurado}]`
          )
          .join(" + "),
        suma(lineas.map((linea) => linea.deducible)),
        { parametros: [...new Set(lineas.map((linea) => linea.limite))] }
      )
    }
  )
}

const suministrosVivienda = ({
  t,
  datos,
  computable,
  fundamentosIva,
}: Contexto): Option.Option<Decimal> => {
  const suministros = datos.suministrosVivienda
  if (suministros === null) return Option.some(IMPORTE_CERO)
  const concepto = "Suministros de la vivienda"
  if (
    suministros.metrosTotales.lte(0) ||
    suministros.metrosAfectos.lt(0) ||
    suministros.metrosAfectos.gt(suministros.metrosTotales)
  ) {
    return t.falta({
      concepto,
      motivo:
        "Los metros afectos deben estar entre 0 y la superficie total, y esta ser positiva.",
      fundamentos: [LIRPF_A30_2018_REGLA_5.id],
    })
  }
  return Option.match(
    buscarParametro(SUMINISTROS_VIVIENDA_PORCENTAJE, t.ejercicio),
    {
      onNone: () =>
        t.falta<Decimal>({
          concepto,
          motivo: `Sin regla específica en ${t.ejercicio}: el 30 % de la proporción de superficie rige desde el 1-1-2018 (Ley 6/2017).`,
          fundamentos: [LIRPF_A30_2018_REGLA_5.id],
        }),
      onSome: (porcentaje) => {
        const importe = computable(suministros.gasto)
        return Option.some(
          t.paso(
            "suministros-vivienda",
            "Suministros de la vivienda habitual afecta",
            `${fmt(importe)} × ${porcentaje.valor} % × ${fmt(suministros.metrosAfectos)}/${fmt(suministros.metrosTotales)} m²`,
            importe
              .mul(comoFraccion(porcentaje))
              .mul(suministros.metrosAfectos)
              .div(suministros.metrosTotales),
            {
              parametros: [porcentaje],
              fundamentos: fundamentosIva([suministros.gasto]),
            }
          )
        )
      },
    }
  )
}

const limiteManutencion = (gasto: GastoManutencion): SerieParametro => {
  if (gasto.destino === "espana") {
    return gasto.pernocta
      ? MANUTENCION_LIMITES.espanaConPernocta
      : MANUTENCION_LIMITES.espanaSinPernocta
  }
  return gasto.pernocta
    ? MANUTENCION_LIMITES.extranjeroConPernocta
    : MANUTENCION_LIMITES.extranjeroSinPernocta
}

const manutencion = ({
  t,
  datos,
  computable,
  fundamentosIva,
}: Contexto): Option.Option<Decimal> => {
  if (datos.manutencion.length === 0) return Option.some(IMPORTE_CERO)
  if (t.ejercicio < 2018) {
    return t.falta({
      concepto: "Gastos de manutención del titular",
      motivo: `Sin regla específica en ${t.ejercicio}: la deducción con límites del art. 9 RIRPF rige desde el 1-1-2018 (Ley 6/2017).`,
      fundamentos: [LIRPF_A30_2018_MANUTENCION.id],
    })
  }
  const concepto = "Gastos de manutención del titular"
  // Destino y pernocta describen el día, no la comida: una contradicción
  // invalida el día aunque alguno de sus gastos no sea admisible, así que
  // se comprueba sobre todos los gastos antes de filtrar.
  const incoherentes = agrupar(datos.manutencion, (gasto) => gasto.dia)
    .filter(
      ([, gastos]) =>
        !gastos.every(
          (gasto) =>
            gasto.destino === gastos[0].destino &&
            gasto.pernocta === gastos[0].pernocta
        )
    )
    .map(([dia]) => dia)
  if (incoherentes.length > 0) {
    return t.falta({
      concepto,
      motivo: `Destino o pernocta contradictorios en un mismo día: ${incoherentes.join(", ")}. El límite diario depende de ambos.`,
      fundamentos: [LIRPF_A30_2018_MANUTENCION.id],
    })
  }
  // Los límites del art. 9.A.3 RIRPF son diarios: los gastos admisibles de
  // un mismo día se suman antes de aplicar el tope una sola vez.
  const admisibles = datos.manutencion.filter(
    (gasto) => gasto.establecimientoRestauracion && gasto.pagoElectronico
  )
  const excluidos = datos.manutencion.filter(
    (gasto) => !(gasto.establecimientoRestauracion && gasto.pagoElectronico)
  )
  const dias = agrupar(admisibles, (gasto) => gasto.dia).map(
    ([dia, gastos]) => ({
      dia,
      gastos,
      serie: limiteManutencion(gastos[0]),
    })
  )
  const lineas = dias.map((dia) =>
    Option.map(t.parametro(dia.serie), (limite) => {
      const importes = dia.gastos.map((gasto) => computable(gasto.gasto))
      return {
        dia,
        limite,
        importes,
        deducible: minimo(suma(importes), valorDecimal(limite)),
      }
    })
  )
  return Option.map(Option.all(lineas), (porDia) =>
    t.paso(
      "manutencion",
      concepto,
      [
        ...porDia.map(
          ({ dia, limite, importes }) =>
            `min(${importes.map(fmt).join(" + ")}, ${limite.valor}) [${dia.dia}]`
        ),
        ...excluidos.map(
          (gasto) => `0 [${gasto.dia}: sin restauración o sin pago electrónico]`
        ),
      ].join(" + "),
      suma(porDia.map((linea) => linea.deducible)),
      {
        parametros: [...new Set(porDia.map((linea) => linea.limite))],
        fundamentos: [
          LIRPF_A30_2018_MANUTENCION.id,
          ...fundamentosIva(datos.manutencion.map((linea) => linea.gasto)),
        ],
      }
    )
  )
}

const filaTablaAmortizacion = (
  modalidad: Modalidad,
  grupo: GrupoAmortizacionElemento
): FilaAmortizacion | undefined =>
  modalidad === "normal"
    ? (TABLA_AMORTIZACION_NORMAL_IS as Record<string, FilaAmortizacion>)[grupo]
    : (TABLA_AMORTIZACION_SIMPLIFICADA as Record<string, FilaAmortizacion>)[
        grupo
      ]

const amortizacion = ({
  t,
  datos,
  computable,
  fundamentosIva,
}: Contexto): Option.Option<Decimal> => {
  if (datos.amortizaciones.length === 0) return Option.some(IMPORTE_CERO)
  const regla =
    datos.modalidad === "normal"
      ? LIS_A12_AMORTIZACION
      : t.ejercicio < 2015
        ? RIRPF_A30_AMORTIZACION_2007
        : RIRPF_A30_AMORTIZACION
  const cuotas = datos.amortizaciones.map((elemento, indice) => {
    const fila = filaTablaAmortizacion(datos.modalidad, elemento.grupo)
    if (fila === undefined) {
      return t.falta<Decimal>({
        concepto: `Amortización de «${elemento.descripcion}»`,
        motivo: `El grupo «${elemento.grupo}» no figura en la tabla de amortización de estimación directa ${datos.modalidad} (${datos.modalidad === "normal" ? "art. 12.1.a LIS" : "Orden de 27 de marzo de 1998"}).`,
        fundamentos: [regla.id],
      })
    }
    const maximoTabla = valorDecimal(fila.coeficienteMaximo)
    const periodoMaximo = valorDecimal(fila.periodoMaximo)
    // LIS art. 12.1.a / RIS art. 4.1: el coeficiente lineal por tablas debe
    // situarse en [100 / periodoMaximo, coefMaximo]; en exacto: coef × periodo ≥ 100.
    if (
      elemento.coeficiente.lte(0) ||
      elemento.coeficiente.gt(maximoTabla) ||
      elemento.coeficiente.mul(periodoMaximo).lt(100)
    ) {
      const minimoTabla = new Decimal(100)
        .div(periodoMaximo)
        .toDecimalPlaces(2)
      return t.falta<Decimal>({
        concepto: `Amortización de «${elemento.descripcion}»`,
        motivo: `El coeficiente ${fmt(elemento.coeficiente)} % queda fuera del intervalo lineal de tablas [${minimoTabla.toFixed()} % (100/${fila.periodoMaximo.valor} años), ${fila.coeficienteMaximo.valor} %] sin justificación de depreciación efectiva.`,
        fundamentos: [regla.id, fila.evidencia.id],
      })
    }
    if (
      elemento.diasEjercicio <= 0 ||
      elemento.diasAfecto < 0 ||
      elemento.diasAfecto > elemento.diasEjercicio
    ) {
      return t.falta<Decimal>({
        concepto: `Amortización de «${elemento.descripcion}»`,
        motivo:
          "Los días de afectación deben estar entre 0 y los días del ejercicio.",
        fundamentos: [regla.id],
      })
    }
    const base = computable(elemento.adquisicion)
    const prorrata = elemento.diasAfecto < elemento.diasEjercicio
    return Option.some(
      t.paso(
        `amortizacion.${indice + 1}`,
        `Amortización lineal de «${elemento.descripcion}»`,
        `${fmt(base)} × ${fmt(elemento.coeficiente)} %${prorrata ? ` × ${elemento.diasAfecto}/${elemento.diasEjercicio} días` : ""}`,
        base
          .mul(elemento.coeficiente)
          .div(100)
          .mul(elemento.diasAfecto)
          .div(elemento.diasEjercicio),
        {
          parametros: [fila.coeficienteMaximo, fila.periodoMaximo],
          fundamentos: [
            regla.id,
            ...(prorrata ? [AMORTIZACION_PRORRATA_TEMPORAL.id] : []),
            ...fundamentosIva([elemento.adquisicion]),
          ],
        }
      )
    )
  })
  return Option.map(Option.all(cuotas), suma)
}

const porcentajeYLimite = (
  datos: DatosRendimiento
): { readonly porcentaje: SerieParametro; readonly limite: SerieParametro } =>
  datos.ejercicio === 2026 &&
  datos.periodo._tag === "PagoFraccionado" &&
  datos.periodo.trimestre < 4
    ? DIFICIL_JUSTIFICACION_PAGOS_2026_T1_T3
    : {
        porcentaje: PORCENTAJE_DIFICIL_JUSTIFICACION,
        limite: LIMITE_DIFICIL_JUSTIFICACION,
      }

const dificilJustificacion = (
  { t, datos }: Contexto,
  previo: Decimal
): Option.Option<Decimal> => {
  const regla = t.ejercicio < 2015 ? RIRPF_A30_2007 : RIRPF_A30_2015
  if (datos.modalidad === "normal") {
    return Option.some(
      t.paso(
        "dificil-justificacion",
        "Provisiones y gastos de difícil justificación",
        "0: estimación directa normal (sin porcentaje a tanto alzado del art. 30 RIRPF)",
        IMPORTE_CERO,
        { fundamentos: [A28] }
      )
    )
  }
  if (datos.optaReduccionArt32_2) {
    const incompatibilidad =
      t.ejercicio < 2015
        ? INCOMPATIBILIDAD_DIFICIL_JUSTIFICACION_2011
        : INCOMPATIBILIDAD_DIFICIL_JUSTIFICACION_2015
    return Option.some(
      t.paso(
        "dificil-justificacion",
        "Provisiones y gastos de difícil justificación",
        "0: opción por la reducción del art. 32.2.1.º LIRPF",
        IMPORTE_CERO,
        {
          fundamentos: [
            incompatibilidad.id,
            ...(t.ejercicio < 2015 ? [] : [regla.id]),
          ],
        }
      )
    )
  }
  if (previo.lte(0)) {
    return Option.some(
      t.paso(
        "dificil-justificacion",
        "Provisiones y gastos de difícil justificación",
        `0: rendimiento neto previo ${fmt(previo)} no positivo`,
        IMPORTE_CERO,
        { fundamentos: [regla.id, DIFICIL_JUSTIFICACION_SIN_BASE_POSITIVA.id] }
      )
    )
  }
  const series = porcentajeYLimite(datos)
  // Sin límite solo donde la norma no lo fija (2012–2014); en otro ejercicio
  // su ausencia es una laguna y el cálculo queda incompleto.
  const parametros = Option.all([
    t.parametro(series.porcentaje),
    t.parametroOpcional(series.limite),
  ])
  return Option.map(parametros, ([porcentaje, limite]) => {
    const bruto = previo.mul(comoFraccion(porcentaje))
    const importe = Option.match(limite, {
      onNone: () => bruto,
      onSome: (tope) => minimo(bruto, valorDecimal(tope)),
    })
    const cuartoTrimestre2026 =
      t.ejercicio === 2026 &&
      datos.periodo._tag === "PagoFraccionado" &&
      datos.periodo.trimestre === 4
    return t.paso(
      "dificil-justificacion",
      "Provisiones y gastos de difícil justificación",
      Option.match(limite, {
        onNone: () => `${fmt(previo)} × ${porcentaje.valor} %`,
        onSome: (tope) =>
          `min(${fmt(previo)} × ${porcentaje.valor} %, ${tope.valor})`,
      }),
      importe,
      {
        parametros: [porcentaje, ...Option.toArray(limite)],
        fundamentos: [
          ...(cuartoTrimestre2026 ? [RDL_43_2026_DA67_3.id] : []),
          ...(Option.isNone(limite) ? [regla.id] : []),
        ],
      }
    )
  })
}

export const calcularRendimientoNeto = (
  datos: DatosRendimiento
): Resultado<RendimientoNeto> => {
  if (
    datos.territorio === "ceuta-melilla" &&
    datos.modalidad === "simplificada" &&
    datos.ejercicio === 2026
  )
    return fueraDeAlcance(MOTIVO_CEUTA_MELILLA)
  if (
    datos.modalidad === "normal" &&
    datos.ejercicio < 2015 &&
    datos.amortizaciones.length > 0
  ) {
    return fueraDeAlcance(
      "Amortización en estimación directa normal antes de 2015: las tablas del RIS anterior a la Ley 27/2014 (RD 1777/2004) no están incluidas en la custodia."
    )
  }
  const t = crearAcumulador(datos.ejercicio)
  const contexto = crearContexto(t, datos)

  const ingresos = t.paso(
    "ingresos",
    "Ingresos íntegros computables",
    "ingresos del periodo sin IVA repercutido",
    datos.ingresos,
    { fundamentos: [A28] }
  )
  const generales = t.paso(
    "gastos-generales",
    "Gastos deducibles sin límite propio",
    datos.regimenIva === "exenta-sin-deduccion"
      ? "Σ (base + cuota de IVA soportado no deducible)"
      : "Σ base (IVA soportado deducible en el impuesto)",
    suma(datos.gastos.map(contexto.computable)),
    { fundamentos: [A28, ...contexto.fundamentosIva(datos.gastos)] }
  )
  const cuotas = t.paso(
    "cuotas-seguridad-social",
    "Cuotas de la Seguridad Social del titular",
    "cuotas devengadas y pagadas en el periodo",
    datos.cuotasSeguridadSocial,
    {
      fundamentos: datos.cuotasSeguridadSocial.isZero()
        ? [A28]
        : [A28, CUOTA_RETA_GASTO.id],
    }
  )
  const especificos = Option.all([
    primasSeguro(contexto),
    suministrosVivienda(contexto),
    manutencion(contexto),
    amortizacion(contexto),
  ])
  const resultado = Option.flatMap(
    especificos,
    ([seguros, suministros, comidas, amortizaciones]) => {
      const gastosDeducibles = t.paso(
        "gastos-deducibles",
        "Gastos deducibles",
        "generales + cuotas + seguro + suministros + manutención + amortización",
        suma([
          generales,
          cuotas,
          seguros,
          suministros,
          comidas,
          amortizaciones,
        ]),
        { fundamentos: [A28] }
      )
      const previo = t.paso(
        "rendimiento-neto-previo",
        "Rendimiento neto previo",
        `${fmt(ingresos)} − ${fmt(gastosDeducibles)}`,
        ingresos.minus(gastosDeducibles),
        { fundamentos: [A28] }
      )
      return Option.map(dificilJustificacion(contexto, previo), (dificil) => ({
        ingresos,
        gastosDeducibles,
        rendimientoNetoPrevio: previo,
        dificilJustificacion: dificil,
        rendimientoNeto: t.paso(
          "rendimiento-neto",
          "Rendimiento neto",
          `${fmt(previo)} − ${fmt(dificil)}`,
          previo.minus(dificil),
          { fundamentos: [A28] }
        ),
      }))
    }
  )
  return t.cerrar(resultado)
}

// Gastos deducibles del conjunto de la actividad (art. 32.2.2.º c).
export const gastosTotales = (rendimiento: RendimientoNeto): Decimal =>
  rendimiento.gastosDeducibles.plus(rendimiento.dificilJustificacion)
