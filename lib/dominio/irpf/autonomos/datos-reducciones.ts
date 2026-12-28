// Reducciones del rendimiento neto de actividades económicas (art. 32 LIRPF).
import {
  enBloqueConsolidado,
  enPublicacion,
  leer,
  pendiente,
} from "./construir-evidencia"
import { LEY_11_2013, LIRPF } from "./ediciones"
import type { EvidenciaBoe } from "./evidencia"
import type { Lectura, ParametroNormativo, SerieParametro } from "./parametro"

const a32 = (
  id: string,
  redaccion: string,
  fechaVigencia: string,
  cita: string,
  literal: string
): EvidenciaBoe =>
  enBloqueConsolidado({
    id,
    cita,
    edicion: LIRPF,
    bloque: "a32",
    redaccion,
    fechaVigencia,
    literal,
  })

const LEY_2_2011 = ["BOE-A-2011-4117", "2011-03-06"] as const
const LEY_26_2014 = ["BOE-A-2014-12327", "2015-01-01"] as const
const LEY_31_2022 = ["BOE-A-2022-22128", "2023-01-01"] as const
const LEY_11_2013_A32 = ["BOE-A-2013-8187", "2013-07-28"] as const

// --- Apartado 1: rendimientos irregulares.

const IRREGULARES_2011 = a32(
  "lirpf.a32.2011.apartado-1",
  ...LEY_2_2011,
  "LIRPF art. 32.1 (redacción de la Ley 2/2011)",
  "Los rendimientos netos con un período de generación superior a dos años, así como aquéllos que se califiquen reglamentariamente como obtenidos de forma notoriamente irregular en el tiempo, se reducirán en un 40 por ciento."
)

const IRREGULARES_2015 = a32(
  "lirpf.a32.2015.apartado-1",
  ...LEY_26_2014,
  "LIRPF art. 32.1 (Ley 26/2014)",
  "se reducirán en un 30 por ciento, cuando, en ambos casos, se imputen en un único período impositivo. La cuantía del rendimiento neto a que se refiere este apartado sobre la que se aplicará la citada reducción no podrá superar el importe de 300.000 euros anuales."
)

// Último párrafo del apartado 1: sin reducción si la actividad obtiene de
// forma regular o habitual este tipo de rendimientos.
const HABITUALES =
  "procedan del ejercicio de una actividad económica que de forma regular o habitual obtenga este tipo de rendimientos."

export const IRREGULARES_HABITUALES_2011 = a32(
  "lirpf.a32.2011.apartado-1-habituales",
  ...LEY_2_2011,
  "LIRPF art. 32.1, último párrafo (redacción de la Ley 2/2011)",
  HABITUALES
)

export const IRREGULARES_HABITUALES_2015 = a32(
  "lirpf.a32.2015.apartado-1-habituales",
  ...LEY_26_2014,
  "LIRPF art. 32.1, último párrafo (Ley 26/2014)",
  HABITUALES
)

// --- Apartado 2.1.º: cliente único o TRADE, 2012–2014.

