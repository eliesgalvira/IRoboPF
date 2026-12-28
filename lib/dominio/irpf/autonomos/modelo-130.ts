// Pagos fraccionados en estimación directa, modelo 130 (arts. 109 y 110
// RIRPF), ejercicios 2015–2026. Cada trimestre parte del rendimiento neto
// acumulado desde el 1 de enero; los pagos anteriores son los que habría
// correspondido ingresar sin la minoración del art. 110.3.c).
import Decimal from "decimal.js"
import { Option } from "effect"

import { IMPORTE_CERO } from "../../dinero/importe-monetario"
import { redondearHalfUp } from "../../dinero/redondeo"
import type { AnioFiscal } from "../../normativa/anio-fiscal"
import { crearAcumulador, fmt, maximo, minimo } from "./acumulador"
import {
  DISPENSA_INICIO_PERIODO,
  MINORACION_SIN_ACTIVIDAD_ANTERIOR,
  MODELO_130,
  REDONDEO_PAGO_FRACCIONADO,
  REDUCCION_IRREGULARES_PAGO_FRACCIONADO,
  RESULTADO_NEGATIVO_SIN_DEVOLUCION,
  RIRPF_A109_DISPENSA,
  RIRPF_A109_INICIO,
  RIRPF_A110_HISTORICO_2012_2014,
  RIRPF_A110_MINORACION,
  RIRPF_A110_MINORACION_ARRASTRE,
  RIRPF_A110_PAGOS_ANTERIORES,
  RIRPF_A110_PORCENTAJE,
  RIRPF_A110_RETENCIONES,
} from "./datos-pagos-a-cuenta"
import type { EvidenciaId } from "./evidencia"
import {
  comoFraccion,
  valorDecimal,
  type ParametroNormativo,
} from "./parametro"
import { reducirIrregulares } from "./reducciones"
import {
  calcularRendimientoNeto,
  type DatosRendimiento,
  type Trimestre,
} from "./rendimiento-neto"
import { fueraDeAlcance, type Resultado } from "./traza"

export type Naturaleza = "profesional" | "empresarial"

export interface TrimestreAcumulado {
  // Datos de la actividad acumulados desde el 1 de enero hasta el último día
  // del trimestre. Ejercicio y periodo los fija el modelo.
  readonly rendimiento: Omit<DatosRendimiento, "ejercicio" | "periodo">
  // Parte del rendimiento neto acumulado del art. 32.1 LIRPF (periodo de
  // generación superior a dos años o notoriamente irregular).
  readonly rendimientoIrregularAcumulado: Decimal
  // Retenciones soportadas en el mismo periodo acumulado.
  readonly retencionesAcumuladas: Decimal
  // Ingresos del periodo acumulado sometidos a retención (dispensa en inicio).
  readonly ingresosConRetencionAcumulados: Decimal
}

type Trimestres =
  | readonly [TrimestreAcumulado]
  | readonly [TrimestreAcumulado, TrimestreAcumulado]
  | readonly [TrimestreAcumulado, TrimestreAcumulado, TrimestreAcumulado]
  | readonly [
      TrimestreAcumulado,
      TrimestreAcumulado,
      TrimestreAcumulado,
      TrimestreAcumulado,
    ]

// Referencia para la dispensa de los profesionales (art. 109.2 RIRPF).
export type ReferenciaDispensa =
  | {
      readonly _tag: "EjercicioAnterior"
      readonly ingresos: Decimal
      readonly ingresosConRetencion: Decimal
    }
  | { readonly _tag: "InicioActividad" }

export type RendimientoEjercicioAnterior =
  | { readonly _tag: "Conocido"; readonly importe: Decimal }
  | { readonly _tag: "SinActividad" }

export interface DatosModelo130 {
  readonly ejercicio: AnioFiscal
  readonly naturaleza: Naturaleza
  readonly trimestres: Trimestres
  readonly referenciaDispensa: ReferenciaDispensa
  readonly rendimientoEjercicioAnterior: RendimientoEjercicioAnterior
  // La actividad obtiene de forma regular o habitual sus rendimientos
  // irregulares (art. 32.1, último párrafo): entonces no se reducen.
  readonly irregularObtenidoDeFormaHabitual: boolean
}

