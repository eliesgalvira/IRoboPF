import { Option } from "effect"

import type { AnioFiscal } from "../../normativa/anio-fiscal"
import type { PoliticaRedondeoCasilla } from "./redondeo"

/**
 * Casillas del bloque «cuota resultante, cuota diferencial y resultado» del
 * Modelo 100. Los números se han leído en el anexo de cada orden anual
 * publicada en el BOE (PDF original); las fórmulas impresas fijan el orden de
 * las operaciones. El modelo del ejercicio 2026 no está publicado al corte.
 */
export type IdCasilla =
  | "cuota_liquida_estatal_incrementada"
  | "cuota_liquida_autonomica_incrementada"
  | "cuota_liquida_incrementada_total"
  | "deduccion_doble_imposicion_internacional"
  | "deduccion_rendimientos_trabajo_actividades_art_80_bis"
  | "deduccion_obtencion_rendimientos_trabajo_da_61"
  | "deduccion_transparencia_fiscal_internacional"
  | "deduccion_derechos_imagen"
  | "compensacion_fiscal_capital_mobiliario"
  | "retenciones_rendimientos_bonificados"
  | "cuota_resultante_autoliquidacion"
  | "pagos_rendimientos_trabajo"
  | "pagos_capital_mobiliario"
  | "pagos_arrendamientos_inmuebles_urbanos"
  | "pagos_actividades_economicas"
  | "pagos_atribucion_rentas"
  | "pagos_atribucion_capital_mobiliario"
  | "pagos_atribucion_capital_inmobiliario"
  | "pagos_atribucion_actividades_economicas"
  | "pagos_atribucion_ganancias_patrimoniales"
  | "pagos_imputacion_aie_ute"
  | "pagos_ingresos_a_cuenta_art_92_8"
  | "pagos_ganancias_patrimoniales_y_premios"
  | "pagos_fraccionados_actividades"
  | "pagos_cuotas_irnr_cambio_residencia"
  | "pagos_retenciones_directiva_2003_48"
  | "total_pagos_a_cuenta"
  | "cuota_diferencial"
  | "deduccion_maternidad"
  | "abono_anticipado_maternidad"
  | "incremento_maternidad_gastos_custodia"
  | "atrasos_maternidad_2020_2021"
  | "deduccion_descendientes_discapacidad"
  | "abono_anticipado_descendientes_discapacidad"
  | "deduccion_ascendientes_discapacidad"
  | "abono_anticipado_ascendientes_discapacidad"
  | "deduccion_conyuge_discapacidad"
  | "abono_anticipado_conyuge_discapacidad"
  | "deduccion_familia_numerosa"
  | "abono_anticipado_familia_numerosa"
  | "deduccion_ascendiente_separado_dos_hijos"
  | "abono_anticipado_ascendiente_separado_dos_hijos"
  | "regularizacion_abono_descendientes_sin_minimo"
  | "regularizacion_abono_ascendientes_sin_minimo"
  | "discrepancia_criterio"
  | "resultado_declaracion"

export interface DefinicionCasilla {
  readonly id: IdCasilla
  readonly descripcion: string
  readonly politica: PoliticaRedondeoCasilla
}

const definicion = (
  id: IdCasilla,
  descripcion: string,
  politica: PoliticaRedondeoCasilla
): DefinicionCasilla => ({ id, descripcion, politica })

export const DEFINICIONES_CASILLAS: Readonly<
  Record<IdCasilla, DefinicionCasilla>