const DEPENDIENTE_2011_A = a32(
  "lirpf.a32.2011.apartado-2-1-a",
  ...LEY_2_2011,
  "LIRPF art. 32.2.1.º a) (redacción de la Ley 2/2011)",
  "a) Contribuyentes con rendimientos netos de actividades económicas iguales o inferiores a 9.180 euros: 4.080 euros anuales."
)
const DEPENDIENTE_2011_B = a32(
  "lirpf.a32.2011.apartado-2-1-b",
  ...LEY_2_2011,
  "LIRPF art. 32.2.1.º b) (redacción de la Ley 2/2011)",
  "b) Contribuyentes con rendimientos netos de actividades económicas comprendidos entre 9.180,01 y 13.260 euros: 4.080 euros menos el resultado de multiplicar por 0,35 la diferencia entre el rendimiento neto de actividades económicas y 9.180 euros anuales."
)
const DEPENDIENTE_2011_C = a32(
  "lirpf.a32.2011.apartado-2-1-c",
  ...LEY_2_2011,
  "LIRPF art. 32.2.1.º c) (redacción de la Ley 2/2011)",
  "c) Contribuyentes con rendimientos netos de actividades económicas superiores a 13.260 euros o con rentas, excluidas las exentas, distintas de las de actividades económicas superiores a 6.500 euros: 2.652 euros anuales."
)
const DEPENDIENTE_2011_DISCAPACIDAD = a32(
  "lirpf.a32.2011.apartado-2-1-discapacidad",
  ...LEY_2_2011,
  "LIRPF art. 32.2.1.º, párrafo segundo (redacción de la Ley 2/2011)",
  "podrán minorar el rendimiento neto de las mismas en 3.264 euros anuales. Dicha reducción será de 7.242 euros anuales"
)
const REQUISITO_GASTOS_2011 = a32(
  "lirpf.a32.2011.apartado-2-2-c",
  ...LEY_2_2011,
  "LIRPF art. 32.2.2.º c) (redacción de la Ley 2/2011)",
  "c) El conjunto de gastos deducibles correspondientes a todas sus actividades económicas no puede exceder del 30 por ciento de sus rendimientos íntegros declarados."
)
const REQUISITO_RETENCION_2011 = a32(
  "lirpf.a32.2011.apartado-2-2-f",
  ...LEY_2_2011,
  "LIRPF art. 32.2.2.º f) (redacción de la Ley 2/2011)",
  "f) Que al menos el 70 por ciento de los ingresos del período impositivo estén sujetos a retención o ingreso a cuenta."
)

// --- Apartado 2.1.º: 2015–2022 y 2023–2026.

const DEPENDIENTE_2015_GENERAL = a32(
  "lirpf.a32.2015.apartado-2-1",
  ...LEY_26_2014,
  "LIRPF art. 32.2.1.º, párrafo primero (Ley 26/2014)",
  "los contribuyentes podrán reducir el rendimiento neto de las actividades económicas en 2.000 euros."
)
const DEPENDIENTE_2015_RENTAS_BAJAS = a32(
  "lirpf.a32.2015.apartado-2-1-a",
  ...LEY_26_2014,
  "LIRPF art. 32.2.1.º a) (Ley 26/2014)",
  "a) Cuando los rendimientos netos de actividades económicas sean inferiores a 14.450 euros, siempre que no tengan rentas, excluidas las exentas, distintas de las de actividades económicas superiores a 6.500 euros: a´) Contribuyentes con rendimientos netos de actividades económicas iguales o inferiores a 11.250 euros: 3.700 euros anuales. b´) Contribuyentes con rendimientos netos de actividades económicas comprendidos entre 11.250 y 14.450 euros: 3.700 euros menos el resultado de multiplicar por 1,15625 la diferencia entre el rendimiento de actividades económicas y 11.250 euros anuales."
)
const DEPENDIENTE_2015_DISCAPACIDAD = a32(
  "lirpf.a32.2015.apartado-2-1-b",
  ...LEY_26_2014,
  "LIRPF art. 32.2.1.º b) (Ley 26/2014)",
  "b) Cuando se trate de personas con discapacidad que obtengan rendimientos netos derivados del ejercicio efectivo de estas actividades económicas, 3.500 euros anuales. Dicha reducción será de 7.750 euros anuales"
)
const REQUISITO_GASTOS_2015 = a32(
  "lirpf.a32.2015.apartado-2-2-c",
  ...LEY_26_2014,
  "LIRPF art. 32.2.2.º c) (Ley 26/2014)",
  "c) El conjunto de gastos deducibles correspondientes a todas sus actividades económicas no puede exceder del 30 por ciento de sus rendimientos íntegros declarados."
)
const REQUISITO_RETENCION_2015 = a32(
  "lirpf.a32.2015.apartado-2-2-f",
  ...LEY_26_2014,
  "LIRPF art. 32.2.2.º f) (Ley 26/2014)",
  "f) Que al menos el 70 por ciento de los ingresos del período impositivo estén sujetos a retención o ingreso a cuenta."
)
const DEPENDIENTE_2023_RENTAS_BAJAS = a32(
  "lirpf.a32.2023.apartado-2-1-a",
  ...LEY_31_2022,
  "LIRPF art. 32.2.1.º a) (Ley 31/2022)",
  "a) Cuando los rendimientos netos de actividades económicas sean inferiores a 19.747,5 euros, siempre que no tengan rentas, excluidas las exentas, distintas de las de actividades económicas superiores a 6.500 euros: a) Contribuyentes con rendimientos netos de actividades económicas iguales o inferiores a 14.047,5 euros: 6.498 euros anuales. b) Contribuyentes con rendimientos netos de actividades económicas comprendidos entre 14.047,5 y 19.747,5 euros: 6.498 euros menos el resultado de multiplicar por 1,14 la diferencia entre el rendimiento de actividades económicas y 14.047,5 euros anuales."
)

