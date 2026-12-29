/**
 * Textos de la interfaz que no salen del motor: nombres de comunidades y
 * casos, glosario, una frase por cifra y el título de cada error del motor.
 *
 * Ninguno cita ley: las citas salen siempre de `procedenciaLegal`.
 * `[[clave|texto]]` marca un término del glosario.
 */
import type { Residencia } from "@/lib/catalogo/esquema"
import type { ReferenciaLegalBoe } from "@/lib/procedencia/consulta-pura"

import type { IdCaso } from "./caso"
import type { IdDerivada } from "./derivadas"
import { conEuro, formatearEuros } from "./dinero"

export const COMUNIDADES: Readonly<Record<Residencia, string>> = {
  andalucia: "Andalucía",
  aragon: "Aragón",
  asturias: "Asturias",
  "illes-balears": "Illes Balears",
  canarias: "Canarias",
  cantabria: "Cantabria",
  "castilla-la-mancha": "Castilla-La Mancha",
  "castilla-y-leon": "Castilla y León",
  catalunya: "Cataluña",
  extremadura: "Extremadura",
  galicia: "Galicia",
  madrid: "Madrid",
  murcia: "Región de Murcia",
  "la-rioja": "La Rioja",
  "comunitat-valenciana": "Comunitat Valenciana",
  ceuta: "Ceuta",
  melilla: "Melilla",
}

/**
 * Lo que la hoja da por hecho al elegir la ciudad: el empleo es allí, y
 * con él la deducción por rentas obtenidas en Ceuta o Melilla.
 */
export const SUPUESTO_RESIDENCIA: Readonly<
  Partial<Record<Residencia, string>>
> = { ceuta: "con el empleo en Ceuta", melilla: "con el empleo en Melilla" }

export const NOMBRES_CASOS: Readonly<Record<IdCaso, string>> = {
  sueldo: "Sueldo de 28.000 € en Madrid",
  familia: "Familia con hijos, alquiler, actividad, ahorro y plan",
  plan: "Familia con plan de pensiones en Madrid",
  "arquitecto-tecnico": "Arquitecto técnico en estimación directa",
  sindical: "Cuotas sindicales de 100 € en Castilla-La Mancha",
  "dos-empleos": "Dos empleos con movilidad y discapacidad",
  json: "Caso en JSON",
}

export interface EntradaGlosario {
  readonly titulo: string
  readonly texto: string
  readonly relacionados: ReadonlyArray<string>
}

