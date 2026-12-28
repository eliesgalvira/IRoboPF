// Reducciones del rendimiento neto de actividades económicas (art. 32 LIRPF),
// en el orden del artículo: 1 (irregulares), 2.1.º o 2.3.º (dependientes o
// rentas bajas, con saldo no negativo) y 3 (inicio de actividad).
import type Decimal from "decimal.js"
import { Option } from "effect"

import { IMPORTE_CERO } from "../../dinero/importe-monetario"
import type { AnioFiscal } from "../../normativa/anio-fiscal"
import {
  crearAcumulador,
  fmt,
  maximo,
  minimo,
  type Acumulador,
} from "./acumulador"
import {
  DEPENDIENTE_2012_2014,
  DEPENDIENTE_2015_2022,
  DEPENDIENTE_2023_2026,
  INCOMPATIBILIDAD_DIFICIL_JUSTIFICACION_2011,
  INCOMPATIBILIDAD_DIFICIL_JUSTIFICACION_2015,
  INICIO_2013,
  INICIO_DEFINICION_2013,
  INICIO_EFECTOS,
  INICIO_EXCEPCION_CESADAS_2013,
  IRREGULARES_HABITUALES_2011,
  IRREGULARES_HABITUALES_2015,
  MAGNITUD_UMBRALES_DEPENDIENTE,
  REDUCCION_INICIO,
  REDUCCION_IRREGULARES,
  RENTAS_BAJAS,
  RENTAS_BAJAS_AMBITO_2015,
  SALDO_NO_NEGATIVO_2011,
  SALDO_NO_NEGATIVO_2015,
  type TramosDependiente2012,
  type TramosDependiente2015,
} from "./datos-reducciones"
import type { EvidenciaId } from "./evidencia"
import {
  comoFraccion,
  valorDecimal,
  type ParametroNormativo,
} from "./parametro"
import { gastosTotales, type RendimientoNeto } from "./rendimiento-neto"
import type { Resultado } from "./traza"

export type Discapacidad = "ninguna" | "general" | "cualificada"

// Requisitos del art. 32.2.2.º que son hechos, no importes. Los de importe
// (gastos ≤ 30 %, ingresos con retención ≥ 70 %) se calculan.
export interface HechosDependiente {
  // b) Todas las entregas o servicios a una única persona no vinculada, o
  // condición de trabajador autónomo económicamente dependiente.
  readonly clienteUnicoOTrade: boolean
  // d) Obligaciones formales, de información, control y verificación.
  readonly obligacionesFormales: boolean
  // e) Sin rendimientos del trabajo (desde 2015 se admiten prestaciones por
  // desempleo o del art. 17.2.a) de hasta 4.000 euros).
  readonly sinRendimientosTrabajo: boolean
  // g) Sin actividad a través de entidades en atribución de rentas (desde 2015).
  readonly sinAtribucionRentas: boolean
}

// Actividad económica en el año anterior al inicio (art. 32.3, párrafo
// segundo). Las actividades cesadas sin haber obtenido nunca rendimientos
// netos positivos no cuentan: no impiden que la nueva sea un inicio.
export type ActividadAnioAnterior =
  | "ninguna"
  | "solo-cesadas-sin-rendimientos-positivos"
  | "otra"

export interface InicioActividad {
  readonly ejercicioInicio: AnioFiscal
  // Primer periodo con rendimiento neto positivo desde el inicio.
  readonly primerEjercicioPositivo: AnioFiscal
  readonly actividadAnioAnterior: ActividadAnioAnterior
  // Ingresos del periodo procedentes de quien pagó rendimientos del trabajo
  // al contribuyente en el año anterior al inicio.
  readonly ingresosDeAnteriorEmpleador: Decimal
}

