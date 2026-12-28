// Parámetros normativos de la estimación objetiva (módulos, art. 31 y DT 32.ª
// LIRPF; Orden HAC/1347/2024 para 2025 y Orden HAC/1425/2025 para 2026) y del
// modelo 131 (art. 110.1.b, 110.1.c y 110.3.b RIRPF).
import {
  enBloqueConsolidado,
  enPublicacion,
  leer,
  pendiente,
} from "./construir-evidencia"
import {
  LIRPF_DT32,
  ORDEN_MODULOS_2025,
  ORDEN_MODULOS_2026,
  RIRPF,
} from "./ediciones"
import type { EvidenciaBoe } from "./evidencia"
import type { ParametroNormativo } from "./parametro"

export type EjercicioModulos = 2025 | 2026

const orden = (ejercicio: EjercicioModulos) =>
  ejercicio === 2025 ? ORDEN_MODULOS_2025 : ORDEN_MODULOS_2026

const citaOrden = (ejercicio: EjercicioModulos) =>
  ejercicio === 2025 ? "Orden HAC/1347/2024" : "Orden HAC/1425/2025"

// Secciones de los anexos en el XML de cada orden (`SEPARADOR_ENCABEZADOS`).
// La de 2026 marca la parte del IRPF del anexo II con un rótulo en mayúsculas
// que no la cierra, así que se acota hasta el rótulo del IVA.
const SIGNOS_IRPF =
  "Signos, índices o módulos del método de estimación objetiva del Impuesto sobre la Renta de las Personas Físicas"
const INSTRUCCIONES_IRPF =
  "Instrucciones para la aplicación de los signos, índices o módulos en el Impuesto sobre la Renta de las Personas Físicas"
const anexoI = (seccion: string) => `ANEXO I › ${seccion}`
const anexoIISignos = (ejercicio: EjercicioModulos) =>
  ejercicio === 2025
    ? `ANEXO II › ${SIGNOS_IRPF}`
    : "ANEXO II › SIGNOS, ÍNDICES O MÓDULOS DEL MÉTODO DE ESTIMACIÓN OBJETIVA DEL IMPUESTO SOBRE LA RENTA DE LAS PERSONAS FÍSICAS … Índices y módulos del régimen especial simplificado del Impuesto sobre el Valor Añadido"
const ANEXO_II_INSTRUCCIONES = `ANEXO II › ${INSTRUCCIONES_IRPF}`
const FASE_3 = `${anexoI(INSTRUCCIONES_IRPF)} › 2.3 Fase 3: Rendimiento neto de módulos.`

const vigenciaOrden = (ejercicio: EjercicioModulos) =>
  ejercicio === 2025
    ? "Orden HAC/1347/2024, aplicable al período impositivo 2025."
    : "Orden HAC/1425/2025, aplicable al período impositivo 2026 (provisional hasta devengo)."

// ---------------------------------------------------------------------------
// Magnitudes excluyentes (LIRPF DT 32.ª + art. 3 de las órdenes de módulos).

export const LIRPF_DT32_INGRESOS = enBloqueConsolidado({
  id: "lirpf.dt32.2026.ingresos-y-facturas",
  cita: "LIRPF DT 32.ª (redacción RDL 43/2026)",
  edicion: LIRPF_DT32,
  bloque: "dttrigesimasegunda",
  redaccion: "BOE-A-2026-24701",
  fechaVigencia: "2026-11-26",
  literal:
    "Para los ejercicios 2016 a 2027, ambos inclusive, las magnitudes de 150.000 y 75.000 euros a que se refiere el apartado a’) de la letra b) de la norma 3.ª del apartado 1 del artículo 31 de esta Ley, quedan fijadas en 250.000 y 125.000 euros, respectivamente.",
})

export const LIRPF_DT32_COMPRAS = enBloqueConsolidado({
  id: "lirpf.dt32.2026.compras",
  cita: "LIRPF DT 32.ª, párrafo segundo (redacción RDL 43/2026)",
  edicion: LIRPF_DT32,
  bloque: "dttrigesimasegunda",
  redaccion: "BOE-A-2026-24701",
  fechaVigencia: "2026-11-26",
  literal:
    "Asimismo, para dichos ejercicios, la magnitud de 150.000 euros a que se refiere la letra c) de la norma 3.ª del apartado 1 del artículo 31 de esta Ley, queda fijada en 250.000 euros.",
})

export const ORDEN_A3_AGRICOLA = (ejercicio: EjercicioModulos) =>
  enPublicacion({
    id: `orden-modulos.${ejercicio}.a3.agricola`,
    cita: `${citaOrden(ejercicio)}, art. 3.1.b)`,
    edicion: orden(ejercicio),
    encabezado: "Artículo 3. Magnitudes excluyentes.",
    literal:
      "250.000 euros anuales de volumen de ingresos en las siguientes actividades:",
  })

