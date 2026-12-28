import { Option } from "effect"

/**
 * Fechas civiles como cadenas ISO `AAAA-MM-DD`, sin zona horaria ni `Date`.
 * Bastan comparaciones lexicográficas y el último día de cada mes.
 */

export type MesDelAnio = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12

export const MESES_DEL_ANIO: ReadonlyArray<MesDelAnio> = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12,
]

export interface FechaCivil {
  readonly anio: number
  readonly mes: number
  readonly dia: number
}

const FORMATO_ISO = /^(\d{4})-(\d{2})-(\d{2})$/

const esBisiesto = (anio: number) =>
  (anio % 4 === 0 && anio % 100 !== 0) || anio % 400 === 0

export const diasDelMes = (anio: number, mes: number): number =>
  [31, esBisiesto(anio) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][
    mes - 1
  ] ?? 0

/** Devuelve la fecha si la cadena es una fecha civil válida. */
export const leerFechaIso = (valor: string): Option.Option<FechaCivil> => {
  const partes = FORMATO_ISO.exec(valor)

  if (partes === null) {
    return Option.none()
  }

  const fecha = {
    anio: Number(partes[1]),
    mes: Number(partes[2]),
    dia: Number(partes[3]),
  }

  return fecha.mes >= 1 &&
    fecha.mes <= 12 &&
    fecha.dia >= 1 &&
    fecha.dia <= diasDelMes(fecha.anio, fecha.mes)
    ? Option.some(fecha)
    : Option.none()
}

export const aIso = ({ anio, dia, mes }: FechaCivil): string =>
  `${String(anio).padStart(4, "0")}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`

export const ultimoDiaDelMes = (anio: number, mes: number): string =>
  aIso({ anio, mes, dia: diasDelMes(anio, mes) })

/**
 * Aniversario a `anios` vista, de fecha a fecha. Si el mes de vencimiento no
 * tiene ese día (29 de febrero en año no bisiesto), vence el último día del
 * mes (art. 5.1 del Código Civil): nunca una fecha inexistente.
 */
export const aniversario = (fecha: FechaCivil, anios: number): FechaCivil => {
  const anio = fecha.anio + anios

  return {
    anio,
    mes: fecha.mes,
    dia: Math.min(fecha.dia, diasDelMes(anio, fecha.mes)),
  }
}

export const aniversarioIso = (fecha: FechaCivil, anios: number): string =>
  aIso(aniversario(fecha, anios))
