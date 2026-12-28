/**
 * Una liquidación que sigue a su entrada sin adelantarse nunca: mientras una
 * petición nueva está en marcha se ve la última respuesta, y una respuesta
 * que llega tarde no pisa a la de una petición posterior.
 */
import { createDeferred } from "solid-js"

export const diferida = <E, R>(
  entrada: () => E,
  ejecutar: (valor: E) => Promise<R>
) => createDeferred(() => ejecutar(entrada()))