// --- Apartado 2.3.º: rentas bajas sin los requisitos del 2.º (desde 2015).

const RENTAS_BAJAS_2015 = a32(
  "lirpf.a32.2015.apartado-2-3",
  ...LEY_26_2014,
  "LIRPF art. 32.2.3.º (Ley 26/2014)",
  "a) Cuando la suma de las citadas rentas sea igual o inferior a 8.000 euros anuales: 1.620 euros anuales. b) Cuando la suma de las citadas rentas esté comprendida entre 8.000,01 y 12.000 euros anuales: 1.620 euros menos el resultado de multiplicar por 0,405 la diferencia entre las citadas rentas y 8.000 euros anuales. La reducción prevista en este número 3.º conjuntamente con la reducción prevista en el artículo 20 de esta Ley no podrá exceder de 3.700 euros."
)

// --- Apartado 3: inicio de actividad.

export const INICIO_2013 = a32(
  "lirpf.a32.2013.apartado-3",
  ...LEY_11_2013_A32,
  "LIRPF art. 32.3 (Ley 11/2013)",
  "podrán reducir en un 20 por ciento el rendimiento neto positivo declarado con arreglo a dicho método, minorado en su caso por las reducciones previstas en los apartados 1 y 2 anteriores, en el primer período impositivo en que el mismo sea positivo y en el período impositivo siguiente."
)
const INICIO_2013_LIMITE = a32(
  "lirpf.a32.2013.apartado-3-limite",
  ...LEY_11_2013_A32,
  "LIRPF art. 32.3, párrafo cuarto (Ley 11/2013)",
  "La cuantía de los rendimientos netos a que se refiere este apartado sobre la que se aplicará la citada reducción no podrá superar el importe de 100.000 euros anuales."
)
const INICIO_2013_EXCLUSION = a32(
  "lirpf.a32.2013.apartado-3-exclusion",
  ...LEY_11_2013_A32,
  "LIRPF art. 32.3, párrafo quinto (Ley 11/2013)",
  "No resultará de aplicación la reducción prevista en este apartado en el período impositivo en el que más del 50 por ciento de los ingresos del mismo procedan de una persona o entidad de la que el contribuyente hubiera obtenido rendimientos del trabajo en el año anterior a la fecha de inicio de la actividad."
)
export const INICIO_EFECTOS = enPublicacion({
  id: "ley-11-2013.art-8.efectos",
  cita: "Ley 11/2013, art. 8, párrafo inicial",
  edicion: LEY_11_2013,
  encabezado: "Artículo 8.",
  literal:
    "Con efectos desde 1 de enero de 2013 se introducen las siguientes modificaciones en la Ley 35/2006",
})

// Saldo no negativo tras el apartado 2 y ámbito del 2.3.º.
export const SALDO_NO_NEGATIVO_2011 = a32(
  "lirpf.a32.2011.apartado-2-3",
  ...LEY_2_2011,
  "LIRPF art. 32.2.3.º (redacción de la Ley 2/2011)",
  "3.º Como consecuencia de la aplicación de esta reducción, el saldo resultante no podrá ser negativo."
)

export const SALDO_NO_NEGATIVO_2015 = a32(
  "lirpf.a32.2015.apartado-2-4",
  ...LEY_26_2014,
  "LIRPF art. 32.2.4.º (Ley 26/2014)",
  "4.º Como consecuencia de la aplicación de las reducciones previstas en este apartado, el saldo resultante no podrá ser negativo."
)

export const RENTAS_BAJAS_AMBITO_2015 = a32(
  "lirpf.a32.2015.apartado-2-3-ambito",
  ...LEY_26_2014,
  "LIRPF art. 32.2.3.º, párrafo primero (Ley 26/2014)",
  "3.º Cuando no se cumplan los requisitos previstos en el número 2.º de este apartado, los contribuyentes con rentas no exentas inferiores a 12.000 euros, incluidas las de la propia actividad económica, podrán reducir el rendimiento neto de las actividades económicas en las siguientes cuantías:"
)

