// Pagos fraccionados (arts. 109–110 RIRPF) y retenciones sobre rendimientos
// profesionales (art. 101.5 LIRPF, art. 95 RIRPF).
import { enBloqueConsolidado, leer, pendiente } from "./construir-evidencia"
import { LIRPF, RIRPF } from "./ediciones"
import type { EvidenciaBoe } from "./evidencia"
import type { ParametroNormativo } from "./parametro"

export const RIRPF_A109_DISPENSA = enBloqueConsolidado({
  id: "rirpf.a109.2007.apartado-2",
  cita: "RIRPF art. 109.2",
  edicion: RIRPF,
  bloque: "a109",
  redaccion: "BOE-A-2007-6820",
  fechaVigencia: "2007-04-01",
  literal:
    "Los contribuyentes que desarrollen actividades profesionales no estarán obligados a efectuar pago fraccionado en relación con las mismas si, en el año natural anterior, al menos el 70 por ciento de los ingresos de la actividad fueron objeto de retención o ingreso a cuenta.",
})

export const RIRPF_A109_INICIO = enBloqueConsolidado({
  id: "rirpf.a109.2007.apartado-5",
  cita: "RIRPF art. 109.5",
  edicion: RIRPF,
  bloque: "a109",
  redaccion: "BOE-A-2007-6820",
  fechaVigencia: "2007-04-01",
  literal:
    "en caso de inicio de la actividad se tendrá en cuenta el porcentaje de ingresos que hayan sido objeto de retención o ingreso a cuenta durante el período a que se refiere el pago fraccionado.",
})

const a110 = (
  id: string,
  cita: string,
  literal: string,
  fila: number | null = null
) =>
  enBloqueConsolidado({
    id,
    cita,
    edicion: RIRPF,
    bloque: "a110",
    redaccion: "BOE-A-2014-12730",
    fechaVigencia: "2015-01-01",
    literal,
    tabla: fila === null ? null : 1,
    fila,
  })

export const RIRPF_A110_PORCENTAJE = a110(
  "rirpf.a110.2015.apartado-1-a",
  "RIRPF art. 110.1.a) (RD 1003/2014)",
  "a) Por las actividades que estuvieran en el método de estimación directa, en cualquiera de sus modalidades, el 20 por ciento del rendimiento neto correspondiente al período de tiempo transcurrido desde el primer día del año hasta el último día del trimestre a que se refiere el pago fraccionado."
)

export const RIRPF_A110_PAGOS_ANTERIORES = a110(
  "rirpf.a110.2015.apartado-1-a-pagos-anteriores",
  "RIRPF art. 110.1.a), párrafo segundo (RD 1003/2014)",
  "se deducirán los pagos fraccionados que, en relación con estas actividades, habría correspondido ingresar en los trimestres anteriores del mismo año si no se hubiera aplicado lo dispuesto en la letra c) del apartado 3 de este artículo."
)

export const RIRPF_A110_RETENCIONES = a110(
  "rirpf.a110.2015.apartado-3-a",
  "RIRPF art. 110.3.a).1.º (RD 1003/2014)",
  "a) Las retenciones practicadas y los ingresos a cuenta efectuados correspondientes al período de tiempo transcurrido desde el primer día del año hasta el último día del trimestre al que se refiere el pago fraccionado, cuando se trate de: 1.º Actividades profesionales que determinen su rendimiento neto por el método de estimación directa, en cualquiera de sus modalidades."
)

export const RIRPF_A110_MINORACION = a110(
  "rirpf.a110.2015.apartado-3-c",
  "RIRPF art. 110.3.c) (RD 1003/2014)",
  "c) Cuando la cuantía de los rendimientos netos de actividades económicas del ejercicio anterior sea igual o inferior a 12.000 euros, el importe que resulte del siguiente cuadro:"
)

export const RIRPF_A110_MINORACION_ARRASTRE = a110(
  "rirpf.a110.2015.apartado-3-c-arrastre",
  "RIRPF art. 110.3.c), párrafo final (RD 1003/2014)",
  "la diferencia podrá deducirse en cualquiera de los siguientes pagos fraccionados correspondientes al mismo período impositivo cuyo importe positivo lo permita y hasta el límite máximo de dicho importe."
)