export interface DatosReducciones {
  readonly ejercicio: AnioFiscal
  readonly rendimiento: RendimientoNeto
  // Parte del rendimiento neto con periodo de generación superior a dos años
  // u obtenida de forma notoriamente irregular, imputada en un único periodo.
  readonly rendimientoIrregular: Decimal
  // La actividad obtiene de forma regular o habitual este tipo de
  // rendimientos (art. 32.1, último párrafo): entonces no hay reducción.
  readonly irregularObtenidoDeFormaHabitual: boolean
  readonly ingresosSujetosARetencion: Decimal
  // Rentas no exentas distintas de las de actividades económicas.
  readonly otrasRentasNoExentas: Decimal
  readonly discapacidad: Discapacidad
  readonly hechosDependiente: HechosDependiente
  // Reducción por obtención de rendimientos del trabajo (art. 20 LIRPF) ya
  // aplicada: limita conjuntamente la del art. 32.2.3.º.
  readonly reduccionArt20: Decimal
  readonly inicioActividad: InicioActividad | null
}

export interface Reducciones {
  readonly irregulares: Decimal
  readonly dependiente: Decimal
  readonly rentasBajas: Decimal
  readonly inicioActividad: Decimal
  readonly rendimientoNetoReducido: Decimal
}

/**
 * Reducción del art. 32.1 de un rendimiento irregular, como paso `id` de la
 * traza `t`. La comparten la liquidación anual y el modelo 130, cuya casilla
 * 03 computa esos rendimientos «previa aplicación de la reducción».
 */
export const reducirIrregulares = (
  t: Acumulador,
  id: string,
  rendimientoIrregular: Decimal,
  obtenidoDeFormaHabitual: boolean
): Option.Option<Decimal> => {
  if (rendimientoIrregular.lte(0)) return Option.some(IMPORTE_CERO)
  const concepto = "Reducción por rendimientos irregulares (art. 32.1)"
  if (obtenidoDeFormaHabitual) {
    return Option.some(
      t.paso(
        id,
        concepto,
        `0: la actividad obtiene de forma regular o habitual este tipo de rendimientos (${fmt(rendimientoIrregular)})`,
        IMPORTE_CERO,
        {
          fundamentos: [
            t.ejercicio < 2015
              ? IRREGULARES_HABITUALES_2011.id
              : IRREGULARES_HABITUALES_2015.id,
          ],
        }
      )
    )
  }
  // Sin límite solo en 2012–2014 (Ley 2/2011); en otro ejercicio su
  // ausencia es una laguna.
  const parametros = Option.all([
    t.parametro(REDUCCION_IRREGULARES.porcentaje),
    t.parametroOpcional(REDUCCION_IRREGULARES.limite),
  ])
  return Option.map(parametros, ([porcentaje, limite]) =>
    t.paso(
      id,
      concepto,
      Option.match(limite, {
        onNone: () => `${fmt(rendimientoIrregular)} × ${porcentaje.valor} %`,
        onSome: (tope) =>
          `min(${fmt(rendimientoIrregular)}, ${tope.valor}) × ${porcentaje.valor} %`,
      }),
      Option.match(limite, {
        onNone: () => rendimientoIrregular,
        onSome: (tope) => minimo(rendimientoIrregular, valorDecimal(tope)),
      }).mul(comoFraccion(porcentaje)),
      { parametros: [porcentaje, ...Option.toArray(limite)] }
    )
  )
}

const reduccionIrregulares = (
  t: Acumulador,
  datos: DatosReducciones
): Option.Option<Decimal> =>
  reducirIrregulares(
    t,
    "reduccion-irregulares",
    datos.rendimientoIrregular,
    datos.irregularObtenidoDeFormaHabitual
  )

interface Requisitos {
  readonly cumple: boolean
  readonly detalle: string
  readonly parametros: ReadonlyArray<ParametroNormativo>
  readonly fundamentos: ReadonlyArray<EvidenciaId>
}