> = {
  cuota_liquida_estatal_incrementada: definicion(
    "cuota_liquida_estatal_incrementada",
    "Cuota líquida estatal incrementada",
    "importe_declarado"
  ),
  cuota_liquida_autonomica_incrementada: definicion(
    "cuota_liquida_autonomica_incrementada",
    "Cuota líquida autonómica incrementada",
    "importe_declarado"
  ),
  cuota_liquida_incrementada_total: definicion(
    "cuota_liquida_incrementada_total",
    "Cuota líquida incrementada total",
    "operacion_sobre_casillas"
  ),
  deduccion_doble_imposicion_internacional: definicion(
    "deduccion_doble_imposicion_internacional",
    "Deducción por doble imposición internacional (rentas obtenidas y gravadas en el extranjero)",
    "liquidada_half_up"
  ),
  deduccion_rendimientos_trabajo_actividades_art_80_bis: definicion(
    "deduccion_rendimientos_trabajo_actividades_art_80_bis",
    "Deducción por obtención de rendimientos del trabajo o de actividades económicas (art. 80 bis)",
    "liquidada_half_up"
  ),
  deduccion_obtencion_rendimientos_trabajo_da_61: definicion(
    "deduccion_obtencion_rendimientos_trabajo_da_61",
    "Deducción por obtención de rendimientos del trabajo (DA 61.ª)",
    "liquidada_half_up"
  ),
  deduccion_transparencia_fiscal_internacional: definicion(
    "deduccion_transparencia_fiscal_internacional",
    "Deducción por doble imposición internacional en transparencia fiscal internacional",
    "liquidada_half_up"
  ),
  deduccion_derechos_imagen: definicion(
    "deduccion_derechos_imagen",
    "Deducción por doble imposición en la imputación de rentas por cesión de derechos de imagen",
    "liquidada_half_up"
  ),
  compensacion_fiscal_capital_mobiliario: definicion(
    "compensacion_fiscal_capital_mobiliario",
    "Compensación fiscal por rendimientos del capital mobiliario con período de generación superior a dos años",
    "importe_declarado"
  ),
  retenciones_rendimientos_bonificados: definicion(
    "retenciones_rendimientos_bonificados",
    "Retenciones no practicadas deducibles por rendimientos bonificados",
    "importe_declarado"
  ),
  cuota_resultante_autoliquidacion: definicion(
    "cuota_resultante_autoliquidacion",
    "Cuota resultante de la autoliquidación",
    "operacion_sobre_casillas"
  ),
  pagos_rendimientos_trabajo: definicion(
    "pagos_rendimientos_trabajo",
    "Retenciones e ingresos a cuenta por rendimientos del trabajo",
    "importe_declarado"
  ),
  pagos_capital_mobiliario: definicion(
    "pagos_capital_mobiliario",
    "Retenciones por rendimientos del capital mobiliario",
    "importe_declarado"
  ),
  pagos_arrendamientos_inmuebles_urbanos: definicion(
    "pagos_arrendamientos_inmuebles_urbanos",
    "Retenciones por arrendamientos de inmuebles urbanos",
    "importe_declarado"
  ),
  pagos_actividades_economicas: definicion(
    "pagos_actividades_economicas",
    "Retenciones por rendimientos de actividades económicas",
    "importe_declarado"
  ),
  pagos_atribucion_rentas: definicion(
    "pagos_atribucion_rentas",
    "Retenciones atribuidas por entidades en régimen de atribución de rentas",
    "operacion_sobre_casillas"
  ),
  pagos_atribucion_capital_mobiliario: definicion(
    "pagos_atribucion_capital_mobiliario",
    "Atribución de retenciones de rendimientos del capital mobiliario",
    "importe_declarado"
  ),
  pagos_atribucion_capital_inmobiliario: definicion(
    "pagos_atribucion_capital_inmobiliario",
    "Atribución de retenciones de rendimientos del capital inmobiliario",
    "importe_declarado"
  ),
  pagos_atribucion_actividades_economicas: definicion(
    "pagos_atribucion_actividades_economicas",
    "Atribución de retenciones de rendimientos de actividades económicas",
    "importe_declarado"
  ),
  pagos_atribucion_ganancias_patrimoniales: definicion(
    "pagos_atribucion_ganancias_patrimoniales",
    "Atribución de retenciones de ganancias y pérdidas patrimoniales",
    "importe_declarado"
  ),
  pagos_imputacion_aie_ute: definicion(
    "pagos_imputacion_aie_ute",
    "Retenciones imputadas por agrupaciones de interés económico y UTE",
    "importe_declarado"
  ),
  pagos_ingresos_a_cuenta_art_92_8: definicion(
    "pagos_ingresos_a_cuenta_art_92_8",
    "Ingresos a cuenta del artículo 92.8 de la Ley del Impuesto",
    "importe_declarado"
  ),
  pagos_ganancias_patrimoniales_y_premios: definicion(
    "pagos_ganancias_patrimoniales_y_premios",
    "Retenciones por ganancias patrimoniales, incluidos premios",
    "importe_declarado"
  ),
  pagos_fraccionados_actividades: definicion(
    "pagos_fraccionados_actividades",
    "Pagos fraccionados ingresados (actividades económicas)",
    "importe_declarado"
  ),
  pagos_cuotas_irnr_cambio_residencia: definicion(
    "pagos_cuotas_irnr_cambio_residencia",
    "Cuotas del IRNR de contribuyentes por cambio de residencia",
    "importe_declarado"
  ),
  pagos_retenciones_directiva_2003_48: definicion(
    "pagos_retenciones_directiva_2003_48",
    "Retenciones del art. 11 de la Directiva 2003/48/CE",
    "importe_declarado"
  ),
  total_pagos_a_cuenta: definicion(
    "total_pagos_a_cuenta",
    "Total pagos a cuenta",
    "operacion_sobre_casillas"
  ),
  cuota_diferencial: definicion(
    "cuota_diferencial",
    "Cuota diferencial",
    "operacion_sobre_casillas"
  ),
  deduccion_maternidad: definicion(
    "deduccion_maternidad",
    "Deducción por maternidad",
    "liquidada_half_up"
  ),
  abono_anticipado_maternidad: definicion(
    "abono_anticipado_maternidad",
    "Abono anticipado de la deducción por maternidad",
    "importe_declarado"
  ),
  incremento_maternidad_gastos_custodia: definicion(
    "incremento_maternidad_gastos_custodia",
    "Incremento de la deducción por maternidad por gastos de custodia",
    "liquidada_half_up"
  ),
  atrasos_maternidad_2020_2021: definicion(
    "atrasos_maternidad_2020_2021",
    "Atrasos de deducción por maternidad e incremento de custodia 2020-2021 aplicados en 2022 (DT 37.ª)",
    "importe_declarado"
  ),
  deduccion_descendientes_discapacidad: definicion(
    "deduccion_descendientes_discapacidad",
    "Deducción por descendientes con discapacidad a cargo",
    "liquidada_half_up"
  ),
  abono_anticipado_descendientes_discapacidad: definicion(
    "abono_anticipado_descendientes_discapacidad",
    "Abono anticipado de la deducción por descendientes con discapacidad",
    "importe_declarado"
  ),
  deduccion_ascendientes_discapacidad: definicion(
    "deduccion_ascendientes_discapacidad",
    "Deducción por ascendientes con discapacidad a cargo",
    "liquidada_half_up"
  ),
  abono_anticipado_ascendientes_discapacidad: definicion(
    "abono_anticipado_ascendientes_discapacidad",
    "Abono anticipado de la deducción por ascendientes con discapacidad",
    "importe_declarado"
  ),
  deduccion_conyuge_discapacidad: definicion(
    "deduccion_conyuge_discapacidad",
    "Deducción por cónyuge no separado legalmente con discapacidad",
    "liquidada_half_up"
  ),
  abono_anticipado_conyuge_discapacidad: definicion(
    "abono_anticipado_conyuge_discapacidad",
    "Abono anticipado de la deducción por cónyuge con discapacidad",
    "importe_declarado"
  ),
  deduccion_familia_numerosa: definicion(
    "deduccion_familia_numerosa",
    "Deducción por familia numerosa",
    "liquidada_half_up"
  ),
  abono_anticipado_familia_numerosa: definicion(
    "abono_anticipado_familia_numerosa",
    "Abono anticipado de la deducción por familia numerosa",
    "importe_declarado"
  ),
  deduccion_ascendiente_separado_dos_hijos: definicion(
    "deduccion_ascendiente_separado_dos_hijos",
    "Deducción por ascendiente separado legalmente o sin vínculo matrimonial con dos hijos",
    "liquidada_half_up"
  ),
  abono_anticipado_ascendiente_separado_dos_hijos: definicion(
    "abono_anticipado_ascendiente_separado_dos_hijos",
    "Abono anticipado de la deducción por ascendiente con dos hijos",
    "importe_declarado"
  ),
  regularizacion_abono_descendientes_sin_minimo: definicion(
    "regularizacion_abono_descendientes_sin_minimo",
    "Cobro anticipado a regularizar por descendientes sin derecho al mínimo",
    "importe_declarado"
  ),
  regularizacion_abono_ascendientes_sin_minimo: definicion(
    "regularizacion_abono_ascendientes_sin_minimo",
    "Cobro anticipado a regularizar por ascendientes sin derecho al mínimo",
    "importe_declarado"
  ),
  discrepancia_criterio: definicion(
    "discrepancia_criterio",
    "Importe derivado de discrepancia de criterio administrativo (casilla 0669)",
    "importe_declarado"
  ),
  resultado_declaracion: definicion(
    "resultado_declaracion",
    "Resultado de la declaración",
    "operacion_sobre_casillas"
  ),
}