const FILAS_MINORACION = [
  a110(
    "rirpf.a110.2015.cuadro.fila-1",
    "RIRPF art. 110.3.c), cuadro, fila 1",
    "Igual o inferior a 9.000 | 100",
    1
  ),
  a110(
    "rirpf.a110.2015.cuadro.fila-2",
    "RIRPF art. 110.3.c), cuadro, fila 2",
    "Entre 9.000,01 y 10.000 | 75",
    2
  ),
  a110(
    "rirpf.a110.2015.cuadro.fila-3",
    "RIRPF art. 110.3.c), cuadro, fila 3",
    "Entre 10.000,01 y 11.000 | 50",
    3
  ),
  a110(
    "rirpf.a110.2015.cuadro.fila-4",
    "RIRPF art. 110.3.c), cuadro, fila 4",
    "Entre 11.000,01 y 12.000 | 25",
    4
  ),
] as const

const V110 =
  "RD 1003/2014 con efectos desde el 1-1-2015; el RD 1461/2018 solo modifica el apartado 2 y el RDL 43/2026 cambia el artículo con efectos desde el 1-1-2027."

const p = (
  id: string,
  unidad: ParametroNormativo["unidad"],
  valor: string,
  lecturas: ParametroNormativo["lecturas"],
  fundamentoVigencia = V110
): ParametroNormativo => ({
  id,
  unidad,
  valor,
  desde: 2015,
  hasta: 2026,
  operacion: "lectura",
  lecturas,
  provisional: true,
  fundamentoVigencia,
})

export const MODELO_130 = {
  porcentaje: p("pago-fraccionado.porcentaje-ed", "porcentaje", "20", [
    leer(RIRPF_A110_PORCENTAJE, "20"),
  ]),
  dispensaRetencion: p(
    "pago-fraccionado.dispensa-retencion",
    "porcentaje",
    "70",
    [leer(RIRPF_A109_DISPENSA, "70")],
    "Redacción original del art. 109; su primera modificación tiene efectos desde el 1-1-2027 (RDL 43/2026)."
  ),
  umbralMinoracion: p("pago-fraccionado.minoracion.umbral", "euros", "12000", [
    leer(RIRPF_A110_MINORACION, "12.000"),
  ]),
  // Cuadro del art. 110.3.c): hasta (incluido) → minoración por trimestre.
  cuadroMinoracion: [
    {
      hasta: p("pago-fraccionado.minoracion.fila-1.hasta", "euros", "9000", [
        leer(FILAS_MINORACION[0], "9.000", 0),
      ]),
      importe: p("pago-fraccionado.minoracion.fila-1.importe", "euros", "100", [
        leer(FILAS_MINORACION[0], "100", 1),
      ]),
    },
    {
      hasta: p("pago-fraccionado.minoracion.fila-2.hasta", "euros", "10000", [
        leer(FILAS_MINORACION[1], "10.000", 0),
      ]),
      importe: p("pago-fraccionado.minoracion.fila-2.importe", "euros", "75", [
        leer(FILAS_MINORACION[1], "75", 1),
      ]),
    },
    {
      hasta: p("pago-fraccionado.minoracion.fila-3.hasta", "euros", "11000", [
        leer(FILAS_MINORACION[2], "11.000", 0),
      ]),
      importe: p("pago-fraccionado.minoracion.fila-3.importe", "euros", "50", [
        leer(FILAS_MINORACION[2], "50", 1),
      ]),
    },
    {
      hasta: p("pago-fraccionado.minoracion.fila-4.hasta", "euros", "12000", [
        leer(FILAS_MINORACION[3], "12.000", 0),
      ]),
      importe: p("pago-fraccionado.minoracion.fila-4.importe", "euros", "25", [
        leer(FILAS_MINORACION[3], "25", 1),
      ]),
    },
  ],
} as const

// ---------------------------------------------------------------------------
// Retenciones sobre rendimientos de actividades profesionales.

export const LIRPF_A101_2015 = enBloqueConsolidado({
  id: "lirpf.a101.2015-07.apartado-5-a",
  cita: "LIRPF art. 101.5.a) (redacción de 12-07-2015)",
  edicion: LIRPF,
  bloque: "a101",
  redaccion: "BOE-A-2015-7765",
  fechaVigencia: "2015-07-12",
  literal:
    "a) El 15 por ciento, en el caso de los rendimientos de actividades profesionales establecidos en vía reglamentaria. No obstante, se aplicará el porcentaje del 7 por ciento sobre los rendimientos de actividades profesionales que se establezcan reglamentariamente.",
})