const requisitosDependiente = (
  datos: DatosReducciones,
  tramos: TramosDependiente2012 | TramosDependiente2015
): Requisitos => {
  const { rendimiento, hechosDependiente: hechos } = datos
  const gastos = gastosTotales(rendimiento)
  const topeGastos = rendimiento.ingresos.mul(
    comoFraccion(tramos.requisitoGastos)
  )
  const minimoRetenido = rendimiento.ingresos.mul(
    comoFraccion(tramos.requisitoRetencion)
  )
  const sinDificilJustificacion = rendimiento.dificilJustificacion.isZero()
  const desde2015 = tramos._tag === "Dependiente2015"
  const comprobaciones: ReadonlyArray<readonly [string, boolean]> = [
    ["a) sin difícil justificación", sinDificilJustificacion],
    ["b) cliente único o TRADE", hechos.clienteUnicoOTrade],
    [`c) gastos ${fmt(gastos)} ≤ ${fmt(topeGastos)}`, gastos.lte(topeGastos)],
    ["d) obligaciones formales", hechos.obligacionesFormales],
    ["e) sin rendimientos del trabajo", hechos.sinRendimientosTrabajo],
    [
      `f) ingresos con retención ${fmt(datos.ingresosSujetosARetencion)} ≥ ${fmt(minimoRetenido)}`,
      datos.ingresosSujetosARetencion.gte(minimoRetenido),
    ],
    ...(desde2015
      ? [["g) sin atribución de rentas", hechos.sinAtribucionRentas] as const]
      : []),
  ]
  return {
    cumple: comprobaciones.every(([, cumple]) => cumple),
    detalle: comprobaciones
      .map(([texto, cumple]) => `${texto}: ${cumple ? "sí" : "no"}`)
      .join("; "),
    parametros: [tramos.requisitoGastos, tramos.requisitoRetencion],
    fundamentos: [
      desde2015
        ? INCOMPATIBILIDAD_DIFICIL_JUSTIFICACION_2015.id
        : INCOMPATIBILIDAD_DIFICIL_JUSTIFICACION_2011.id,
    ],
  }
}

const discapacidadDe = (
  datos: DatosReducciones,
  tramos: TramosDependiente2012 | TramosDependiente2015
): ReadonlyArray<ParametroNormativo> => {
  switch (datos.discapacidad) {
    case "ninguna":
      return []
    case "general":
      return [tramos.discapacidad]
    case "cualificada":
      return [tramos.discapacidadCualificada]
  }
}

const importeDependiente2012 = (
  rendimiento: Decimal,
  otrasRentas: Decimal,
  tramos: TramosDependiente2012
): {
  readonly importe: Decimal
  readonly formula: string
  readonly parametros: ReadonlyArray<ParametroNormativo>
} => {
  const inferior = valorDecimal(tramos.umbralInferior)
  const superior = valorDecimal(tramos.umbralSuperior)
  if (
    otrasRentas.gt(valorDecimal(tramos.otrasRentas)) ||
    rendimiento.gt(superior)
  ) {
    return {
      importe: valorDecimal(tramos.reduccionMinima),
      formula: `${tramos.reduccionMinima.valor} (rendimiento > ${tramos.umbralSuperior.valor} u otras rentas > ${tramos.otrasRentas.valor})`,
      parametros: [
        tramos.reduccionMinima,
        tramos.umbralSuperior,
        tramos.otrasRentas,
      ],
    }
  }
  if (rendimiento.lte(inferior)) {
    return {
      importe: valorDecimal(tramos.reduccionMaxima),
      formula: `${tramos.reduccionMaxima.valor} (rendimiento ≤ ${tramos.umbralInferior.valor})`,
      parametros: [
        tramos.reduccionMaxima,
        tramos.umbralInferior,
        tramos.otrasRentas,
      ],
    }
  }
  return {
    importe: valorDecimal(tramos.reduccionMaxima).minus(
      valorDecimal(tramos.coeficiente).mul(rendimiento.minus(inferior))
    ),
    formula: `${tramos.reduccionMaxima.valor} − ${tramos.coeficiente.valor} × (${fmt(rendimiento)} − ${tramos.umbralInferior.valor})`,
    parametros: [
      tramos.reduccionMaxima,
      tramos.coeficiente,
      tramos.umbralInferior,
      tramos.umbralSuperior,
      tramos.otrasRentas,
    ],
  }
}