export interface OrdenModelo100 {
  readonly ejercicio: AnioFiscal
  readonly idBoe: string
  readonly orden: string
}

type NumerosCasillas = ReadonlyArray<readonly [IdCasilla, string]>

interface ModeloAnual {
  readonly orden: OrdenModelo100
  readonly numeros: NumerosCasillas
}

const pagos2012A2018 = (
  numeros: readonly [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
  ]
): NumerosCasillas => [
  ["pagos_rendimientos_trabajo", numeros[0]],
  ["pagos_capital_mobiliario", numeros[1]],
  ["pagos_arrendamientos_inmuebles_urbanos", numeros[2]],
  ["pagos_actividades_economicas", numeros[3]],
  ["pagos_atribucion_rentas", numeros[4]],
  ["pagos_imputacion_aie_ute", numeros[5]],
  ["pagos_ingresos_a_cuenta_art_92_8", numeros[6]],
  ["pagos_ganancias_patrimoniales_y_premios", numeros[7]],
  ["pagos_fraccionados_actividades", numeros[8]],
  ["pagos_cuotas_irnr_cambio_residencia", numeros[9]],
  ["pagos_retenciones_directiva_2003_48", numeros[10]],
]

const PAGOS_DESDE_2019: NumerosCasillas = [
  ["pagos_rendimientos_trabajo", "0596"],
  ["pagos_capital_mobiliario", "0597"],
  ["pagos_arrendamientos_inmuebles_urbanos", "0598"],
  ["pagos_actividades_economicas", "0599"],
  ["pagos_atribucion_capital_mobiliario", "0592"],
  ["pagos_atribucion_capital_inmobiliario", "0593"],
  ["pagos_atribucion_actividades_economicas", "0594"],
  ["pagos_atribucion_ganancias_patrimoniales", "0600"],
  ["pagos_imputacion_aie_ute", "0601"],
  ["pagos_ingresos_a_cuenta_art_92_8", "0602"],
  ["pagos_ganancias_patrimoniales_y_premios", "0603"],
  ["pagos_fraccionados_actividades", "0604"],
  ["pagos_cuotas_irnr_cambio_residencia", "0605"],
  ["pagos_retenciones_directiva_2003_48", "0606"],
]