export const INICIO_DEFINICION_2013 = a32(
  "lirpf.a32.2013.apartado-3-definicion",
  ...LEY_11_2013_A32,
  "LIRPF art. 32.3, párrafo segundo (Ley 11/2013)",
  "se entenderá que se inicia una actividad económica cuando no se hubiera ejercido actividad económica alguna en el año anterior a la fecha de inicio de la misma"
)

export const INICIO_EXCEPCION_CESADAS_2013 = a32(
  "lirpf.a32.2013.apartado-3-cesadas-sin-positivos",
  ...LEY_11_2013_A32,
  "LIRPF art. 32.3, párrafo segundo, inciso final (Ley 11/2013)",
  "sin tener en consideración aquellas actividades en cuyo ejercicio se hubiera cesado sin haber llegado a obtener rendimientos netos positivos desde su inicio."
)

// Incompatibilidad del art. 32.2 con los gastos de difícil justificación.
export const INCOMPATIBILIDAD_DIFICIL_JUSTIFICACION_2011 = a32(
  "lirpf.a32.2011.apartado-2-2-a",
  ...LEY_2_2011,
  "LIRPF art. 32.2.2.º a) (redacción de la Ley 2/2011)",
  "si se determina con arreglo a la modalidad simplificada del método de estimación directa, la reducción será incompatible con lo previsto en la regla 4.ª del artículo 30.2 de esta Ley."
)

export const INCOMPATIBILIDAD_DIFICIL_JUSTIFICACION_2015 = a32(
  "lirpf.a32.2015.apartado-2-2-a",
  ...LEY_26_2014,
  "LIRPF art. 32.2.2.º a) (Ley 26/2014)",
  "si se determina con arreglo a la modalidad simplificada del método de estimación directa, la reducción será incompatible con lo previsto en la regla 4.ª del artículo 30.2 de esta Ley."
)

export const MAGNITUD_UMBRALES_DEPENDIENTE = pendiente({
  id: "pendiente.art32-2.magnitud-umbrales",
  cita: "LIRPF art. 32.2.1.º («rendimientos netos de actividades económicas»)",
  motivo:
    "Los umbrales se comparan con el rendimiento neto ya minorado por el art. 32.1; el texto no precisa la fase y no hay contraste con Renta WEB.",
})

type Ejercicio = ParametroNormativo["desde"]

const p = (
  id: string,
  unidad: ParametroNormativo["unidad"],
  valor: string,
  desde: Ejercicio,
  hasta: Ejercicio,
  lecturas: readonly [Lectura, ...ReadonlyArray<Lectura>],
  fundamentoVigencia: string
): ParametroNormativo => ({
  id: `art32.${id}.${desde}-${hasta}`,
  unidad,
  valor,
  desde,
  hasta,
  operacion: "lectura",
  lecturas,
  provisional: hasta === 2026,
  fundamentoVigencia,
})

const V2011 =
  "Redacción de la Ley 2/2011 (efectos 2010), sin cambios en los apartados 1 y 2 hasta la Ley 26/2014."
const V2015 = "Ley 26/2014, art. 1.19, con efectos desde el 1-1-2015."
const V2015_2022 =
  "Ley 26/2014 hasta que la Ley 31/2022 modifica el apartado 2.1.º a) con efectos desde el 1-1-2023."
const V2023 = "Ley 31/2022, art. 60.1, con efectos desde el 1-1-2023."
const V2013 =
  "Ley 11/2013, art. 8: añade el apartado 3 con efectos desde el 1-1-2013."

export const REDUCCION_IRREGULARES = {
  porcentaje: {
    id: "art32.irregulares.porcentaje",
    descripcion: "Porcentaje de reducción por irregularidad (art. 32.1)",
    tramos: [
      p(
        "irregulares.porcentaje",
        "porcentaje",
        "40",
        2012,
        2014,
        [leer(IRREGULARES_2011, "40")],
        V2011
      ),
      p(
        "irregulares.porcentaje",
        "porcentaje",
        "30",
        2015,
        2026,
        [leer(IRREGULARES_2015, "30")],
        V2015
      ),
    ],
  },
  limite: {
    id: "art32.irregulares.limite",
    descripcion: "Límite anual del rendimiento irregular reducible (art. 32.1)",
    ausenciaLegal: {
      desde: 2012,
      hasta: 2014,
      motivo:
        "La redacción de la Ley 2/2011 no limita la cuantía reducible; el límite de 300.000 euros entra con la Ley 26/2014 (efectos 1-1-2015).",
    },
    tramos: [
      p(
        "irregulares.limite",
        "euros",
        "300000",
        2015,
        2026,
        [leer(IRREGULARES_2015, "300.000")],
        V2015
      ),
    ],
  },
} as const satisfies Readonly<Record<string, SerieParametro>>