const importeDependiente2015 = (
  rendimiento: Decimal,
  otrasRentas: Decimal,
  tramos: TramosDependiente2015
): {
  readonly importe: Decimal
  readonly formula: string
  readonly parametros: ReadonlyArray<ParametroNormativo>
} => {
  const general = valorDecimal(tramos.reduccionGeneral)
  const inferior = valorDecimal(tramos.umbralInferior)
  const conAdicional =
    rendimiento.lt(valorDecimal(tramos.umbralSuperior)) &&
    otrasRentas.lte(valorDecimal(tramos.otrasRentas))
  if (!conAdicional) {
    return {
      importe: general,
      formula: `${tramos.reduccionGeneral.valor} (rendimiento ≥ ${tramos.umbralSuperior.valor} u otras rentas > ${tramos.otrasRentas.valor})`,
      parametros: [
        tramos.reduccionGeneral,
        tramos.umbralSuperior,
        tramos.otrasRentas,
      ],
    }
  }
  const adicional = rendimiento.lte(inferior)
    ? valorDecimal(tramos.reduccionMaxima)
    : valorDecimal(tramos.reduccionMaxima).minus(
        valorDecimal(tramos.coeficiente).mul(rendimiento.minus(inferior))
      )
  return {
    importe: general.plus(adicional),
    formula: rendimiento.lte(inferior)
      ? `${tramos.reduccionGeneral.valor} + ${tramos.reduccionMaxima.valor}`
      : `${tramos.reduccionGeneral.valor} + ${tramos.reduccionMaxima.valor} − ${tramos.coeficiente.valor} × (${fmt(rendimiento)} − ${tramos.umbralInferior.valor})`,
    parametros: [
      tramos.reduccionGeneral,
      tramos.reduccionMaxima,
      tramos.umbralInferior,
      tramos.umbralSuperior,
      tramos.otrasRentas,
      ...(rendimiento.lte(inferior) ? [] : [tramos.coeficiente]),
    ],
  }
}

const tramosDependiente = (
  ejercicio: AnioFiscal
): TramosDependiente2012 | TramosDependiente2015 => {
  if (ejercicio <= 2014) return DEPENDIENTE_2012_2014
  if (ejercicio <= 2022) return DEPENDIENTE_2015_2022
  return DEPENDIENTE_2023_2026
}

/**
 * Requisitos del art. 32.2.2.º con los datos de la reducción. Quien opta por
 * la reducción del art. 32.2.1.º renuncia a la difícil justificación (letra
 * a): si no cumple el resto, la opción no es posible.
 */
export const requisitosReduccionDependiente = (
  datos: DatosReducciones
): { readonly cumple: boolean; readonly detalle: string } => {
  const { cumple, detalle } = requisitosDependiente(
    datos,
    tramosDependiente(datos.ejercicio)
  )
  return { cumple, detalle }
}