export interface TrimestreModelo130 {
  readonly trimestre: Trimestre
  readonly obligado: boolean
  // Rendimiento neto acumulado de los arts. 28 y 30, antes del art. 32.1.
  readonly rendimientoNetoAcumulado: Decimal
  // Reducción del art. 32.1 que minora la casilla 03.
  readonly reduccionIrregulares: Decimal
  readonly cuotaBruta: Decimal
  readonly pagosAnteriores: Decimal
  readonly retenciones: Decimal
  // Pago que habría correspondido sin la minoración del art. 110.3.c).
  readonly pagoSinMinoracion: Decimal
  readonly minoracion: Decimal
  readonly aIngresar: Decimal
}

export interface Modelo130 {
  readonly trimestres: ReadonlyArray<TrimestreModelo130>
  readonly totalIngresado: Decimal
}

const centimos = (importe: Decimal): Decimal => redondearHalfUp(importe, 2)

interface Minoracion {
  readonly importe: Decimal
  readonly parametros: ReadonlyArray<ParametroNormativo>
  readonly fundamentos: ReadonlyArray<EvidenciaId>
}

// Sin actividad el ejercicio anterior, su rendimiento neto cuenta como cero
// (instrucciones del modelo 130): primera fila del cuadro.
const minoracionTrimestral = (
  ejercicio: AnioFiscal,
  anterior: RendimientoEjercicioAnterior
): Minoracion => {
  const sinActividad = anterior._tag === "SinActividad"
  const importeAnterior = sinActividad ? IMPORTE_CERO : anterior.importe
  const fundamentos = [
    ...(ejercicio < 2015 ? [RIRPF_A110_HISTORICO_2012_2014.id] : []),
    RIRPF_A110_MINORACION.id,
    RIRPF_A110_MINORACION_ARRASTRE.id,
    ...(sinActividad ? [MINORACION_SIN_ACTIVIDAD_ANTERIOR.id] : []),
  ]
  const umbral = MODELO_130.umbralMinoracion
  if (importeAnterior.gt(valorDecimal(umbral))) {
    return { importe: IMPORTE_CERO, parametros: [umbral], fundamentos }
  }
  const fila = MODELO_130.cuadroMinoracion.find((candidata) =>
    importeAnterior.lte(valorDecimal(candidata.hasta))
  )
  return fila === undefined
    ? { importe: IMPORTE_CERO, parametros: [umbral], fundamentos }
    : {
        importe: valorDecimal(fila.importe),
        parametros: [umbral, fila.hasta, fila.importe],
        fundamentos,
      }
}

interface Dispensa {
  readonly dispensado: boolean
  readonly formula: string
  readonly parametros: ReadonlyArray<ParametroNormativo>
  readonly fundamentos: ReadonlyArray<EvidenciaId>
}

// En el año de inicio el 70 % se mide en el propio trimestre: los ingresos
// del pago fraccionado son la diferencia entre acumulados consecutivos.
const delTrimestre = (
  acumulado: TrimestreAcumulado,
  anterior: TrimestreAcumulado | undefined
): { readonly ingresos: Decimal; readonly conRetencion: Decimal } => ({
  ingresos: acumulado.rendimiento.ingresos.minus(
    anterior?.rendimiento.ingresos ?? IMPORTE_CERO
  ),
  conRetencion: acumulado.ingresosConRetencionAcumulados.minus(
    anterior?.ingresosConRetencionAcumulados ?? IMPORTE_CERO
  ),
})