const CUOTA_DESDE_2018: NumerosCasillas = [
  ["cuota_liquida_estatal_incrementada", "0585"],
  ["cuota_liquida_autonomica_incrementada", "0586"],
  ["cuota_liquida_incrementada_total", "0587"],
  ["deduccion_doble_imposicion_internacional", "0588"],
  ["deduccion_transparencia_fiscal_internacional", "0589"],
  ["deduccion_derechos_imagen", "0590"],
  ["retenciones_rendimientos_bonificados", "0591"],
  ["cuota_resultante_autoliquidacion", "0595"],
  ["total_pagos_a_cuenta", "0609"],
  ["cuota_diferencial", "0610"],
  ["deduccion_maternidad", "0611"],
  ["abono_anticipado_maternidad", "0612"],
  ["incremento_maternidad_gastos_custodia", "0613"],
  ["deduccion_descendientes_discapacidad", "0623"],
  ["abono_anticipado_descendientes_discapacidad", "0624"],
  ["deduccion_ascendientes_discapacidad", "0636"],
  ["abono_anticipado_ascendientes_discapacidad", "0637"],
  ["deduccion_familia_numerosa", "0660"],
  ["abono_anticipado_familia_numerosa", "0661"],
  ["deduccion_ascendiente_separado_dos_hijos", "0662"],
  ["abono_anticipado_ascendiente_separado_dos_hijos", "0663"],
  ["regularizacion_abono_descendientes_sin_minimo", "0664"],
  ["regularizacion_abono_ascendientes_sin_minimo", "0666"],
  ["resultado_declaracion", "0670"],
]