const reduccionApartado2 = (
  t: Acumulador,
  datos: DatosReducciones,
  rendimiento: Decimal,
  minoradoPorApartado1: boolean
): { readonly dependiente: Decimal; readonly rentasBajas: Decimal } => {
  const tramos = tramosDependiente(t.ejercicio)
  const requisitos = requisitosDependiente(datos, tramos)
  const magnitud = minoradoPorApartado1
    ? [MAGNITUD_UMBRALES_DEPENDIENTE.id]
    : []
  const saldo =
    tramos._tag === "Dependiente2012"
      ? SALDO_NO_NEGATIVO_2011
      : SALDO_NO_NEGATIVO_2015
  const topeSaldo = maximo(IMPORTE_CERO, rendimiento)

  if (requisitos.cumple) {
    const calculo =
      tramos._tag === "Dependiente2012"
        ? importeDependiente2012(
            rendimiento,
            datos.otrasRentasNoExentas,
            tramos
          )
        : importeDependiente2015(
            rendimiento,
            datos.otrasRentasNoExentas,
            tramos
          )
    const extra = discapacidadDe(datos, tramos)
    const bruto = extra.reduce(
      (total, parametro) => total.plus(valorDecimal(parametro)),
      calculo.importe
    )
    const dependiente = t.paso(
      "reduccion-dependiente",
      "Reducción por actividad económicamente dependiente (art. 32.2.1.º), con saldo no negativo",
      `requisitos 2.º (${requisitos.detalle}); min(${calculo.formula}${extra.map((parametro) => ` + ${parametro.valor}`).join("")}, max(0, ${fmt(rendimiento)}))`,
      minimo(bruto, topeSaldo),
      {
        parametros: [...calculo.parametros, ...extra, ...requisitos.parametros],
        fundamentos: [...requisitos.fundamentos, saldo.id, ...magnitud],
      }
    )
    return { dependiente, rentasBajas: IMPORTE_CERO }
  }

  if (tramos._tag === "Dependiente2012") {
    t.paso(
      "reduccion-dependiente",
      "Reducción por actividad económicamente dependiente (art. 32.2.1.º)",
      `0: requisitos 2.º no cumplidos (${requisitos.detalle})`,
      IMPORTE_CERO,
      { parametros: requisitos.parametros, fundamentos: requisitos.fundamentos }
    )
    return { dependiente: IMPORTE_CERO, rentasBajas: IMPORTE_CERO }
  }

  const rentas = rendimiento.plus(datos.otrasRentasNoExentas)
  const superior = valorDecimal(RENTAS_BAJAS.umbralSuperior)
  const inferior = valorDecimal(RENTAS_BAJAS.umbralInferior)
  const maximaRentasBajas = valorDecimal(RENTAS_BAJAS.reduccionMaxima)
  const bruto = rentas.gte(superior)
    ? IMPORTE_CERO
    : rentas.lte(inferior)
      ? maximaRentasBajas
      : maximaRentasBajas.minus(
          valorDecimal(RENTAS_BAJAS.coeficiente).mul(rentas.minus(inferior))
        )
  const disponibleConArt20 = maximo(
    IMPORTE_CERO,
    valorDecimal(RENTAS_BAJAS.limiteConjuntoArt20).minus(datos.reduccionArt20)
  )
  const rentasBajas = t.paso(
    "reduccion-rentas-bajas",
    "Reducción por rentas inferiores a 12.000 euros (art. 32.2.3.º), con límite conjunto con el art. 20 y saldo no negativo",
    `requisitos 2.º no cumplidos (${requisitos.detalle}); rentas ${fmt(rentas)}; min(${fmt(bruto)}, ${RENTAS_BAJAS.limiteConjuntoArt20.valor} − ${fmt(datos.reduccionArt20)}, max(0, ${fmt(rendimiento)}))`,
    minimo(minimo(bruto, disponibleConArt20), topeSaldo),
    {
      parametros: [
        RENTAS_BAJAS.umbralInferior,
        RENTAS_BAJAS.umbralSuperior,
        RENTAS_BAJAS.reduccionMaxima,
        RENTAS_BAJAS.coeficiente,
        RENTAS_BAJAS.limiteConjuntoArt20,
        ...requisitos.parametros,
      ],
      fundamentos: [RENTAS_BAJAS_AMBITO_2015.id, saldo.id, ...magnitud],
    }
  )
  return { dependiente: IMPORTE_CERO, rentasBajas }
}