export const ORDEN_A3_EXCLUSION_721_2 = (ejercicio: EjercicioModulos) =>
  enPublicacion({
    id: `orden-modulos.${ejercicio}.a3.especifica-721-2`,
    cita: `${citaOrden(ejercicio)}, art. 3.1.d) (autotaxis 721.2)`,
    edicion: orden(ejercicio),
    encabezado: "Artículo 3. Magnitudes excluyentes.",
    literal: "Transporte por autotaxis. | 3 vehículos cualquier día del año.",
    tabla: 1,
    fila: 59,
  })

export const ORDEN_A3_EXCLUSION_673_2 = (ejercicio: EjercicioModulos) =>
  enPublicacion({
    id: `orden-modulos.${ejercicio}.a3.especifica-673-2`,
    cita: `${citaOrden(ejercicio)}, art. 3.1.d) (otros cafés y bares 673.2)`,
    edicion: orden(ejercicio),
    encabezado: "Artículo 3. Magnitudes excluyentes.",
    literal: "Otros cafés y bares. | 8 personas empleadas.",
    tabla: 1,
    fila: 46,
  })

export const ORDEN_DA1_REDUCCION = (ejercicio: EjercicioModulos) =>
  enPublicacion({
    id: `orden-modulos.${ejercicio}.da1.reduccion`,
    cita: `${citaOrden(ejercicio)}, DA 1.ª.1`,
    edicion: orden(ejercicio),
    encabezado: `Disposición adicional primera. Reducción en ${ejercicio}`,
    literal: `1. Los contribuyentes que determinen el rendimiento neto de sus actividades económicas por el método de estimación objetiva, podrán reducir el rendimiento neto de módulos obtenido en ${ejercicio} en un 5 por ciento.`,
  })

const param = (
  id: string,
  unidad: ParametroNormativo["unidad"],
  valor: string,
  desde: ParametroNormativo["desde"],
  hasta: ParametroNormativo["hasta"],
  lecturas: ParametroNormativo["lecturas"],
  fundamentoVigencia: string
): ParametroNormativo => ({
  id,
  unidad,
  valor,
  desde,
  hasta,
  operacion: "lectura",
  lecturas,
  provisional: hasta === 2026,
  fundamentoVigencia,
})

const EVIDENCIAS_ORDEN_2025 = {
  agricolaLimite: ORDEN_A3_AGRICOLA(2025),
  limite721_2: ORDEN_A3_EXCLUSION_721_2(2025),
  limite673_2: ORDEN_A3_EXCLUSION_673_2(2025),
  da1: ORDEN_DA1_REDUCCION(2025),
}

const EVIDENCIAS_ORDEN_2026 = {
  agricolaLimite: ORDEN_A3_AGRICOLA(2026),
  limite721_2: ORDEN_A3_EXCLUSION_721_2(2026),
  limite673_2: ORDEN_A3_EXCLUSION_673_2(2026),
  da1: ORDEN_DA1_REDUCCION(2026),
}

export const LIMITES_EXCLUSION_MODULOS = {
  ingresosGeneral: param(
    "modulos.exclusion.ingresos-general",
    "euros",
    "250000",
    2016,
    2026,
    [leer(LIRPF_DT32_INGRESOS, "250.000")],
    "DT 32.ª LIRPF (redacción RDL 43/2026): prorroga el límite de 250.000 € de 2016 a 2027."
  ),
  facturasEmpresarios: param(
    "modulos.exclusion.facturas-empresarios",
    "euros",
    "125000",
    2016,
    2026,
    [leer(LIRPF_DT32_INGRESOS, "125.000")],
    "DT 32.ª LIRPF (redacción RDL 43/2026): prorroga el límite de 125.000 € de 2016 a 2027."
  ),
  comprasGeneral: param(
    "modulos.exclusion.compras-general",
    "euros",
    "250000",
    2016,
    2026,
    [leer(LIRPF_DT32_COMPRAS, "250.000")],
    "DT 32.ª LIRPF (redacción RDL 43/2026): prorroga el límite de compras de 250.000 € de 2016 a 2027."
  ),
  ingresosAgricola: {
    2025: param(
      "modulos.exclusion.ingresos-agricola.2025",
      "euros",
      "250000",
      2025,
      2025,
      [leer(EVIDENCIAS_ORDEN_2025.agricolaLimite, "250.000")],
      vigenciaOrden(2025)
    ),
    2026: param(
      "modulos.exclusion.ingresos-agricola.2026",
      "euros",
      "250000",
      2026,
      2026,
      [leer(EVIDENCIAS_ORDEN_2026.agricolaLimite, "250.000")],
      vigenciaOrden(2026)
    ),
  },
  vehiculos721_2: {
    2025: param(
      "modulos.exclusion.vehiculos-721-2.2025",
      "coeficiente",
      "3",
      2025,
      2025,
      [leer(EVIDENCIAS_ORDEN_2025.limite721_2, "3")],
      vigenciaOrden(2025)
    ),
    2026: param(
      "modulos.exclusion.vehiculos-721-2.2026",
      "coeficiente",
      "3",
      2026,
      2026,
      [leer(EVIDENCIAS_ORDEN_2026.limite721_2, "3")],
      vigenciaOrden(2026)
    ),
  },
  personas673_2: {
    2025: param(
      "modulos.exclusion.personas-673-2.2025",
      "coeficiente",
      "8",
      2025,
      2025,
      [leer(EVIDENCIAS_ORDEN_2025.limite673_2, "8")],
      vigenciaOrden(2025)
    ),
    2026: param(
      "modulos.exclusion.personas-673-2.2026",
      "coeficiente",
      "8",
      2026,
      2026,
      [leer(EVIDENCIAS_ORDEN_2026.limite673_2, "8")],
      vigenciaOrden(2026)
    ),
  },
} as const