export const GLOSARIO: Readonly<Record<string, EntradaGlosario>> = {
  rendimiento: {
    titulo: "Rendimiento neto",
    texto:
      "El sueldo bruto menos cotizaciones, gastos deducibles y la reducción por rendimientos del trabajo.",
    relacionados: ["base"],
  },
  cotizacion: {
    titulo: "Cotización del trabajador",
    texto:
      "Lo que pagas a la Seguridad Social por contingencias comunes, desempleo, formación y equidad intergeneracional. La empresa paga aparte su propia parte.",
    relacionados: [],
  },
  base: {
    titulo: "Base liquidable",
    texto:
      "La base imponible después de restar las reducciones, como la del plan de pensiones. Sobre ella se aplica la escala.",
    relacionados: ["escala", "cuota"],
  },
  escala: {
    titulo: "Escala",
    texto:
      "La tabla que dice qué porcentaje paga cada parte de la renta. Hay dos: una del Estado y otra de tu comunidad.",
    relacionados: ["tramo", "cuota"],
  },
  tramo: {
    titulo: "Tramo",
    texto:
      "Cada escalón de la escala. Solo la parte de la renta que cae dentro de un tramo paga el tipo de ese tramo.",
    relacionados: ["escala"],
  },
  ahorro: {
    titulo: "Base del ahorro",
    texto:
      "Intereses, dividendos y ganancias tributan con una escala propia, más baja que la general.",
    relacionados: ["escala"],
  },
  cuota: {
    titulo: "Cuota íntegra",
    texto:
      "El impuesto que sale de aplicar la escala a la base, menos lo que saldría de aplicarla al mínimo personal y familiar.",
    relacionados: ["escala", "minimo"],
  },
  minimo: {
    titulo: "Mínimo personal y familiar",
    texto:
      "La parte de la renta que la ley deja sin impuesto porque hace falta para vivir. Aumenta con hijos, ascendientes, edad o discapacidad.",
    relacionados: ["cuota"],
  },
  deducciones: {
    titulo: "Deducciones",
    texto:
      "Rebajas que se restan del impuesto ya calculado. Las hay estatales y de cada comunidad.",
    relacionados: ["resultante"],
  },
  resultante: {
    titulo: "Cuota resultante",
    texto:
      "El impuesto que te corresponde por el año, después del mínimo y de las deducciones.",
    relacionados: ["resultado"],
  },
  retenciones: {
    titulo: "Retenciones",
    texto:
      "Lo que tu empresa y tus clientes ya han adelantado a Hacienda en tu nombre durante el año.",
    relacionados: ["resultado"],
  },
  resultado: {
    titulo: "Resultado de la declaración",
    texto:
      "La cuota resultante menos lo ya adelantado. Si sale negativo, Hacienda te devuelve. Si sale positivo, pagas la diferencia.",
    relacionados: ["resultante", "retenciones"],
  },
  efectivo: {
    titulo: "Tipo efectivo",
    texto: "Qué parte de tus ingresos íntegros se va en IRPF.",
    relacionados: ["marginal"],
  },
  marginal: {
    titulo: "Tipo marginal",
    texto:
      "Qué parte de los siguientes 100 € de sueldo se queda el IRPF, con todo lo demás igual. Suele ser más alto que el tipo efectivo.",
    relacionados: ["efectivo"],
  },
  neto: {
    titulo: "Neto anual",
    texto:
      "Tus ingresos íntegros menos lo que de verdad pagas: cotizaciones, gastos y la cuota resultante. Los otros gastos que la ley deja restar sin haberlos pagado no cuentan.",
    relacionados: ["resultante"],
  },
  euros: {
    titulo: "Euros de hoy",
    texto:
      "Para comparar años, los importes se llevan al año de referencia con el IPC de diciembre de cada año, se liquida con sus reglas y el resultado vuelve a euros de hoy.",
    relacionados: [],
  },
  estimacion: {
    titulo: "Estimación directa simplificada",
    texto:
      "La forma más común de calcular el beneficio de un autónomo: ingresos menos gastos, menos un porcentaje fijo por gastos difíciles de justificar.",
    relacionados: [],
  },
  casilla: {
    titulo: "Casilla",
    texto:
      "El número que identifica cada cifra en el modelo 100 de la declaración.",
    relacionados: [],
  },
  liquidar: {
    titulo: "Liquidar",
    texto:
      "De tus datos y la ley a cada casilla. Cada cifra enseña su fórmula y su pasaje del BOE.",
    relacionados: ["auditar"],
  },
  auditar: {
    titulo: "Auditar",
    texto:
      "De una declaración ajena hacia atrás, hasta la primera casilla que se aparta de la ley.",
    relacionados: ["liquidar"],
  },
  normativa: {
    titulo: "Normativa",
    texto:
      "El catálogo de leyes y tablas con el que se hace el cálculo. Este código es el comienzo de su huella SHA-256: si cambia una sola cifra del catálogo, cambia el código.",
    relacionados: [],
  },
  local: {
    titulo: "Solo en este navegador",
    texto:
      "El cálculo se hace en tu ordenador. Tus datos no se envían a ningún servidor.",
    relacionados: [],
  },
  precarga: {
    titulo: "Cifra precargada",
    texto:
      "La calcula la hoja mientras no escribas la tuya. En cuanto la escribes, manda tu dato.",
    relacionados: [],
  },
  huella: {
    titulo: "Huella SHA-256",
    texto:
      "Un código de 64 caracteres que se calcula con los bytes de un fichero. Si cambia un solo byte, cambia la huella. Coincidir con la sellada prueba que el fichero es el mismo.",
    relacionados: ["facsimil"],
  },
  facsimil: {
    titulo: "Facsímil",
    texto:
      "Una copia fiel del pasaje sacada del documento oficial: un recorte de la página del PDF o el fragmento del texto consolidado tal cual lo publica el BOE.",
    relacionados: ["huella"],
  },
}