const CONYUGE_DESDE_2019: NumerosCasillas = [
  ["deduccion_conyuge_discapacidad", "0248"],
  ["abono_anticipado_conyuge_discapacidad", "0249"],
]

const modeloDesde2019 = (
  ejercicio: AnioFiscal,
  idBoe: string,
  orden: string
): ModeloAnual => ({
  orden: { ejercicio, idBoe, orden },
  numeros: [...CUOTA_DESDE_2018, ...CONYUGE_DESDE_2019, ...PAGOS_DESDE_2019],
})

const MODELOS: Readonly<Partial<Record<AnioFiscal, ModeloAnual>>> = {
  2012: {
    orden: {
      ejercicio: 2012,
      idBoe: "BOE-A-2013-3287",
      orden: "Orden HAP/470/2013, de 15 de marzo",
    },
    numeros: [
      ["cuota_liquida_estatal_incrementada", "730"],
      ["cuota_liquida_autonomica_incrementada", "731"],
      ["cuota_liquida_incrementada_total", "732"],
      ["deduccion_doble_imposicion_internacional", "734"],
      ["deduccion_rendimientos_trabajo_actividades_art_80_bis", "735"],
      ["deduccion_transparencia_fiscal_internacional", "736"],
      ["deduccion_derechos_imagen", "737"],
      ["compensacion_fiscal_capital_mobiliario", "739"],
      ["retenciones_rendimientos_bonificados", "740"],
      ["cuota_resultante_autoliquidacion", "741"],
      ...pagos2012A2018([
        "742",
        "743",
        "744",
        "745",
        "746",
        "747",
        "748",
        "749",
        "750",
        "751",
        "752",
      ]),
      ["total_pagos_a_cuenta", "754"],
      ["cuota_diferencial", "755"],
      ["deduccion_maternidad", "756"],
      ["abono_anticipado_maternidad", "757"],
      ["resultado_declaracion", "760"],
    ],
  },
  2013: {
    orden: {
      ejercicio: 2013,
      idBoe: "BOE-A-2014-3123",
      orden: "Orden HAP/455/2014, de 20 de marzo",
    },
    numeros: [
      ["cuota_liquida_estatal_incrementada", "502"],
      ["cuota_liquida_autonomica_incrementada", "503"],
      ["cuota_liquida_incrementada_total", "504"],
      ["deduccion_doble_imposicion_internacional", "505"],
      ["deduccion_rendimientos_trabajo_actividades_art_80_bis", "506"],
      ["deduccion_transparencia_fiscal_internacional", "507"],
      ["deduccion_derechos_imagen", "508"],
      ["compensacion_fiscal_capital_mobiliario", "509"],
      ["retenciones_rendimientos_bonificados", "510"],
      ["cuota_resultante_autoliquidacion", "511"],
      ...pagos2012A2018([
        "512",
        "513",
        "514",
        "515",
        "516",
        "517",
        "518",
        "519",
        "520",
        "521",
        "522",
      ]),
      ["total_pagos_a_cuenta", "524"],
      ["cuota_diferencial", "525"],
      ["deduccion_maternidad", "526"],
      ["abono_anticipado_maternidad", "527"],
      ["resultado_declaracion", "530"],
    ],
  },
  2014: {
    orden: {
      ejercicio: 2014,
      idBoe: "BOE-A-2015-2939",
      orden: "Orden HAP/467/2015, de 13 de marzo",
    },
    numeros: [
      ["cuota_liquida_estatal_incrementada", "580"],
      ["cuota_liquida_autonomica_incrementada", "581"],
      ["cuota_liquida_incrementada_total", "582"],
      ["deduccion_doble_imposicion_internacional", "583"],
      ["deduccion_rendimientos_trabajo_actividades_art_80_bis", "584"],
      ["deduccion_transparencia_fiscal_internacional", "585"],
      ["deduccion_derechos_imagen", "586"],
      ["compensacion_fiscal_capital_mobiliario", "587"],
      ["retenciones_rendimientos_bonificados", "588"],
      ["cuota_resultante_autoliquidacion", "589"],
      ...pagos2012A2018([
        "590",
        "591",
        "592",
        "593",
        "594",
        "595",
        "596",
        "597",
        "598",
        "599",
        "600",
      ]),
      ["total_pagos_a_cuenta", "601"],
      ["cuota_diferencial", "605"],
      ["deduccion_maternidad", "606"],
      ["abono_anticipado_maternidad", "607"],
      ["resultado_declaracion", "610"],
    ],
  },
  2015: {
    orden: {
      ejercicio: 2015,
      idBoe: "BOE-A-2016-2824",
      orden: "Orden HAP/365/2016, de 17 de marzo",
    },
    numeros: [
      ["cuota_liquida_estatal_incrementada", "525"],
      ["cuota_liquida_autonomica_incrementada", "526"],
      ["cuota_liquida_incrementada_total", "527"],
      ["deduccion_doble_imposicion_internacional", "528"],
      ["deduccion_transparencia_fiscal_internacional", "529"],
      ["deduccion_derechos_imagen", "530"],
      ["retenciones_rendimientos_bonificados", "531"],
      ["cuota_resultante_autoliquidacion", "532"],
      ...pagos2012A2018([
        "533",
        "534",
        "535",
        "536",
        "537",
        "538",
        "539",
        "540",
        "541",
        "542",
        "543",
      ]),
      ["total_pagos_a_cuenta", "544"],
      ["cuota_diferencial", "545"],
      ["deduccion_maternidad", "546"],
      ["abono_anticipado_maternidad", "547"],
      ["deduccion_descendientes_discapacidad", "557"],
      ["abono_anticipado_descendientes_discapacidad", "558"],
      ["regularizacion_abono_descendientes_sin_minimo", "559"],
      ["deduccion_ascendientes_discapacidad", "572"],
      ["abono_anticipado_ascendientes_discapacidad", "573"],
      ["regularizacion_abono_ascendientes_sin_minimo", "574"],
      ["deduccion_familia_numerosa", "588"],
      ["abono_anticipado_familia_numerosa", "589"],
      ["deduccion_ascendiente_separado_dos_hijos", "590"],
      ["abono_anticipado_ascendiente_separado_dos_hijos", "591"],
      ["resultado_declaracion", "595"],
    ],
  },
  2016: {
    orden: {
      ejercicio: 2016,
      idBoe: "BOE-A-2017-3080",
      orden: "Orden HFP/255/2017, de 21 de marzo",
    },
    numeros: [
      ["cuota_liquida_estatal_incrementada", "530"],
      ["cuota_liquida_autonomica_incrementada", "531"],
      ["cuota_liquida_incrementada_total", "532"],
      ["deduccion_doble_imposicion_internacional", "533"],
      ["deduccion_transparencia_fiscal_internacional", "534"],
      ["deduccion_derechos_imagen", "535"],
      ["retenciones_rendimientos_bonificados", "536"],
      ["cuota_resultante_autoliquidacion", "537"],
      ...pagos2012A2018([
        "538",
        "539",
        "540",
        "541",
        "542",
        "543",
        "544",
        "545",
        "546",
        "547",
        "548",
      ]),
      ["total_pagos_a_cuenta", "549"],
      ["cuota_diferencial", "550"],
      ["deduccion_maternidad", "551"],
      ["abono_anticipado_maternidad", "552"],
      ["deduccion_descendientes_discapacidad", "562"],
      ["abono_anticipado_descendientes_discapacidad", "563"],
      ["deduccion_ascendientes_discapacidad", "575"],
      ["abono_anticipado_ascendientes_discapacidad", "576"],
      ["deduccion_familia_numerosa", "589"],
      ["abono_anticipado_familia_numerosa", "590"],
      ["deduccion_ascendiente_separado_dos_hijos", "591"],
      ["abono_anticipado_ascendiente_separado_dos_hijos", "592"],
      ["regularizacion_abono_descendientes_sin_minimo", "593"],
      ["regularizacion_abono_ascendientes_sin_minimo", "595"],
      ["resultado_declaracion", "600"],
    ],
  },
  2017: {
    orden: {
      ejercicio: 2017,
      idBoe: "BOE-A-2018-3232",
      orden: "Orden HFP/231/2018, de 6 de marzo",
    },
    numeros: [
      ["cuota_liquida_estatal_incrementada", "0550"],
      ["cuota_liquida_autonomica_incrementada", "0551"],
      ["cuota_liquida_incrementada_total", "0552"],
      ["deduccion_doble_imposicion_internacional", "0553"],
      ["deduccion_transparencia_fiscal_internacional", "0554"],
      ["deduccion_derechos_imagen", "0555"],
      ["retenciones_rendimientos_bonificados", "0556"],
      ["cuota_resultante_autoliquidacion", "0557"],
      ...pagos2012A2018([
        "0558",
        "0559",
        "0560",
        "0561",
        "0562",
        "0563",
        "0564",
        "0565",
        "0566",
        "0567",
        "0568",
      ]),
      ["total_pagos_a_cuenta", "0569"],
      ["cuota_diferencial", "0570"],
      ["deduccion_maternidad", "0571"],
      ["abono_anticipado_maternidad", "0572"],
      ["deduccion_descendientes_discapacidad", "0582"],
      ["abono_anticipado_descendientes_discapacidad", "0583"],
      ["deduccion_ascendientes_discapacidad", "0595"],
      ["abono_anticipado_ascendientes_discapacidad", "0596"],
      ["deduccion_familia_numerosa", "0609"],
      ["abono_anticipado_familia_numerosa", "0610"],
      ["deduccion_ascendiente_separado_dos_hijos", "0611"],
      ["abono_anticipado_ascendiente_separado_dos_hijos", "0612"],
      ["regularizacion_abono_descendientes_sin_minimo", "0613"],
      ["regularizacion_abono_ascendientes_sin_minimo", "0615"],
      ["resultado_declaracion", "0620"],
    ],
  },
  2018: {
    orden: {
      ejercicio: 2018,
      idBoe: "BOE-A-2019-3563",
      orden: "Orden HAC/277/2019, de 4 de marzo",
    },
    numeros: [
      ...CUOTA_DESDE_2018,
      ["deduccion_conyuge_discapacidad", "0645"],
      ["abono_anticipado_conyuge_discapacidad", "0646"],
      ...pagos2012A2018([
        "0596",
        "0597",
        "0598",
        "0599",
        "0600",
        "0601",
        "0602",
        "0603",
        "0604",
        "0605",
        "0606",
      ]),
    ],
  },
  2019: modeloDesde2019(
    2019,
    "BOE-A-2020-3861",
    "Orden HAC/253/2020, de 3 de marzo"
  ),
  2020: modeloDesde2019(
    2020,
    "BOE-A-2021-4238",
    "Orden HAC/248/2021, de 16 de marzo"
  ),
  2021: modeloDesde2019(
    2021,
    "BOE-A-2022-4296",
    "Orden HFP/207/2022, de 16 de marzo"
  ),
  2022: {
    orden: {
      ejercicio: 2022,
      idBoe: "BOE-A-2023-8118",
      orden: "Orden HFP/310/2023, de 28 de marzo",
    },
    numeros: [
      ...modeloDesde2019(2022, "BOE-A-2023-8118", "").numeros,
      ["atrasos_maternidad_2020_2021", "1912-1916"],
    ],
  },
  2023: modeloDesde2019(
    2023,
    "BOE-A-2024-5721",
    "Orden HAC/265/2024, de 18 de marzo"
  ),
  2024: {
    orden: {
      ejercicio: 2024,
      idBoe: "BOE-A-2025-5049",
      orden: "Orden HAC/242/2025, de 13 de marzo",
    },
    numeros: [
      ...modeloDesde2019(2024, "BOE-A-2025-5049", "").numeros,
      ["discrepancia_criterio", "0669"],
    ],
  },
  2025: {
    orden: {
      ejercicio: 2025,
      idBoe: "BOE-A-2026-7041",
      orden: "Orden HAC/277/2026, de 25 de marzo",
    },
    numeros: [
      ...modeloDesde2019(2025, "BOE-A-2026-7041", "").numeros,
      ["deduccion_obtencion_rendimientos_trabajo_da_61", "0414"],
      ["discrepancia_criterio", "0669"],
    ],
  },
}