export const REDUCCION_GENERAL_MODULOS: Readonly<
  Record<EjercicioModulos, ParametroNormativo>
> = {
  2025: param(
    "modulos.reduccion-general.2025",
    "porcentaje",
    "5",
    2025,
    2025,
    [leer(EVIDENCIAS_ORDEN_2025.da1, "5")],
    vigenciaOrden(2025)
  ),
  2026: param(
    "modulos.reduccion-general.2026",
    "porcentaje",
    "5",
    2026,
    2026,
    [leer(EVIDENCIAS_ORDEN_2026.da1, "5")],
    vigenciaOrden(2026)
  ),
}

// ---------------------------------------------------------------------------
// Anexo II: módulos unitarios y correctores (721.2 autotaxis y 673.2 bares).

const moduloAnexoII = (
  ejercicio: EjercicioModulos,
  epigrafe: "721.2" | "673.2",
  clave: string,
  fila: number,
  literal: string,
  cifra: string,
  valor: string
) => {
  const ev = enPublicacion({
    id: `orden-modulos.${ejercicio}.anexo2.${epigrafe}.${clave}`,
    cita: `${citaOrden(ejercicio)}, Anexo II, epígrafe ${epigrafe}`,
    edicion: orden(ejercicio),
    encabezado: `${anexoIISignos(ejercicio)} › Epígrafe I.A.E.: ${epigrafe}`,
    literal,
    tabla: 1,
    fila,
  })
  return {
    evidencia: ev,
    parametro: param(
      `modulos.${ejercicio}.${epigrafe}.${clave}`,
      "euros",
      valor,
      ejercicio,
      ejercicio,
      [leer(ev, cifra)],
      vigenciaOrden(ejercicio)
    ),
  }
}

const construirTablasAnexoII = (ejercicio: EjercicioModulos) => ({
  "721.2": {
    personalAsalariado: moduloAnexoII(
      ejercicio,
      "721.2",
      "personal-asalariado",
      1,
      "1 | Personal asalariado | Persona. | 1.346,27",
      "1.346,27",
      "1346.27"
    ),
    personalNoAsalariado: moduloAnexoII(
      ejercicio,
      "721.2",
      "personal-no-asalariado",
      2,
      "2 | Personal no asalariado | Persona. | 7.656,89",
      "7.656,89",
      "7656.89"
    ),
    distanciaRecorrida: moduloAnexoII(
      ejercicio,
      "721.2",
      "distancia-recorrida",
      3,
      "3 | Distancia recorrida | 1.000 kilómetros | 45,08",
      "45,08",
      "45.08"
    ),
  },
  "673.2": {
    personalAsalariado: moduloAnexoII(
      ejercicio,
      "673.2",
      "personal-asalariado",
      1,
      "1 | Personal asalariado. | Persona. | 1.643,93",
      "1.643,93",
      "1643.93"
    ),
    personalNoAsalariado: moduloAnexoII(
      ejercicio,
      "673.2",
      "personal-no-asalariado",
      2,
      "2 | Personal no asalariado. | Persona. | 11.413,08",
      "11.413,08",
      "11413.08"
    ),
    potenciaElectrica: moduloAnexoII(
      ejercicio,
      "673.2",
      "potencia-electrica",
      3,
      "3 | Potencia eléctrica. | KW contratado. | 94,48",
      "94,48",
      "94.48"
    ),
    mesas: moduloAnexoII(
      ejercicio,
      "673.2",
      "mesas",
      4,
      "4 | Mesas | Mesa. | 119,67",
      "119,67",
      "119.67"
    ),
    longitudBarra: moduloAnexoII(
      ejercicio,
      "673.2",
      "longitud-barra",
      5,
      "5 | Longitud de barra. | Metro. | 163,76",
      "163,76",
      "163.76"
    ),
    maquinasTipoA: moduloAnexoII(
      ejercicio,
      "673.2",
      "maquinas-tipo-a",
      6,
      "6 | Máquinas tipo «A». | Máquina tipo «A». | 806,23",
      "806,23",
      "806.23"
    ),
    maquinasTipoB: moduloAnexoII(
      ejercicio,
      "673.2",
      "maquinas-tipo-b",
      7,
      "7 | Máquinas tipo «B». | Máquina tipo «B». | 2.947,75",
      "2.947,75",
      "2947.75"
    ),
  },
})