const dispensaTrimestre = (
  datos: DatosModelo130,
  acumulado: TrimestreAcumulado,
  anterior: TrimestreAcumulado | undefined
): Dispensa => {
  const porcentaje = MODELO_130.dispensaRetencion
  if (datos.naturaleza === "empresarial") {
    return {
      dispensado: false,
      formula: "actividad empresarial: sin dispensa",
      parametros: [],
      fundamentos: [RIRPF_A109_DISPENSA.id],
    }
  }
  const referencia = datos.referenciaDispensa
  if (referencia._tag === "EjercicioAnterior") {
    const minimo70 = referencia.ingresos.mul(comoFraccion(porcentaje))
    return {
      dispensado: referencia.ingresosConRetencion.gte(minimo70),
      formula: `año anterior: ${fmt(referencia.ingresosConRetencion)} ≥ ${fmt(minimo70)}`,
      parametros: [porcentaje],
      fundamentos: [RIRPF_A109_DISPENSA.id],
    }
  }
  const trimestre = delTrimestre(acumulado, anterior)
  const minimo70 = trimestre.ingresos.mul(comoFraccion(porcentaje))
  return {
    dispensado: trimestre.conRetencion.gte(minimo70),
    formula: `inicio, ingresos del trimestre: ${fmt(trimestre.conRetencion)} con retención ≥ 70 % de ${fmt(trimestre.ingresos)} = ${fmt(minimo70)}`,
    parametros: [porcentaje],
    fundamentos: [
      RIRPF_A109_DISPENSA.id,
      RIRPF_A109_INICIO.id,
      DISPENSA_INICIO_PERIODO.id,
    ],
  }
}