const reduccionInicio = (
  t: Acumulador,
  datos: DatosReducciones,
  rendimiento: Decimal
): Option.Option<Decimal> => {
  const inicio = datos.inicioActividad
  const concepto = "Reducción por inicio de actividad (art. 32.3)"
  if (inicio === null) return Option.some(IMPORTE_CERO)
  const enVentana =
    t.ejercicio === inicio.primerEjercicioPositivo ||
    t.ejercicio === inicio.primerEjercicioPositivo + 1
  if (!enVentana) return Option.some(IMPORTE_CERO)
  if (t.ejercicio < 2013) {
    return Option.some(
      t.paso(
        "reduccion-inicio",
        concepto,
        "0: el apartado 3 rige desde el 1-1-2013",
        IMPORTE_CERO,
        {
          fundamentos: [INICIO_EFECTOS.id],
        }
      )
    )
  }
  if (inicio.ejercicioInicio < 2013) {
    return t.falta({
      concepto,
      motivo:
        "Actividad iniciada antes de 2013: el régimen transitorio del apartado 3 no está localizado en la custodia.",
      fundamentos: [INICIO_EFECTOS.id, INICIO_2013.id],
    })
  }
  const exclusion = datos.rendimiento.ingresos.mul(
    comoFraccion(REDUCCION_INICIO.exclusion)
  )
  const excluida = inicio.ingresosDeAnteriorEmpleador.gt(exclusion)
  const esInicio = inicio.actividadAnioAnterior !== "otra"
  const aplica = esInicio && !excluida && rendimiento.gt(0)
  const base = minimo(rendimiento, valorDecimal(REDUCCION_INICIO.limite))
  const cesadas =
    inicio.actividadAnioAnterior === "solo-cesadas-sin-rendimientos-positivos"
  return Option.some(
    t.paso(
      "reduccion-inicio",
      concepto,
      aplica
        ? `min(${fmt(rendimiento)}, ${REDUCCION_INICIO.limite.valor}) × ${REDUCCION_INICIO.porcentaje.valor} %`
        : `0 (inicio de actividad, año anterior «${inicio.actividadAnioAnterior}»: ${esInicio ? "sí" : "no"}; ingresos del anterior empleador ${fmt(inicio.ingresosDeAnteriorEmpleador)} > ${fmt(exclusion)}: ${excluida ? "sí" : "no"}; rendimiento positivo: ${rendimiento.gt(0) ? "sí" : "no"})`,
      aplica
        ? base.mul(comoFraccion(REDUCCION_INICIO.porcentaje))
        : IMPORTE_CERO,
      {
        parametros: [
          REDUCCION_INICIO.porcentaje,
          REDUCCION_INICIO.limite,
          REDUCCION_INICIO.exclusion,
        ],
        fundamentos: [
          INICIO_DEFINICION_2013.id,
          INICIO_EFECTOS.id,
          ...(cesadas ? [INICIO_EXCEPCION_CESADAS_2013.id] : []),
        ],
      }
    )
  )
}

export const calcularReducciones = (
  datos: DatosReducciones
): Resultado<Reducciones> => {
  const t = crearAcumulador(datos.ejercicio)
  const resultado = Option.flatMap(
    reduccionIrregulares(t, datos),
    (irregulares) => {
      const trasApartado1 = datos.rendimiento.rendimientoNeto.minus(irregulares)
      const { dependiente, rentasBajas } = reduccionApartado2(
        t,
        datos,
        trasApartado1,
        irregulares.gt(0)
      )
      const trasApartado2 = trasApartado1.minus(dependiente).minus(rentasBajas)
      return Option.map(reduccionInicio(t, datos, trasApartado2), (inicio) => ({
        irregulares,
        dependiente,
        rentasBajas,
        inicioActividad: inicio,
        rendimientoNetoReducido: t.paso(
          "rendimiento-neto-reducido",
          "Rendimiento neto reducido",
          `${fmt(datos.rendimiento.rendimientoNeto)} − ${fmt(irregulares)} − ${fmt(dependiente)} − ${fmt(rentasBajas)} − ${fmt(inicio)}`,
          trasApartado2.minus(inicio),
          {
            fundamentos: [
              datos.ejercicio < 2013
                ? SALDO_NO_NEGATIVO_2011.id
                : INICIO_2013.id,
            ],
          }
        ),
      }))
    }
  )
  return t.cerrar(resultado)
}