export const TABLAS_ANEXO_II = {
  2025: construirTablasAnexoII(2025),
  2026: construirTablasAnexoII(2026),
} as const

const indiceAnexoII = (
  ejercicio: EjercicioModulos,
  clave: string,
  apartado: string,
  fila: number | null,
  cita: string,
  literal: string,
  cifra: string,
  valor: string,
  unidad: ParametroNormativo["unidad"] = "coeficiente"
) => {
  const ev = enPublicacion({
    id: `orden-modulos.${ejercicio}.anexo2.indice.${clave}`,
    cita: `${citaOrden(ejercicio)}, Anexo II, ${cita}`,
    edicion: orden(ejercicio),
    encabezado: `${ANEXO_II_INSTRUCCIONES} › ${apartado}`,
    literal,
    tabla: fila === null ? null : 1,
    fila,
  })
  return {
    evidencia: ev,
    parametro: param(
      `modulos.${ejercicio}.indice.${clave}`,
      unidad,
      valor,
      ejercicio,
      ejercicio,
      [leer(ev, cifra)],
      vigenciaOrden(ejercicio)
    ),
  }
}

const construirIndicesAnexoII = (ejercicio: EjercicioModulos) => ({
  autotaxis: {
    "hasta-2000": indiceAnexoII(
      ejercicio,
      "autotaxis.hasta-2000",
      "a.2) Actividad de transporte por autotaxis.",
      1,
      "índice corrector especial a.2)",
      "Hasta 2.000 habitantes. | 0,75",
      "0,75",
      "0.75"
    ),
    "2001-a-10000": indiceAnexoII(
      ejercicio,
      "autotaxis.2001-a-10000",
      "a.2) Actividad de transporte por autotaxis.",
      2,
      "índice corrector especial a.2)",
      "De 2.001 hasta 10.000 habitantes. | 0,80",
      "0,80",
      "0.80"
    ),
    "10001-a-50000": indiceAnexoII(
      ejercicio,
      "autotaxis.10001-a-50000",
      "a.2) Actividad de transporte por autotaxis.",
      3,
      "índice corrector especial a.2)",
      "De 10.001 hasta 50.000 habitantes. | 0,85",
      "0,85",
      "0.85"
    ),
    "50001-a-100000": indiceAnexoII(
      ejercicio,
      "autotaxis.50001-a-100000",
      "a.2) Actividad de transporte por autotaxis.",
      4,
      "índice corrector especial a.2)",
      "De 50.001 hasta 100.000 habitantes. | 0,90",
      "0,90",
      "0.90"
    ),
    "mas-de-100000": indiceAnexoII(
      ejercicio,
      "autotaxis.mas-de-100000",
      "a.2) Actividad de transporte por autotaxis.",
      5,
      "índice corrector especial a.2)",
      "Más de 100.000 habitantes. | 1,00",
      "1,00",
      "1.00"
    ),
  },
  pequenaDimensionSinAsalariados: {
    "hasta-2000": indiceAnexoII(
      ejercicio,
      "pequena-dimension.hasta-2000",
      "b.1) Índice corrector para empresas de pequeña dimensión:",
      1,
      "índice corrector general b.1)",
      "Hasta 2.000 habitantes. | 0,70",
      "0,70",
      "0.70"
    ),
    "2001-a-5000": indiceAnexoII(
      ejercicio,
      "pequena-dimension.2001-a-5000",
      "b.1) Índice corrector para empresas de pequeña dimensión:",
      2,
      "índice corrector general b.1)",
      "De 2.001 hasta 5.000 habitantes. | 0,75",
      "0,75",
      "0.75"
    ),
    "mas-de-5000": indiceAnexoII(
      ejercicio,
      "pequena-dimension.mas-de-5000",
      "b.1) Índice corrector para empresas de pequeña dimensión:",
      3,
      "índice corrector general b.1)",
      "Más de 5.000 habitantes. | 0,80",
      "0,80",
      "0.80"
    ),
  },
  pequenaDimensionConAsalariados: indiceAnexoII(
    ejercicio,
    "pequena-dimension.hasta-2-asalariados",
    "b.1) Índice corrector para empresas de pequeña dimensión:",
    null,
    "índice corrector general b.1), hasta 2 asalariados",
    "se ejerza la actividad con personal asalariado, hasta 2 trabajadores, se aplicará el índice 0,90",
    "0,90",
    "0.90"
  ),
  excesoFactor: indiceAnexoII(
    ejercicio,
    "exceso.factor",
    "b.3) Índice corrector de exceso:",
    null,
    "índice corrector general b.3)",
    "al exceso sobre dichas cuantías se le aplicará el índice 1,30.",
    "1,30",
    "1.30"
  ),
  excesoCuantia673_2: indiceAnexoII(
    ejercicio,
    "exceso.cuantia-673-2",
    "b.3) Índice corrector de exceso:",
    46,
    "índice corrector general b.3) (673.2)",
    "Otros cafés y bares. | 19.084,78",
    "19.084,78",
    "19084.78",
    "euros"
  ),
})