export const calcularModelo130 = (
  datos: DatosModelo130
): Resultado<Modelo130> => {
  const enCeutaMelilla = datos.trimestres.some(
    (trimestre) => trimestre.rendimiento.territorio === "ceuta-melilla"
  )
  if (
    enCeutaMelilla &&
    datos.trimestres.some(
      (trimestre) => trimestre.rendimiento.territorio !== "ceuta-melilla"
    )
  ) {
    const t = crearAcumulador(datos.ejercicio)
    return t.cerrar(
      t.falta({
        concepto: "Territorio del modelo 130",
        motivo:
          "Los trimestres de una misma actividad no pueden mezclar territorio general y Ceuta/Melilla.",
        fundamentos: [RIRPF_A110_PORCENTAJE.id],
      })
    )
  }
  if (
    datos.naturaleza === "empresarial" &&
    datos.trimestres.some((trimestre) => trimestre.retencionesAcumuladas.gt(0))
  ) {
    return fueraDeAlcance(
      "Retenciones en actividades empresariales (art. 110.3.a).2.º y siguientes RIRPF) no modeladas."
    )
  }
  if (
    datos.referenciaDispensa._tag === "EjercicioAnterior" &&
    datos.naturaleza === "profesional" &&
    datos.referenciaDispensa.ingresos.lte(0)
  ) {
    const t = crearAcumulador(datos.ejercicio)
    return t.cerrar(
      t.falta({
        concepto: "Dispensa del art. 109.2 RIRPF",
        motivo:
          "Sin ingresos en el año anterior: la referencia debe ser la de inicio de actividad.",
        fundamentos: [RIRPF_A109_DISPENSA.id, RIRPF_A109_INICIO.id],
      })
    )
  }

  const t = crearAcumulador(datos.ejercicio)
  if (
    datos.naturaleza === "profesional" &&
    datos.referenciaDispensa._tag === "InicioActividad"
  ) {
    const incoherentes = datos.trimestres.flatMap((acumulado, indice) => {
      const trimestre = delTrimestre(acumulado, datos.trimestres[indice - 1])
      return trimestre.ingresos.lt(0) ||
        trimestre.conRetencion.lt(0) ||
        trimestre.conRetencion.gt(trimestre.ingresos)
        ? [`T${indice + 1}`]
        : []
    })
    if (incoherentes.length > 0) {
      return t.cerrar(
        t.falta({
          concepto: "Dispensa del art. 109.2 RIRPF en el inicio",
          motivo: `Los acumulados no permiten reconstruir los ingresos de ${incoherentes.join(", ")}: deben crecer y los sujetos a retención no pueden superar a los ingresos del trimestre.`,
          fundamentos: [RIRPF_A109_INICIO.id, DISPENSA_INICIO_PERIODO.id],
        })
      )
    }
  }
  const porcentaje = MODELO_130.porcentaje
  const minoracion = minoracionTrimestral(
    datos.ejercicio,
    datos.rendimientoEjercicioAnterior
  )
  const rendimientos = datos.trimestres.map((acumulado, indice) => {
    const trimestre = (indice + 1) as Trimestre
    const rendimiento = t.incorporar(
      `t${trimestre}`,
      calcularRendimientoNeto({
        ...acumulado.rendimiento,
        ejercicio: datos.ejercicio,
        periodo: { _tag: "PagoFraccionado", trimestre },
      })
    )
    const reduccion = reducirIrregulares(
      t,
      `t${trimestre}.reduccion-irregulares`,
      acumulado.rendimientoIrregularAcumulado,
      datos.irregularObtenidoDeFormaHabitual
    )
    return Option.map(
      Option.all([rendimiento, reduccion]),
      ([rendimiento, reduccionIrregulares]) => ({
        acumulado,
        trimestre,
        rendimiento,
        reduccionIrregulares,
      })
    )
  })
  const resultado = Option.map(Option.all(rendimientos), (lista) => {
    // Estado entre trimestres: pagos sin minoración ya devengados y
    // minoración pendiente de arrastre. Un trimestre dispensado no
    // presenta pago, así que ni acumula ni consume minoración.
    const inicial = {
      pagosSinMinoracion: IMPORTE_CERO,
      arrastre: IMPORTE_CERO,
      trimestres: [] as ReadonlyArray<TrimestreModelo130>,
    }
    const final = lista.reduce(
      (estado, { acumulado, trimestre, rendimiento, reduccionIrregulares }) => {
        const prefijo = `t${trimestre}`
        const dispensa = dispensaTrimestre(
          datos,
          acumulado,
          datos.trimestres[trimestre - 2]
        )
        const rendimientoNeto = rendimiento.rendimientoNeto
        if (dispensa.dispensado) {
          t.paso(
            `${prefijo}.dispensa`,
            "Dispensa del pago fraccionado (art. 109.2)",
            dispensa.formula,
            IMPORTE_CERO,
            {
              parametros: dispensa.parametros,
              fundamentos: dispensa.fundamentos,
            }
          )
          const dispensado: TrimestreModelo130 = {
            trimestre,
            obligado: false,
            rendimientoNetoAcumulado: rendimientoNeto,
            reduccionIrregulares,
            cuotaBruta: IMPORTE_CERO,
            pagosAnteriores: estado.pagosSinMinoracion,
            retenciones: acumulado.retencionesAcumuladas,
            pagoSinMinoracion: IMPORTE_CERO,
            minoracion: IMPORTE_CERO,
            aIngresar: IMPORTE_CERO,
          }
          return {
            ...estado,
            trimestres: [...estado.trimestres, dispensado],
          }
        }
        // Casilla 03: los rendimientos del art. 32.1 se computan previa
        // aplicación de su reducción.
        const casilla03 = reduccionIrregulares.isZero()
          ? rendimientoNeto
          : t.paso(
              `${prefijo}.rendimiento-reducido`,
              "Rendimiento neto acumulado del pago fraccionado (casilla 03)",
              `${fmt(rendimientoNeto)} − ${fmt(reduccionIrregulares)}`,
              rendimientoNeto.minus(reduccionIrregulares),
              { fundamentos: [REDUCCION_IRREGULARES_PAGO_FRACCIONADO.id] }
            )
        // Art. 110.2 RIRPF: en Ceuta y Melilla el porcentaje del 20 % se reduce
        // en un 50 % (10 %) hasta 2017 y en un 60 % (8 %) desde 2018 (Ley 6/2018).
        const factorCeuta = enCeutaMelilla
          ? new Decimal(datos.ejercicio >= 2018 ? 40 : 50).div(100)
          : new Decimal(1)
        const porcentajeEfectivo = valorDecimal(porcentaje).mul(factorCeuta)
        const cuotaBruta = t.paso(
          `${prefijo}.cuota-bruta`,
          enCeutaMelilla
            ? `${fmt(porcentajeEfectivo)} % del rendimiento neto acumulado (art. 110.2 RIRPF, Ceuta y Melilla)`
            : "20 % del rendimiento neto acumulado",
          `${fmt(casilla03)} × ${fmt(porcentajeEfectivo)} %`,
          casilla03.mul(porcentajeEfectivo).div(100),
          { parametros: [porcentaje] }
        )
        const retenciones =
          datos.naturaleza === "profesional"
            ? acumulado.retencionesAcumuladas
            : IMPORTE_CERO
        const pagosAnteriores = estado.pagosSinMinoracion
        const pagoSinMinoracion = t.paso(
          `${prefijo}.pago-sin-minoracion`,
          "Pago sin minoración (cuota − pagos anteriores − retenciones, no negativo)",
          `max(0, ${fmt(cuotaBruta)} − ${fmt(pagosAnteriores)} − ${fmt(retenciones)})`,
          centimos(
            maximo(
              IMPORTE_CERO,
              cuotaBruta.minus(pagosAnteriores).minus(retenciones)
            )
          ),
          {
            parametros: [porcentaje],
            fundamentos: [
              RIRPF_A110_PORCENTAJE.id,
              RIRPF_A110_PAGOS_ANTERIORES.id,
              RIRPF_A110_RETENCIONES.id,
              RESULTADO_NEGATIVO_SIN_DEVOLUCION.id,
              REDONDEO_PAGO_FRACCIONADO.id,
            ],
          }
        )
        // En 2012-2014 (RIRPF histórico art. 110.3.c vinculado al art. 80 bis LIRPF),
        // la minoración trimestral no procede cuando el rendimiento neto acumulado
        // del trimestre supera los 12.000 € (no se extrapola retrospectivamente el
        // régimen 2015 del RD 1003/2014 que solo mira el ejercicio anterior).
        const superaTopeAcumulado2012A2014 =
          datos.ejercicio < 2015 &&
          casilla03.gt(valorDecimal(MODELO_130.umbralMinoracion))
        const disponible = superaTopeAcumulado2012A2014
          ? IMPORTE_CERO
          : estado.arrastre.plus(minoracion.importe)
        const aplicada = t.paso(
          `${prefijo}.minoracion`,
          "Minoración del art. 110.3.c) aplicada (con arrastre)",
          superaTopeAcumulado2012A2014
            ? `0 (${datos.ejercicio}: rendimiento neto acumulado ${fmt(casilla03)} > 12.000,00 €)`
            : `min(${fmt(minoracion.importe)} + arrastre ${fmt(estado.arrastre)}, ${fmt(pagoSinMinoracion)})`,
          minimo(disponible, pagoSinMinoracion),
          {
            parametros: minoracion.parametros,
            fundamentos: minoracion.fundamentos,
          }
        )
        const aIngresar = t.paso(
          `${prefijo}.a-ingresar`,
          "Importe a ingresar",
          `${fmt(pagoSinMinoracion)} − ${fmt(aplicada)}`,
          pagoSinMinoracion.minus(aplicada),
          { fundamentos: [RIRPF_A110_MINORACION.id] }
        )
        const declarado: TrimestreModelo130 = {
          trimestre,
          obligado: true,
          rendimientoNetoAcumulado: rendimientoNeto,
          reduccionIrregulares,
          cuotaBruta,
          pagosAnteriores,
          retenciones,
          pagoSinMinoracion,
          minoracion: aplicada,
          aIngresar,
        }
        return {
          pagosSinMinoracion: pagosAnteriores.plus(pagoSinMinoracion),
          arrastre: disponible.minus(aplicada),
          trimestres: [...estado.trimestres, declarado],
        }
      },
      inicial
    )
    return {
      trimestres: final.trimestres,
      totalIngresado: final.trimestres.reduce(
        (total, trimestre) => total.plus(trimestre.aIngresar),
        IMPORTE_CERO
      ),
    }
  })
  return t.cerrar(resultado)
}
