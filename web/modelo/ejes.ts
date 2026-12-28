/**
 * Ejes de las gráficas: escalas lineales y marcas en números redondos. Los
 * importes de las marcas son rótulos del eje, no cifras fiscales: se
 * expresan en euros enteros.
 */

/** Pasos redondos en euros para los ejes de importes. */
const PASOS_EUROS = [
  100, 200, 250, 500, 1_000, 2_000, 2_500, 5_000, 10_000, 20_000, 25_000,
  50_000, 100_000, 200_000, 250_000, 500_000,
]

/** El paso redondo más pequeño que deja como mucho `maximo` marcas en `[desde, hasta]`. */
export const pasoRedondo = (
  desde: number,
  hasta: number,
  maximo: number
): number =>
  PASOS_EUROS.find((p) => (hasta - desde) / p <= maximo - 1) ??
  PASOS_EUROS[PASOS_EUROS.length - 1]!

/** Múltiplos de `paso` dentro de `[desde, hasta]`. */
export const marcas = (
  desde: number,
  hasta: number,
  paso: number
): ReadonlyArray<number> => {
  const salida: Array<number> = []
  for (let v = Math.ceil(desde / paso) * paso; v <= hasta; v += paso)
    salida.push(v)
  return salida
}

/** El dominio `[desde, hasta]` estirado hasta múltiplos de `paso` que incluyen el cero. */
export const dominioConCero = (
  desde: number,
  hasta: number,
  paso: number
): readonly [number, number] => [
  Math.floor(Math.min(0, desde) / paso) * paso,
  Math.max(paso, Math.ceil(Math.max(0, hasta) / paso) * paso),
]

/** Escala lineal de `[d0, d1]` a `[r0, r1]`. */
export const lineal =
  (d0: number, d1: number, r0: number, r1: number) => (v: number) =>
    d1 === d0 ? r0 : r0 + ((v - d0) / (d1 - d0)) * (r1 - r0)

/**
 * Techo del eje del tipo efectivo según el salario más alto del eje: fijo
 * antes de que llegue la curva, para que el marco no cambie al llegar. Solo
 * crece si una cifra lo supera.
 */
export const techoTipo = (salarioMaximoEuros: number, cifras: number) => {
  const base =
    salarioMaximoEuros <= 90_000
      ? 35
      : salarioMaximoEuros <= 150_000
        ? 40
        : salarioMaximoEuros <= 300_000
          ? 45
          : 50
  return Math.max(base, Math.ceil(cifras / 5) * 5)
}
