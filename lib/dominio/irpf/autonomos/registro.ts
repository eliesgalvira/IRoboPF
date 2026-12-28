// Registro único de evidencias, fundamentos pendientes y parámetros del
// módulo. Lo consumen la traza (estado de cada paso) y las pruebas de
// procedencia.
import {
  EVIDENCIAS_MODULOS,
  FUNDAMENTOS_PENDIENTES_MODULOS,
  PARAMETROS_MODULOS,
} from "./datos-modulos"
import {
  EVIDENCIAS_PAGOS_A_CUENTA,
  FUNDAMENTOS_PENDIENTES_PAGOS_A_CUENTA,
  PARAMETROS_PAGOS_A_CUENTA,
} from "./datos-pagos-a-cuenta"
import {
  EVIDENCIAS_REDUCCIONES,
  FUNDAMENTOS_PENDIENTES_REDUCCIONES,
  PARAMETROS_REDUCCIONES,
} from "./datos-reducciones"
import {
  EVIDENCIAS_RENDIMIENTO,
  FUNDAMENTOS_PENDIENTES_RENDIMIENTO,
  SERIES_RENDIMIENTO,
  TABLA_AMORTIZACION_NORMAL_IS,
  TABLA_AMORTIZACION_SIMPLIFICADA,
} from "./datos-rendimiento"
import {
  COTIZACION_2022,
  COTIZACION_INGRESOS_REALES,
  EVIDENCIAS_RETA,
  FUNDAMENTOS_PENDIENTES_RETA,
  RETA_PORCENTAJE_GASTOS_GENERICOS,
  type TiposReta,
} from "./datos-reta"
import type {
  EvidenciaBoe,
  EvidenciaId,
  Fundamento,
  FundamentoPendiente,
} from "./evidencia"
import type { ParametroNormativo } from "./parametro"

export const EVIDENCIAS: ReadonlyArray<EvidenciaBoe> = [
  ...EVIDENCIAS_RENDIMIENTO,
  ...EVIDENCIAS_MODULOS,
  ...EVIDENCIAS_REDUCCIONES,
  ...EVIDENCIAS_PAGOS_A_CUENTA,
  ...EVIDENCIAS_RETA,
]

export const FUNDAMENTOS_PENDIENTES: ReadonlyArray<FundamentoPendiente> = [
  ...FUNDAMENTOS_PENDIENTES_RENDIMIENTO,
  ...FUNDAMENTOS_PENDIENTES_MODULOS,
  ...FUNDAMENTOS_PENDIENTES_RETA,
  ...FUNDAMENTOS_PENDIENTES_REDUCCIONES,
  ...FUNDAMENTOS_PENDIENTES_PAGOS_A_CUENTA,
]

const parametrosTipos = (
  tipos: TiposReta
): ReadonlyArray<ParametroNormativo> => [
  tipos.contingenciasComunes,
  tipos.contingenciasProfesionales,
  tipos.ceseActividad,
  tipos.formacionProfesional,
  ...(tipos.mei === null ? [] : [tipos.mei]),
  tipos.baseMaxima,
]

export const PARAMETROS: ReadonlyArray<ParametroNormativo> = [
  ...SERIES_RENDIMIENTO.flatMap((serie) => serie.tramos),
  ...Object.values(TABLA_AMORTIZACION_SIMPLIFICADA).flatMap((fila) => [
    fila.coeficienteMaximo,
    fila.periodoMaximo,
  ]),
  ...Object.values(TABLA_AMORTIZACION_NORMAL_IS).flatMap((fila) => [
    fila.coeficienteMaximo,
    fila.periodoMaximo,
  ]),
  ...PARAMETROS_MODULOS,
  ...PARAMETROS_REDUCCIONES,
  ...PARAMETROS_PAGOS_A_CUENTA,
  ...parametrosTipos(COTIZACION_2022.tipos),
  COTIZACION_2022.baseMinimaGeneral,
  COTIZACION_2022.baseMinimaMayores48,
  COTIZACION_2022.baseMaximaMayores48,
  ...Object.values(COTIZACION_INGRESOS_REALES).flatMap((cotizacion) =>
    parametrosTipos(cotizacion.tipos)
  ),
  ...Object.values(RETA_PORCENTAJE_GASTOS_GENERICOS),
]

const FUNDAMENTOS = new Map<EvidenciaId, Fundamento>([
  ...EVIDENCIAS.map((evidencia) => [evidencia.id, evidencia] as const),
  ...FUNDAMENTOS_PENDIENTES.map(
    (fundamento) => [fundamento.id, fundamento] as const
  ),
])

export const buscarFundamento = (id: EvidenciaId): Fundamento | undefined =>
  FUNDAMENTOS.get(id)

export const esVerificada = (id: EvidenciaId): boolean =>
  FUNDAMENTOS.get(id)?.estado === "verificado_boe"