/** Una frase por fila, por símbolo. */
export const DESCRIPCIONES: Readonly<Record<string, string>> = {
  SALARIO:
    "Lo que te paga la empresa en el año antes de cotizaciones y retenciones.",
  COTIZACIONES:
    "Tu parte de la [[cotizacion|cotización]] a la Seguridad Social. Se resta del sueldo.",
  OTROS_GASTOS:
    "Una cantidad fija que la ley deja restar a todo el que trabaja por cuenta ajena.",
  CUOTAS_SINDICALES:
    "Las cuotas que pagas a un sindicato. Se restan del sueldo.",
  MOVILIDAD:
    "Lo que se suma a los otros gastos por aceptar un empleo en otro municipio.",
  DISCAPACIDAD:
    "Lo que se suma a los otros gastos por trabajar con discapacidad.",
  REDUCCION:
    "Una rebaja para los sueldos bajos. Desaparece a partir de cierto rendimiento.",
  RENDIMIENTO_TRABAJO:
    "El sueldo después de gastos y reducción, el [[rendimiento|rendimiento neto]] del trabajo.",
  INGRESOS: "Lo que factura la actividad en el año.",
  GASTOS: "Los gastos de la actividad que la ley deja restar.",
  CUOTAS_RETA:
    "Lo que pagas como autónomo a la Seguridad Social. Se resta como gasto.",
  DIFICIL_JUSTIFICACION:
    "Un porcentaje fijo por gastos que no se pueden justificar uno a uno, en [[estimacion|estimación directa simplificada]].",
  RENDIMIENTO_NETO: "Ingresos menos gastos de la actividad.",
  RENDIMIENTO_ACTIVIDAD:
    "El beneficio de la actividad después de sus reducciones.",
  INGRESOS_ALQUILER: "Lo que cobras de alquiler en el año.",
  GASTOS_ALQUILER: "Los gastos del inmueble alquilado que la ley deja restar.",
  OTRAS_RENTAS: "Las rentas generales distintas del trabajo y de la actividad.",
  BASE_IMPONIBLE: "La suma de tus rentas generales.",
  APORTACIONES: "Lo que aportas al plan de pensiones en el año.",
  REDUCCION_PLAN:
    "Lo que el plan de pensiones resta de la base, hasta su límite.",
  BASE_LIQUIDABLE:
    "La [[base|base liquidable]] general, sobre la que se aplica la [[escala|escala]].",
  INTERESES: "Intereses de cuentas y depósitos.",
  DIVIDENDOS: "Dividendos de acciones y fondos.",
  BASE_AHORRO:
    "La [[ahorro|base del ahorro]], que tributa con su propia escala.",
  HIJOS:
    "Hijos que conviven contigo todo el año. Cada uno aumenta el mínimo. Los que añade la hoja, pasados los del caso, tienen 3 años (6 el primero si el caso no trae ninguno) y comparten el mínimo con el otro progenitor.",
  MINIMO:
    "El [[minimo|mínimo personal y familiar]] estatal, la renta que no paga impuesto.",
  MINIMO_AUTONOMICO:
    "El mínimo que fija tu comunidad para su parte del impuesto.",
  MINIMO_EN_BASE: "La parte del mínimo estatal que cabe en la base general.",
  MINIMO_EN_BASE_AUTONOMICA:
    "La parte del mínimo autonómico que cabe en la base general.",
  GRAVAMEN_BASE: "La [[escala|escala]] estatal aplicada a la base liquidable.",
  GRAVAMEN_AHORRO:
    "La escala del ahorro estatal aplicada a la base del ahorro.",
  GRAVAMEN_MINIMO:
    "La misma escala aplicada al mínimo. Se resta: por eso el mínimo no paga.",
  GRAVAMEN_BASE_AUTONOMICA:
    "La escala de tu comunidad aplicada a la base liquidable.",
  GRAVAMEN_AHORRO_AUTONOMICA:
    "La escala del ahorro autonómica aplicada a la base del ahorro.",
  GRAVAMEN_MINIMO_AUTONOMICA:
    "La escala de tu comunidad aplicada a su mínimo. Se resta.",
  CUOTA_ESTATAL:
    "La mitad del impuesto que fija el Estado, la [[cuota|cuota íntegra]] estatal.",
  CUOTA_AUTONOMICA:
    "La parte del impuesto que fija tu comunidad, la [[cuota|cuota íntegra]] autonómica.",
  DEDUCCIONES_ESTATALES:
    "Las [[deducciones|deducciones]] estatales que se aplican con los datos del caso.",
  DEDUCCIONES_AUTONOMICAS:
    "Las [[deducciones|deducciones]] de tu comunidad que se aplican con los datos del caso.",
  DEDUCCION_TRABAJO:
    "La [[deducciones|deducción]] para sueldos bajos sin apenas otras rentas.",
  CUOTA_RESULTANTE:
    "El IRPF del año, después del mínimo y de las deducciones, la [[resultante|cuota resultante]].",
  RETENCIONES:
    "Lo que tu empresa ya ha adelantado a Hacienda, las [[retenciones|retenciones]] del trabajo.",
  PAGOS_A_CUENTA: "Todo lo que ya has adelantado a Hacienda durante el año.",
  RESULTADO:
    "La cuota resultante menos lo adelantado, el [[resultado|resultado]] de la declaración.",
}

export const DESCRIPCIONES_DERIVADAS: Readonly<
  Record<IdDerivada, { titulo: string; simbolo: string; texto: string }>
> = {
  efectivo: {
    titulo: "Tipo efectivo",
    simbolo: "TIPO_EFECTIVO",
    texto:
      "Qué parte de tus ingresos se va en IRPF, el [[efectivo|tipo efectivo]].",
  },
  marginal: {
    titulo: "Tipo marginal",
    simbolo: "TIPO_MARGINAL",
    texto:
      "Qué parte del siguiente euro de sueldo se queda el IRPF, el [[marginal|tipo marginal]].",
  },
  neto: {
    titulo: "Neto anual",
    simbolo: "NETO_ANUAL",
    texto: "Lo que te queda en el año, el [[neto|neto anual]].",
  },
}