export const RIRPF_A95_2015 = enBloqueConsolidado({
  id: "rirpf.a95.2015-07.apartado-1",
  cita: "RIRPF art. 95.1 (RD 633/2015)",
  edicion: RIRPF,
  bloque: "a95",
  redaccion: "BOE-A-2015-7770",
  fechaVigencia: "2015-07-12",
  literal:
    "se aplicará el tipo de retención del 15 por ciento sobre los ingresos íntegros satisfechos. No obstante lo dispuesto en el párrafo anterior, en el caso de contribuyentes que inicien el ejercicio de actividades profesionales, el tipo de retención será del 7 por ciento en el período impositivo de inicio de actividades y en los dos siguientes",
})

export const RIRPF_A95_2023 = enBloqueConsolidado({
  id: "rirpf.a95.2023.apartado-1",
  cita: "RIRPF art. 95.1 (redacción de 26-01-2023)",
  edicion: RIRPF,
  bloque: "a95",
  redaccion: "BOE-A-2023-2023",
  fechaVigencia: "2023-01-26",
  literal:
    "se aplicará el tipo de retención del 15 por ciento sobre los ingresos íntegros satisfechos. No obstante lo dispuesto en el párrafo anterior, en el caso de contribuyentes que inicien el ejercicio de actividades profesionales, el tipo de retención será del 7 por ciento en el período impositivo de inicio de actividades y en los dos siguientes",
})

export const LIRPF_A99_OBLIGADOS = enBloqueConsolidado({
  id: "lirpf.a99.2016.apartado-2",
  cita: "LIRPF art. 99.2 (redacción de 1-1-2016)",
  edicion: LIRPF,
  bloque: "a99",
  redaccion: "BOE-A-2015-7897",
  fechaVigencia: "2016-01-01",
  literal:
    "2. Las entidades y las personas jurídicas, incluidas las entidades en atribución de rentas, que satisfagan o abonen rentas sujetas a este impuesto, estarán obligadas a practicar retención e ingreso a cuenta, en concepto de pago a cuenta del Impuesto sobre la Renta de las Personas Físicas correspondiente al perceptor, en la cantidad que se determine reglamentariamente y a ingresar su importe en el Tesoro en los casos y en la forma que se establezcan. Estarán sujetos a las mismas obligaciones los contribuyentes por este impuesto que ejerzan actividades económicas respecto a las rentas que satisfagan o abonen en el ejercicio de dichas actividades",
})

const VRET =
  "Tipos del 15 % y del 7 % desde el 12-07-2015 (redacción BOE-A-2015-7765 de la LIRPF y RD 633/2015); el art. 95.1 conserva ambos en la redacción de 2023. Los pagos anteriores al 12-07-2015 no están modelados."

const pr = (
  id: string,
  valor: string,
  desde: ParametroNormativo["desde"],
  lecturas: ParametroNormativo["lecturas"]
): ParametroNormativo => ({
  id,
  unidad: "porcentaje",
  valor,
  desde,
  hasta: 2026,
  operacion: "lectura",
  lecturas,
  provisional: true,
  fundamentoVigencia: VRET,
})

// Primer día con los tipos vigentes del 15 % y 7 %.
export const INICIO_TIPOS_RETENCION_VIGENTES = "2015-07-12"

export const RETENCION_PROFESIONAL = {
  general: pr("retencion.profesional.general", "15", 2015, [
    leer(LIRPF_A101_2015, "15"),
    leer(RIRPF_A95_2015, "15"),
    leer(RIRPF_A95_2023, "15"),
  ]),
  inicio: pr("retencion.profesional.inicio", "7", 2015, [
    leer(LIRPF_A101_2015, "7"),
    leer(RIRPF_A95_2015, "7"),
    leer(RIRPF_A95_2023, "7"),
  ]),
} as const

export const EVIDENCIAS_PAGOS_A_CUENTA: ReadonlyArray<EvidenciaBoe> = [
  RIRPF_A109_DISPENSA,
  RIRPF_A109_INICIO,
  RIRPF_A110_PORCENTAJE,
  RIRPF_A110_PAGOS_ANTERIORES,
  RIRPF_A110_RETENCIONES,
  RIRPF_A110_MINORACION,
  RIRPF_A110_MINORACION_ARRASTRE,
  ...FILAS_MINORACION,
  LIRPF_A101_2015,
  RIRPF_A95_2015,
  RIRPF_A95_2023,
  LIRPF_A99_OBLIGADOS,
]

export const PARAMETROS_PAGOS_A_CUENTA: ReadonlyArray<ParametroNormativo> = [
  MODELO_130.porcentaje,
  MODELO_130.dispensaRetencion,
  MODELO_130.umbralMinoracion,
  ...MODELO_130.cuadroMinoracion.flatMap((fila) => [fila.hasta, fila.importe]),
  RETENCION_PROFESIONAL.general,
  RETENCION_PROFESIONAL.inicio,
]