export const INDICES_ANEXO_II = {
  2025: construirIndicesAnexoII(2025),
  2026: construirIndicesAnexoII(2026),
} as const

// ---------------------------------------------------------------------------
// Anexo I: actividades agrícolas y sus índices correctores.

const construirAnexoI = (ejercicio: EjercicioModulos) => {
  const cerealesGeneralEv = enPublicacion({
    id: `orden-modulos.${ejercicio}.anexo1.cereales-olivar.general`,
    cita: `${citaOrden(ejercicio)}, Anexo I (cereales, cítricos, hortícolas, olivar)`,
    edicion: orden(ejercicio),
    encabezado: `${anexoI(SIGNOS_IRPF)} › Actividad: Agrícola dedicada a la obtención de cereales`,
    literal: "Índice de rendimiento neto: 0,26.",
  })
  const cerealesTransfEv = enPublicacion({
    id: `orden-modulos.${ejercicio}.anexo1.cereales-olivar.transformacion`,
    cita: `${citaOrden(ejercicio)}, Anexo I (cereales, transformación)`,
    edicion: orden(ejercicio),
    encabezado: `${anexoI(SIGNOS_IRPF)} › Actividad: Agrícola dedicada a la obtención de cereales`,
    literal:
      "Índice de rendimiento neto en el supuesto de transformación, elaboración o manufactura: 0,36.",
  })
  const arrozGeneralEv = enPublicacion({
    id: `orden-modulos.${ejercicio}.anexo1.arroz-uva.general`,
    cita: `${citaOrden(ejercicio)}, Anexo I (arroz, uva DO, oleaginosas)`,
    edicion: orden(ejercicio),
    encabezado: `${anexoI(SIGNOS_IRPF)} › Actividad: Agrícola dedicada a la obtención de arroz`,
    literal: "Índice de rendimiento neto: 0,32.",
  })
  const arrozTransfEv = enPublicacion({
    id: `orden-modulos.${ejercicio}.anexo1.arroz-uva.transformacion`,
    cita: `${citaOrden(ejercicio)}, Anexo I (arroz, transformación)`,
    edicion: orden(ejercicio),
    encabezado: `${anexoI(SIGNOS_IRPF)} › Actividad: Agrícola dedicada a la obtención de arroz`,
    literal:
      "Índice de rendimiento neto en el supuesto de transformación, elaboración o manufactura: 0,42.",
  })
  const mediosAjenosEv = enPublicacion({
    id: `orden-modulos.${ejercicio}.anexo1.medios-ajenos`,
    cita: `${citaOrden(ejercicio)}, Anexo I, instrucción 2.3.a)`,
    edicion: orden(ejercicio),
    encabezado: `${FASE_3} › a) Utilización de medios de producción ajenos en actividades agrícolas.`,
    literal: "Índice: 0,75.",
  })
  const tierrasArrendadasEv = enPublicacion({
    id: `orden-modulos.${ejercicio}.anexo1.tierras-arrendadas`,
    cita: `${citaOrden(ejercicio)}, Anexo I, instrucción 2.3.c)`,
    edicion: orden(ejercicio),
    encabezado: `${FASE_3} › c) Cultivos realizados en tierras arrendadas.`,
    literal:
      "Índice: 0,90 sobre los rendimientos procedentes de cultivos en tierras arrendadas.",
  })
  const rendimientoBajoEv = enPublicacion({
    id: `orden-modulos.${ejercicio}.anexo1.rendimiento-bajo-2-3-g`,
    cita: `${citaOrden(ejercicio)}, Anexo I, instrucción 2.3.g)`,
    edicion: orden(ejercicio),
    encabezado: `${FASE_3} › g) Empresas cuyo rendimiento neto minorado no supere 9.447,91 euros.`,
    literal:
      "Cuando el rendimiento neto minorado no supere 9.447,91 euros anuales y no se tenga derecho a la reducción regulada en el punto 3 siguiente. Índice: 0,90.",
  })
  const agricultorJovenEv = enPublicacion({
    id: `orden-modulos.${ejercicio}.anexo1.agricultor-joven`,
    cita: `${citaOrden(ejercicio)}, Anexo I, instrucción 3`,
    edicion: orden(ejercicio),
    encabezado: `${anexoI(INSTRUCCIONES_IRPF)} › 3. Los agricultores jóvenes`,
    literal:
      "Los agricultores jóvenes o asalariados agrarios podrán reducir el rendimiento neto de módulos correspondiente a su actividad agraria en un 25 por ciento",
  })

  return {
    actividades: {
      "cereales-citricos-horticolas-olivar": {
        general: {
          evidencia: cerealesGeneralEv,
          parametro: param(
            `modulos.${ejercicio}.anexo1.cereales-olivar.general`,
            "coeficiente",
            "0.26",
            ejercicio,
            ejercicio,
            [leer(cerealesGeneralEv, "0,26")],
            vigenciaOrden(ejercicio)
          ),
        },
        transformacion: {
          evidencia: cerealesTransfEv,
          parametro: param(
            `modulos.${ejercicio}.anexo1.cereales-olivar.transformacion`,
            "coeficiente",
            "0.36",
            ejercicio,
            ejercicio,
            [leer(cerealesTransfEv, "0,36")],
            vigenciaOrden(ejercicio)
          ),
        },
      },
      "arroz-uva-oleaginosas": {
        general: {
          evidencia: arrozGeneralEv,
          parametro: param(
            `modulos.${ejercicio}.anexo1.arroz-uva.general`,
            "coeficiente",
            "0.32",
            ejercicio,
            ejercicio,
            [leer(arrozGeneralEv, "0,32")],
            vigenciaOrden(ejercicio)
          ),
        },
        transformacion: {
          evidencia: arrozTransfEv,
          parametro: param(
            `modulos.${ejercicio}.anexo1.arroz-uva.transformacion`,
            "coeficiente",
            "0.42",
            ejercicio,
            ejercicio,
            [leer(arrozTransfEv, "0,42")],
            vigenciaOrden(ejercicio)
          ),
        },
      },
    },
    mediosAjenos: {
      evidencia: mediosAjenosEv,
      parametro: param(
        `modulos.${ejercicio}.anexo1.medios-ajenos`,
        "coeficiente",
        "0.75",
        ejercicio,
        ejercicio,
        [leer(mediosAjenosEv, "0,75")],
        vigenciaOrden(ejercicio)
      ),
    },
    tierrasArrendadas: {
      evidencia: tierrasArrendadasEv,
      parametro: param(
        `modulos.${ejercicio}.anexo1.tierras-arrendadas`,
        "coeficiente",
        "0.90",
        ejercicio,
        ejercicio,
        [leer(tierrasArrendadasEv, "0,90")],
        vigenciaOrden(ejercicio)
      ),
    },
    rendimientoBajoUmbral: {
      evidencia: rendimientoBajoEv,
      parametro: param(
        `modulos.${ejercicio}.anexo1.rendimiento-bajo.umbral`,
        "euros",
        "9447.91",
        ejercicio,
        ejercicio,
        [leer(rendimientoBajoEv, "9.447,91")],
        vigenciaOrden(ejercicio)
      ),
    },
    rendimientoBajoIndice: {
      evidencia: rendimientoBajoEv,
      parametro: param(
        `modulos.${ejercicio}.anexo1.rendimiento-bajo.indice`,
        "coeficiente",
        "0.90",
        ejercicio,
        ejercicio,
        [leer(rendimientoBajoEv, "0,90")],
        vigenciaOrden(ejercicio)
      ),
    },
    agricultorJoven: {
      evidencia: agricultorJovenEv,
      parametro: param(
        `modulos.${ejercicio}.anexo1.agricultor-joven`,
        "porcentaje",
        "25",
        ejercicio,
        ejercicio,
        [leer(agricultorJovenEv, "25")],
        vigenciaOrden(ejercicio)
      ),
    },
  }
}

