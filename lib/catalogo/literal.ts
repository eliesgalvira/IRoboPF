// Lectura numérica de un literal publicado en una tabla o cláusula de tarifa
// (módulo Publicaciones). Separa la lectura literal de su interpretación: un
// literal sin lectura única no recibe importe, y su anclaje queda
// indeterminado hasta que alguien lo adjudique (contrato v2, I1).
import type Decimal from "decimal.js"

import { exacto } from "./escala"

// Rótulos y unidades («Hasta», «euros», «€», «%») y el cierre de la cita de
// una ley modificadora («.», «»») no forman parte del número.
const limpiar = (literal: string) =>
  literal
    .replace(/\b(?:hasta|euros)\b/gi, "")
    .replace(/[€%]|\(\s*\)/g, "")
    .trim()
    .replace(/[.»”"]+$/u, "")
    .trim()

// Admite, y nada más:
//  · miles con punto o con espacio, en grupos de tres y con un único signo;
//    decimales con coma («12.450,00», «12 450,00», «1.120,5»);
//  · un único punto seguido de uno o dos dígitos, que no puede separar miles,
//    como signo decimal («13.30»).
// Un mismo signo con dos funciones («1.120.50») no tiene lectura.
export const leerImportePublicado = (literal: string): Decimal | undefined => {
  const limpio = limpiar(literal)
  if (
    /^(?:\d{1,3}(?:([. \u00a0\u202f])\d{3}(?:\1\d{3})*)?|\d+)(?:,\d+)?$/.test(
      limpio
    )
  ) {
    return exacto(limpio.replace(/[. \u00a0\u202f]/g, "").replace(",", "."))
  }
  return /^\d+\.\d{1,2}$/.test(limpio) ? exacto(limpio) : undefined
}

// Último tramo sin límite superior.
export const esFinAbierto = (literal: string): boolean =>
  /^(?:resto|en adelante)$/i.test(limpiar(literal))

// Base o cuota de la primera fila sin imprimir (blanco o raya); solo puede
// valer 0 y solo en esa fila.
export const esVacioInicial = (literal: string): boolean =>
  /^[–—-]?$/.test(literal.trim())