export interface TramosDependiente2012 {
  readonly _tag: "Dependiente2012"
  readonly umbralInferior: ParametroNormativo
  readonly reduccionMaxima: ParametroNormativo
  readonly umbralSuperior: ParametroNormativo
  readonly coeficiente: ParametroNormativo
  readonly reduccionMinima: ParametroNormativo
  readonly otrasRentas: ParametroNormativo
  readonly discapacidad: ParametroNormativo
  readonly discapacidadCualificada: ParametroNormativo
  readonly requisitoGastos: ParametroNormativo
  readonly requisitoRetencion: ParametroNormativo
}

export interface TramosDependiente2015 {
  readonly _tag: "Dependiente2015"
  readonly reduccionGeneral: ParametroNormativo
  readonly umbralInferior: ParametroNormativo
  readonly reduccionMaxima: ParametroNormativo
  readonly umbralSuperior: ParametroNormativo
  readonly coeficiente: ParametroNormativo
  readonly otrasRentas: ParametroNormativo
  readonly discapacidad: ParametroNormativo
  readonly discapacidadCualificada: ParametroNormativo
  readonly requisitoGastos: ParametroNormativo
  readonly requisitoRetencion: ParametroNormativo
}

export const DEPENDIENTE_2012_2014: TramosDependiente2012 = {
  _tag: "Dependiente2012",
  umbralInferior: p(
    "dependiente.umbral-inferior",
    "euros",
    "9180",
    2012,
    2014,
    [leer(DEPENDIENTE_2011_A, "9.180")],
    V2011
  ),
  reduccionMaxima: p(
    "dependiente.reduccion-maxima",
    "euros",
    "4080",
    2012,
    2014,
    [leer(DEPENDIENTE_2011_A, "4.080"), leer(DEPENDIENTE_2011_B, "4.080")],
    V2011
  ),
  umbralSuperior: p(
    "dependiente.umbral-superior",
    "euros",
    "13260",
    2012,
    2014,
    [leer(DEPENDIENTE_2011_B, "13.260"), leer(DEPENDIENTE_2011_C, "13.260")],
    V2011
  ),
  coeficiente: p(
    "dependiente.coeficiente",
    "coeficiente",
    "0.35",
    2012,
    2014,
    [leer(DEPENDIENTE_2011_B, "0,35")],
    V2011
  ),
  reduccionMinima: p(
    "dependiente.reduccion-minima",
    "euros",
    "2652",
    2012,
    2014,
    [leer(DEPENDIENTE_2011_C, "2.652")],
    V2011
  ),
  otrasRentas: p(
    "dependiente.otras-rentas",
    "euros",
    "6500",
    2012,
    2014,
    [leer(DEPENDIENTE_2011_C, "6.500")],
    V2011
  ),
  discapacidad: p(
    "dependiente.discapacidad",
    "euros",
    "3264",
    2012,
    2014,
    [leer(DEPENDIENTE_2011_DISCAPACIDAD, "3.264")],
    V2011
  ),
  discapacidadCualificada: p(
    "dependiente.discapacidad-cualificada",
    "euros",
    "7242",
    2012,
    2014,
    [leer(DEPENDIENTE_2011_DISCAPACIDAD, "7.242")],
    V2011
  ),
  requisitoGastos: p(
    "dependiente.requisito-gastos",
    "porcentaje",
    "30",
    2012,
    2014,
    [leer(REQUISITO_GASTOS_2011, "30")],
    V2011
  ),
  requisitoRetencion: p(
    "dependiente.requisito-retencion",
    "porcentaje",
    "70",
    2012,
    2014,
    [leer(REQUISITO_RETENCION_2011, "70")],
    V2011
  ),
}