export const TABLAS_ANEXO_I = {
  2025: construirAnexoI(2025),
  2026: construirAnexoI(2026),
} as const

// ---------------------------------------------------------------------------
// Modelo 131 (art. 110.1.b, 110.1.c y 110.3.b RIRPF).

export const RIRPF_A109_3_DISPENSA_AGRICOLA = enBloqueConsolidado({
  id: "rirpf.a109.2007.apartado-3",
  cita: "RIRPF art. 109.3",
  edicion: RIRPF,
  bloque: "a109",
  redaccion: "BOE-A-2007-6820",
  fechaVigencia: "2007-04-01",
  literal:
    "3. Los contribuyentes que desarrollen actividades agrícolas o ganaderas no estarán obligados a efectuar pago fraccionado en relación con las mismas si, en el año natural anterior, al menos el 70 por ciento de los ingresos procedentes de la explotación, con excepción de las subvenciones corrientes y de capital y de las indemnizaciones, fueron objeto de retención o ingreso a cuenta.",
})

export const RIRPF_A110_1_B = enBloqueConsolidado({
  id: "rirpf.a110.2015.apartado-1-b",
  cita: "RIRPF art. 110.1.b) (RD 1003/2014)",
  edicion: RIRPF,
  bloque: "a110",
  redaccion: "BOE-A-2014-12730",
  fechaVigencia: "2015-01-01",
  literal:
    "b) Por las actividades que estuvieran en el método de estimación objetiva, el 4 por ciento de los rendimientos netos resultantes de la aplicación de dicho método en función de los datos-base del primer día del año a que se refiere el pago fraccionado o, en caso de inicio de actividades, del día en que éstas hubiesen comenzado. No obstante, en el supuesto de actividades que tengan sólo una persona asalariada el porcentaje anterior será el 3 por ciento, y en el supuesto de que no disponga de personal asalariado dicho porcentaje será el 2 por ciento.",
})

