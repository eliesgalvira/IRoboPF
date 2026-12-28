/**
 * Fechas civiles como cadenas ISO `AAAA-MM-DD`, comparables
 * lexicográficamente, sin depender del reloj ni de zonas horarias.
 */

export const esBisiesto = (anio: number): boolean =>
  (anio % 4 === 0 && anio % 100 !== 0) || anio % 400 === 0

export const diasDelAnio = (anio: number): number =>
  esBisiesto(anio) ? 366 : 365

const diasDelMes = (anio: number, mes: number): number =>
  [31, esBisiesto(anio) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][
    mes - 1
  ] ?? 31

const formatear = (anio: number, mes: number, dia: number): string =>
  `${String(anio).padStart(4, "0")}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`

const FORMATO_ISO = /^(\d{4})-(\d{2})-(\d{2})$/

/**
 * Fecha civil existente con formato `AAAA-MM-DD` (sin `""`, `2023-02-29` ni
 * `2024-13-01`). Solo así la comparación lexicográfica y el cómputo de plazos
 * equivalen a los del calendario.
 */
export const esFechaCivil = (fechaIso: string): boolean => {
  const partes = FORMATO_ISO.exec(fechaIso)
  if (partes === null) {
    return false
  }
  const anio = Number(partes[1])
  const mes = Number(partes[2])
  const dia = Number(partes[3])
  return mes >= 1 && mes <= 12 && dia >= 1 && dia <= diasDelMes(anio, mes)
}

/**
 * Vencimiento de un plazo fijado en años según el art. 5.1 del Código Civil:
 * se computa de fecha a fecha y, si en el mes del vencimiento no hay día
 * equivalente al inicial, el plazo expira el último día del mes
 * (29 de febrero + 1 año = 28 de febrero).
 */
export const vencimientoPlazoEnAnios = (
  fechaInicialIso: string,
  anios: number
): string => {
  const [anio = 0, mes = 1, dia = 1] = fechaInicialIso.split("-").map(Number)
  const anioVencimiento = anio + anios

  return formatear(
    anioVencimiento,
    mes,
    Math.min(dia, diasDelMes(anioVencimiento, mes))
  )
}