const comunes2015 = (desde: Ejercicio, hasta: Ejercicio, vigencia: string) => ({
  reduccionGeneral: p(
    "dependiente.reduccion-general",
    "euros",
    "2000",
    desde,
    hasta,
    [leer(DEPENDIENTE_2015_GENERAL, "2.000")],
    vigencia
  ),
  discapacidad: p(
    "dependiente.discapacidad",
    "euros",
    "3500",
    desde,
    hasta,
    [leer(DEPENDIENTE_2015_DISCAPACIDAD, "3.500")],
    vigencia
  ),
  discapacidadCualificada: p(
    "dependiente.discapacidad-cualificada",
    "euros",
    "7750",
    desde,
    hasta,
    [leer(DEPENDIENTE_2015_DISCAPACIDAD, "7.750")],
    vigencia
  ),
  requisitoGastos: p(
    "dependiente.requisito-gastos",
    "porcentaje",
    "30",
    desde,
    hasta,
    [leer(REQUISITO_GASTOS_2015, "30")],
    vigencia
  ),
  requisitoRetencion: p(
    "dependiente.requisito-retencion",
    "porcentaje",
    "70",
    desde,
    hasta,
    [leer(REQUISITO_RETENCION_2015, "70")],
    vigencia
  ),
})

export const DEPENDIENTE_2015_2022: TramosDependiente2015 = {
  _tag: "Dependiente2015",
  ...comunes2015(2015, 2022, V2015_2022),
  umbralInferior: p(
    "dependiente.umbral-inferior",
    "euros",
    "11250",
    2015,
    2022,
    [leer(DEPENDIENTE_2015_RENTAS_BAJAS, "11.250")],
    V2015_2022
  ),
  reduccionMaxima: p(
    "dependiente.reduccion-maxima",
    "euros",
    "3700",
    2015,
    2022,
    [leer(DEPENDIENTE_2015_RENTAS_BAJAS, "3.700")],
    V2015_2022
  ),
  umbralSuperior: p(
    "dependiente.umbral-superior",
    "euros",
    "14450",
    2015,
    2022,
    [leer(DEPENDIENTE_2015_RENTAS_BAJAS, "14.450")],
    V2015_2022
  ),
  coeficiente: p(
    "dependiente.coeficiente",
    "coeficiente",
    "1.15625",
    2015,
    2022,
    [leer(DEPENDIENTE_2015_RENTAS_BAJAS, "1,15625")],
    V2015_2022
  ),
  otrasRentas: p(
    "dependiente.otras-rentas",
    "euros",
    "6500",
    2015,
    2022,
    [leer(DEPENDIENTE_2015_RENTAS_BAJAS, "6.500")],
    V2015_2022
  ),
}

export const DEPENDIENTE_2023_2026: TramosDependiente2015 = {
  _tag: "Dependiente2015",
  ...comunes2015(2023, 2026, V2023),
  umbralInferior: p(
    "dependiente.umbral-inferior",
    "euros",
    "14047.5",
    2023,
    2026,
    [leer(DEPENDIENTE_2023_RENTAS_BAJAS, "14.047,5")],
    V2023
  ),
  reduccionMaxima: p(
    "dependiente.reduccion-maxima",
    "euros",
    "6498",
    2023,
    2026,
    [leer(DEPENDIENTE_2023_RENTAS_BAJAS, "6.498")],
    V2023
  ),
  umbralSuperior: p(
    "dependiente.umbral-superior",
    "euros",
    "19747.5",
    2023,
    2026,
    [leer(DEPENDIENTE_2023_RENTAS_BAJAS, "19.747,5")],
    V2023
  ),
  coeficiente: p(
    "dependiente.coeficiente",
    "coeficiente",
    "1.14",
    2023,
    2026,
    [leer(DEPENDIENTE_2023_RENTAS_BAJAS, "1,14")],
    V2023
  ),
  otrasRentas: p(
    "dependiente.otras-rentas",
    "euros",
    "6500",
    2023,
    2026,
    [leer(DEPENDIENTE_2023_RENTAS_BAJAS, "6.500")],
    V2023
  ),
}