export const RIRPF_A110_1_C = enBloqueConsolidado({
  id: "rirpf.a110.2015.apartado-1-c",
  cita: "RIRPF art. 110.1.c) (RD 1003/2014)",
  edicion: RIRPF,
  bloque: "a110",
  redaccion: "BOE-A-2014-12730",
  fechaVigencia: "2015-01-01",
  literal:
    "c) Tratándose de actividades agrícolas, ganaderas, forestales o pesqueras, cualquiera que fuese el método de determinación del rendimiento neto, el 2 por ciento del volumen de ingresos del trimestre, excluidas las subvenciones de capital y las indemnizaciones.",
})

export const RIRPF_A110_3_B = enBloqueConsolidado({
  id: "rirpf.a110.2015.apartado-3-b",
  cita: "RIRPF art. 110.3.b).1.º (RD 1003/2014)",
  edicion: RIRPF,
  bloque: "a110",
  redaccion: "BOE-A-2014-12730",
  fechaVigencia: "2015-01-01",
  literal:
    "1.º Actividades económicas que determinen su rendimiento neto por el método de estimación objetiva. No obstante, cuando el importe de las retenciones e ingresos a cuenta soportados en el trimestre sea superior a la cantidad resultante por aplicación de lo dispuesto en las letras b) y c) del apartado 1 anterior, así como, en su caso, de lo dispuesto en el apartado 2 anterior, podrá deducirse dicha diferencia en cualquiera de los siguientes pagos fraccionados correspondientes al mismo período impositivo cuyo importe positivo lo permita y hasta el límite máximo de dicho importe.",
})

const V131 =
  "RIRPF art. 110 (RD 1003/2014), vigente de 2015 a 2026; el RDL 43/2026 modifica el artículo desde el 1-1-2027."

export const MODELO_131 = {
  dosOMasAsalariados: param(
    "modelo-131.porcentaje.dos-o-mas-asalariados",
    "porcentaje",
    "4",
    2015,
    2026,
    [leer(RIRPF_A110_1_B, "4")],
    V131
  ),
  unAsalariado: param(
    "modelo-131.porcentaje.un-asalariado",
    "porcentaje",
    "3",
    2015,
    2026,
    [leer(RIRPF_A110_1_B, "3")],
    V131
  ),
  sinAsalariados: param(
    "modelo-131.porcentaje.sin-asalariados",
    "porcentaje",
    "2",
    2015,
    2026,
    [leer(RIRPF_A110_1_B, "2")],
    V131
  ),
  agricolaIngresos: param(
    "modelo-131.porcentaje.agricola-ingresos",
    "porcentaje",
    "2",
    2015,
    2026,
    [leer(RIRPF_A110_1_C, "2")],
    V131
  ),
  dispensaRetencionAgricola: param(
    "modelo-131.dispensa-retencion-agricola",
    "porcentaje",
    "70",
    2015,
    2026,
    [leer(RIRPF_A109_3_DISPENSA_AGRICOLA, "70")],
    "Redacción original del art. 109.3 RIRPF, vigente hasta 2026."
  ),
} as const