/** Título de cada error del motor. */
export const TITULOS_MOTIVO: Readonly<Record<string, string>> = {
  ReglaPendienteCorte1: "El motor aún no tiene esta regla",
  ReglaPendienteCorte2: "El motor aún no tiene esta regla",
  LiquidacionCorte1NoDeterminada:
    "La ley no fija un único importe con estos datos",
  LiquidacionCorte2NoDeterminada:
    "La ley no fija un único importe con estos datos",
  DeduccionTrabajoNoDeterminada:
    "La ley no fija un único importe con estos datos",
  SinCobertura: "El catálogo normativo no cubre este supuesto",
  CatalogoInvalido: "El catálogo normativo no se pudo cargar",
  EntradaCuotaDiferencialInvalida: "Un dato de los pagos a cuenta no es válido",
  SupuestoCuotaDiferencialNoSoportado: "El motor aún no liquida este supuesto",
  PagoSinCasillaConActividad:
    "Estas retenciones no tienen sitio junto a una actividad de la hoja",
  ErrorEntradaCli: "El JSON no es un caso que el motor entienda",
  ErrorParseoDeclaracionExterna: "La declaración no se puede contrastar",
  FalloInterno: "El motor falló al calcular",
}

export const tituloMotivo = (codigo: string) =>
  TITULOS_MOTIVO[codigo] ?? "El motor no liquida este caso"

/** Norma y precepto de una cita, sin los separadores que la interfaz no usa. */
export const normaDeCita = (cita: ReferenciaLegalBoe) =>
  textoDelMotor(cita.tituloNorma.replace(/\.$/, ""))
/**
 * El precepto sin la norma delante: al citar el modelo de un ejercicio el
 * motor la repite («Orden X · Modelo 100 (2025)»), y la interfaz ya la
 * escribe antes del precepto.
 */
export const preceptoDeCita = (cita: ReferenciaLegalBoe) => {
  const precepto = textoDelMotor(cita.precepto)
  const norma = [normaDeCita(cita), normaCortaDeCita(cita)].find((n) =>
    precepto.startsWith(`${n}, `)
  )
  return norma === undefined ? precepto : precepto.slice(norma.length + 2)
}

/** Rango, número y fecha con los que se cita una norma: «Ley 35/2006, de 28 de noviembre». */
const CITA_CORTA =
  /^(.+?\d+\/\d{4},? de \d{1,2} de [a-záéíóú]+(?: de \d{4})?)(?=[,.\s]|$)/

/**
 * Cómo se cita la norma en el texto: rango, número y fecha. El título
 * oficial entero, que en las órdenes ministeriales pasa de las cincuenta
 * palabras, queda en la hoja del BOE (`normaDeCita`).
 */
export const normaCortaDeCita = (cita: ReferenciaLegalBoe) => {
  const completa = normaDeCita(cita)
  return CITA_CORTA.exec(completa)?.[1] ?? completa
}

/** Una fecha del motor en su notación de máquina: «2024-02-07». */
const FECHA_DEL_MOTOR = /\b(\d{4})-(\d{2})-(\d{2})\b/g
const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
]

/** La residencia del motor entre paréntesis, en su clave: «(castilla-la-mancha)». */
const RESIDENCIA_DEL_MOTOR = /\(([a-z]+(?:-[a-z]+)*)\)/g

/** Un importe del motor en su notación de máquina: «1500.00 €», «-12.40 EUR». */
const IMPORTE_DEL_MOTOR = /(-?)(\d+)\.(\d{2})(\s?)(€|EUR\b)/g

/**
 * Texto del motor sin los separadores que la interfaz no usa y con sus
 * importes escritos como los escribe la hoja.
 */
export const textoDelMotor = (texto: string) =>
  texto
    .replace(/\s+·\s+/g, ", ")
    .replace(/;\s*/g, ", ")
    .replace(FECHA_DEL_MOTOR, (_, anio: string, mes: string, dia: string) =>
      MESES[Number(mes) - 1] === undefined
        ? `${anio}-${mes}-${dia}`
        : `${Number(dia)} de ${MESES[Number(mes) - 1]} de ${anio}`
    )
    .replace(RESIDENCIA_DEL_MOTOR, (entera, id: string) =>
      id in COMUNIDADES ? `(${COMUNIDADES[id as Residencia]})` : entera
    )
    .replace(
      IMPORTE_DEL_MOTOR,
      (_, signo: string, euros: string, cent: string) =>
        conEuro(formatearEuros(BigInt(`${signo}${euros}${cent}`)))
    )