export const REDONDEO_PAGO_FRACCIONADO = pendiente({
  id: "pendiente.pago-fraccionado.redondeo",
  cita: "Orden de aprobación del modelo 130 (casillas en euros con dos decimales)",
  motivo:
    "El pago se redondea al céntimo, mitad hacia arriba; la orden del modelo no está en la custodia.",
})

export const DISPENSA_INICIO_PERIODO = pendiente({
  id: "pendiente.pago-fraccionado.dispensa-inicio-periodo",
  cita: "RIRPF art. 109.2, párrafo segundo («durante el período a que se refiere el pago fraccionado»); instrucciones del modelo 130, apartado I; consulta vinculante V1388-22",
  motivo:
    "En el año de inicio el 70 % se mide en los ingresos del propio trimestre (incremento entre acumulados), no en el acumulado desde el 1 de enero; el importe sí es acumulado. Lo precisan las instrucciones de la AEAT, que no están en la custodia.",
})

export const MINORACION_SIN_ACTIVIDAD_ANTERIOR = pendiente({
  id: "pendiente.pago-fraccionado.minoracion-sin-actividad-anterior",
  cita: "RIRPF art. 110.3.c); instrucciones del modelo 130, casilla 13",
  motivo:
    "Sin actividad económica en el ejercicio anterior, su rendimiento neto se toma como cero y corresponde la minoración de 100 euros por trimestre obligado. Lo indican las instrucciones de la AEAT, que no están en la custodia.",
})

export const RESULTADO_NEGATIVO_SIN_DEVOLUCION = pendiente({
  id: "pendiente.pago-fraccionado.resultado-negativo",
  cita: "RIRPF art. 110.1 (importe «a ingresar»)",
  motivo:
    "Un resultado negativo no genera devolución en el pago fraccionado: el importe a ingresar es 0. Lo recogen las instrucciones del modelo 130, que no están en la custodia.",
})

export const REDUCCION_IRREGULARES_PAGO_FRACCIONADO = pendiente({
  id: "pendiente.pago-fraccionado.reduccion-irregulares",
  cita: "RIRPF art. 110.1.a) («rendimiento neto»); LIRPF art. 32.1; instrucciones del modelo 130, casilla 03",
  motivo:
    "Los rendimientos netos del art. 32.1 LIRPF «se computarán a efectos del pago fraccionado previa aplicación de la reducción establecida en el citado artículo»: el 20 % se aplica al rendimiento acumulado menos esa reducción. Lo dicen las instrucciones de la AEAT, que no están en la custodia.",
})

export const RIRPF_A110_HISTORICO_2012_2014 = pendiente({
  id: "pendiente.pago-fraccionado.historico-2012-2014",
  cita: "RIRPF art. 110.3.c) (redacción RD 2004/2009) y LIRPF art. 80 bis (2012-2014)",
  motivo:
    "La minoración trimestral del modelo 130 en 2012-2014 (cuadro 100/75/50/25 € hasta 12.000 € de rendimientos del ejercicio anterior) procede del RD 2004/2009; el bloque consolidado previo a 2015 no está en la custodia local.",
})

export const RETENCION_PROFESIONAL_HISTORICA_2012_2015 = pendiente({
  id: "pendiente.retencion-profesional.historico-2012-2015",
  cita: "LIRPF art. 101.5 original (15 % / 7 %), RDL 20/2012 DA 35.ª (21 % / 9 %), RDL 8/2014 (15 % < 15.000 €) y Ley 26/2014 DT 31.ª (19 % / 9 %)",
  motivo:
    "Los tipos históricos de retención profesional anteriores al 12-07-2015 proceden de las redacciones transitorias publicadas en el BOE, pendientes de incorporar sus XML históricos a la custodia local.",
})

export const FUNDAMENTOS_PENDIENTES_PAGOS_A_CUENTA = [
  REDONDEO_PAGO_FRACCIONADO,
  DISPENSA_INICIO_PERIODO,
  MINORACION_SIN_ACTIVIDAD_ANTERIOR,
  RESULTADO_NEGATIVO_SIN_DEVOLUCION,
  REDUCCION_IRREGULARES_PAGO_FRACCIONADO,
  RIRPF_A110_HISTORICO_2012_2014,
  RETENCION_PROFESIONAL_HISTORICA_2012_2015,
]