export const REDONDEO_MODELO_131 = pendiente({
  id: "pendiente.modelo-131.redondeo",
  cita: "Orden de aprobación del modelo 131 (casillas en euros con dos decimales)",
  motivo:
    "El pago fraccionado se redondea al céntimo, mitad hacia arriba; la orden formal del modelo 131 no está en la custodia.",
})

// ---------------------------------------------------------------------------
// Exportación consolidada para el registro único de procedencia.

const entradasAnexoII = (ej: EjercicioModulos) => [
  ...Object.values(TABLAS_ANEXO_II[ej]["721.2"]),
  ...Object.values(TABLAS_ANEXO_II[ej]["673.2"]),
  ...Object.values(INDICES_ANEXO_II[ej].autotaxis),
  ...Object.values(INDICES_ANEXO_II[ej].pequenaDimensionSinAsalariados),
  INDICES_ANEXO_II[ej].pequenaDimensionConAsalariados,
  INDICES_ANEXO_II[ej].excesoFactor,
  INDICES_ANEXO_II[ej].excesoCuantia673_2,
]

const entradasAnexoI = (ej: EjercicioModulos) => [
  TABLAS_ANEXO_I[ej].actividades["cereales-citricos-horticolas-olivar"].general,
  TABLAS_ANEXO_I[ej].actividades["cereales-citricos-horticolas-olivar"]
    .transformacion,
  TABLAS_ANEXO_I[ej].actividades["arroz-uva-oleaginosas"].general,
  TABLAS_ANEXO_I[ej].actividades["arroz-uva-oleaginosas"].transformacion,
  TABLAS_ANEXO_I[ej].mediosAjenos,
  TABLAS_ANEXO_I[ej].tierrasArrendadas,
  TABLAS_ANEXO_I[ej].rendimientoBajoUmbral,
  TABLAS_ANEXO_I[ej].agricultorJoven,
]

export const EVIDENCIAS_MODULOS: ReadonlyArray<EvidenciaBoe> = [
  LIRPF_DT32_INGRESOS,
  LIRPF_DT32_COMPRAS,
  ...Object.values(EVIDENCIAS_ORDEN_2025),
  ...Object.values(EVIDENCIAS_ORDEN_2026),
  ...entradasAnexoII(2025).map((e) => e.evidencia),
  ...entradasAnexoII(2026).map((e) => e.evidencia),
  ...entradasAnexoI(2025).map((e) => e.evidencia),
  ...entradasAnexoI(2026).map((e) => e.evidencia),
  RIRPF_A109_3_DISPENSA_AGRICOLA,
  RIRPF_A110_1_B,
  RIRPF_A110_1_C,
  RIRPF_A110_3_B,
]

export const FUNDAMENTOS_PENDIENTES_MODULOS = [REDONDEO_MODELO_131]

export const PARAMETROS_MODULOS: ReadonlyArray<ParametroNormativo> = [
  LIMITES_EXCLUSION_MODULOS.ingresosGeneral,
  LIMITES_EXCLUSION_MODULOS.facturasEmpresarios,
  LIMITES_EXCLUSION_MODULOS.comprasGeneral,
  LIMITES_EXCLUSION_MODULOS.ingresosAgricola[2025],
  LIMITES_EXCLUSION_MODULOS.ingresosAgricola[2026],
  LIMITES_EXCLUSION_MODULOS.vehiculos721_2[2025],
  LIMITES_EXCLUSION_MODULOS.vehiculos721_2[2026],
  LIMITES_EXCLUSION_MODULOS.personas673_2[2025],
  LIMITES_EXCLUSION_MODULOS.personas673_2[2026],
  REDUCCION_GENERAL_MODULOS[2025],
  REDUCCION_GENERAL_MODULOS[2026],
  ...entradasAnexoII(2025).map((e) => e.parametro),
  ...entradasAnexoII(2026).map((e) => e.parametro),
  ...entradasAnexoI(2025).map((e) => e.parametro),
  ...entradasAnexoI(2026).map((e) => e.parametro),
  TABLAS_ANEXO_I[2025].rendimientoBajoIndice.parametro,
  TABLAS_ANEXO_I[2026].rendimientoBajoIndice.parametro,
  MODELO_131.dosOMasAsalariados,
  MODELO_131.unAsalariado,
  MODELO_131.sinAsalariados,
  MODELO_131.agricolaIngresos,
  MODELO_131.dispensaRetencionAgricola,
]