export const RENTAS_BAJAS = {
  umbralInferior: p(
    "rentas-bajas.umbral-inferior",
    "euros",
    "8000",
    2015,
    2026,
    [leer(RENTAS_BAJAS_2015, "8.000")],
    V2015
  ),
  reduccionMaxima: p(
    "rentas-bajas.reduccion-maxima",
    "euros",
    "1620",
    2015,
    2026,
    [leer(RENTAS_BAJAS_2015, "1.620")],
    V2015
  ),
  umbralSuperior: p(
    "rentas-bajas.umbral-superior",
    "euros",
    "12000",
    2015,
    2026,
    [
      leer(RENTAS_BAJAS_2015, "12.000"),
      leer(RENTAS_BAJAS_AMBITO_2015, "12.000"),
    ],
    V2015
  ),
  coeficiente: p(
    "rentas-bajas.coeficiente",
    "coeficiente",
    "0.405",
    2015,
    2026,
    [leer(RENTAS_BAJAS_2015, "0,405")],
    V2015
  ),
  limiteConjuntoArt20: p(
    "rentas-bajas.limite-conjunto-art20",
    "euros",
    "3700",
    2015,
    2026,
    [leer(RENTAS_BAJAS_2015, "3.700")],
    V2015
  ),
} as const

export const REDUCCION_INICIO = {
  porcentaje: p(
    "inicio.porcentaje",
    "porcentaje",
    "20",
    2013,
    2026,
    [leer(INICIO_2013, "20")],
    V2013
  ),
  limite: p(
    "inicio.limite",
    "euros",
    "100000",
    2013,
    2026,
    [leer(INICIO_2013_LIMITE, "100.000")],
    V2013
  ),
  exclusion: p(
    "inicio.exclusion-pagador",
    "porcentaje",
    "50",
    2013,
    2026,
    [leer(INICIO_2013_EXCLUSION, "50")],
    V2013
  ),
} as const

export const EVIDENCIAS_REDUCCIONES: ReadonlyArray<EvidenciaBoe> = [
  IRREGULARES_2011,
  IRREGULARES_2015,
  DEPENDIENTE_2011_A,
  DEPENDIENTE_2011_B,
  DEPENDIENTE_2011_C,
  DEPENDIENTE_2011_DISCAPACIDAD,
  REQUISITO_GASTOS_2011,
  REQUISITO_RETENCION_2011,
  DEPENDIENTE_2015_GENERAL,
  DEPENDIENTE_2015_RENTAS_BAJAS,
  DEPENDIENTE_2015_DISCAPACIDAD,
  REQUISITO_GASTOS_2015,
  REQUISITO_RETENCION_2015,
  DEPENDIENTE_2023_RENTAS_BAJAS,
  RENTAS_BAJAS_2015,
  INICIO_2013,
  INICIO_2013_LIMITE,
  INICIO_2013_EXCLUSION,
  INICIO_EFECTOS,
  INCOMPATIBILIDAD_DIFICIL_JUSTIFICACION_2011,
  INCOMPATIBILIDAD_DIFICIL_JUSTIFICACION_2015,
  SALDO_NO_NEGATIVO_2011,
  SALDO_NO_NEGATIVO_2015,
  RENTAS_BAJAS_AMBITO_2015,
  INICIO_DEFINICION_2013,
  INICIO_EXCEPCION_CESADAS_2013,
  IRREGULARES_HABITUALES_2011,
  IRREGULARES_HABITUALES_2015,
]

export const FUNDAMENTOS_PENDIENTES_REDUCCIONES = [
  MAGNITUD_UMBRALES_DEPENDIENTE,
]

function parametrosDependiente(
  tramos: TramosDependiente2012 | TramosDependiente2015
): ReadonlyArray<ParametroNormativo> {
  const { _tag: regimen, ...parametros } = tramos
  void regimen
  return Object.values(parametros)
}

export const PARAMETROS_REDUCCIONES: ReadonlyArray<ParametroNormativo> = [
  ...REDUCCION_IRREGULARES.porcentaje.tramos,
  ...REDUCCION_IRREGULARES.limite.tramos,
  ...parametrosDependiente(DEPENDIENTE_2012_2014),
  ...parametrosDependiente(DEPENDIENTE_2015_2022),
  ...parametrosDependiente(DEPENDIENTE_2023_2026),
  ...Object.values(RENTAS_BAJAS),
  ...Object.values(REDUCCION_INICIO),
]