export interface NumeroCasilla {
  readonly numero: string
  readonly orden: OrdenModelo100
}

export type EstadoModelo100 = "definitivo" | "provisional"

export const estadoModelo100 = (anio: AnioFiscal): EstadoModelo100 =>
  MODELOS[anio] === undefined ? "provisional" : "definitivo"

export const casillasModelo100CierreAnual = (
  anio: AnioFiscal
): Readonly<Partial<Record<IdCasilla, string>>> => {
  const modelo = MODELOS[anio]
  if (modelo === undefined) return {}
  return Object.fromEntries(modelo.numeros) as Readonly<
    Partial<Record<IdCasilla, string>>
  >
}

export const numeroCasilla = (
  anio: AnioFiscal,
  id: IdCasilla
): Option.Option<NumeroCasilla> =>
  Option.fromNullishOr(MODELOS[anio]).pipe(
    Option.flatMap((modelo) =>
      Option.fromNullishOr(
        modelo.numeros.find(([idCasilla]) => idCasilla === id)
      ).pipe(Option.map(([, numero]) => ({ numero, orden: modelo.orden })))
    )
  )

export const ordenModelo100 = (
  anio: AnioFiscal
): Option.Option<OrdenModelo100> =>
  Option.fromNullishOr(MODELOS[anio]).pipe(Option.map(({ orden }) => orden))
