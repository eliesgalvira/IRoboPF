/**
 * Traza normativa verificable de cada paso del cálculo de las bases.
 *
 * Cada paso declara sus importes en céntimos, las redacciones del BOE que
 * aplica (norma, bloque consolidado, precepto, norma que fijó la redacción y
 * fecha desde la que surte efectos) y un estado de verificación explícito:
 * `verificado_boe` solo cuando el texto consolidado del BOE sostiene la regla
 * y sus parámetros para ese ejercicio; `pendiente_verificacion` siempre con
 * motivo cuando algún elemento procede de una lectura operativa (Manual de la
 * AEAT, práctica administrativa), de una ambigüedad no resuelta o de un
 * ejercicio aún no devengado.
 */
import type { AnioFiscal } from "../../normativa/anio-fiscal"

export type EstadoVerificacion = "verificado_boe" | "pendiente_verificacion"

export type Verificacion =
  | { readonly estado: "verificado_boe" }
  | {
      readonly estado: "pendiente_verificacion"
      readonly motivos: ReadonlyArray<string>
    }

export const verificadoBoe: Verificacion = { estado: "verificado_boe" }

export const pendienteVerificacion = (motivo: string): Verificacion => ({
  estado: "pendiente_verificacion",
  motivos: [motivo],
})

export const combinarVerificaciones = (
  verificaciones: ReadonlyArray<Verificacion>
): Verificacion => {
  const motivos = unicos(
    verificaciones.flatMap((verificacion) =>
      verificacion.estado === "pendiente_verificacion"
        ? verificacion.motivos
        : []
    )
  )

  return motivos.length === 0
    ? verificadoBoe
    : { estado: "pendiente_verificacion", motivos }
}

/** Fecha del cotejo con el texto consolidado del BOE. */
export const FECHA_COTEJO_BOE = "2026-12-19"

export const NOTA_EJERCICIO_NO_DEVENGADO = `Ejercicio no devengado a la fecha del cotejo (${FECHA_COTEJO_BOE}); se aplica el texto consolidado vigente en esa fecha y el devengo es el 31 de diciembre (art. 12.2 LIRPF).`

export interface ReferenciaBoe {
  /** Identificador BOE de la norma consolidada, p. ej. `BOE-A-2006-20764`. */
  readonly norma: string
  readonly tituloNorma: string
  /** Id del bloque en la API de legislación consolidada (`a48`, `dtseptima`). */
  readonly bloque: string
  readonly precepto: string
  /** Norma que dio la redacción aplicada (versión del bloque consolidado). */
  readonly redaccion: string
  /** Fecha (ISO) desde la que la redacción surte efectos. */
  readonly aplicableDesde: string
}

export interface TestigoAeat {
  readonly manual: string
  readonly ubicacion: string
  readonly fuente: string
}

export interface ParametroNormativo<T> {
  readonly valor: T
  readonly referencias: ReadonlyArray<ReferenciaBoe>
  readonly verificacion: Verificacion
  readonly testigos: ReadonlyArray<TestigoAeat>
  readonly notas: ReadonlyArray<string>
}

export interface PasoTraza {
  /** Identificador estable del paso, p. ej. `compensacion.general.perdidas-ejercicio`. */
  readonly id: string
  readonly titulo: string
  readonly formula: string
  readonly importesCentimos: Readonly<Record<string, number>>
  readonly referencias: ReadonlyArray<ReferenciaBoe>
  readonly testigos: ReadonlyArray<TestigoAeat>
  readonly notas: ReadonlyArray<string>
  readonly verificacion: Verificacion
}

export const urlBloqueBoe = (referencia: ReferenciaBoe): string =>
  `https://www.boe.es/buscar/act.php?id=${referencia.norma}#${referencia.bloque}`

export const urlApiBloqueBoe = (referencia: ReferenciaBoe): string =>
  `https://www.boe.es/datosabiertos/api/legislacion-consolidada/id/${referencia.norma}/texto/bloque/${referencia.bloque}`

/**
 * Construye un paso a partir de los parámetros que usa: hereda sus
 * referencias, testigos, notas y verificación, y añade los propios del paso.
 * En un ejercicio no devengado a la fecha del cotejo el paso queda pendiente.
 */
export const construirPaso = ({
  anio,
  id,
  titulo,
  formula,
  importesCentimos,
  parametros = [],
  referencias = [],
  testigos = [],
  notas = [],
  verificaciones = [],
}: {
  readonly anio: AnioFiscal
  readonly id: string
  readonly titulo: string
  readonly formula: string
  readonly importesCentimos: Readonly<Record<string, number>>
  readonly parametros?: ReadonlyArray<ParametroNormativo<unknown>>
  readonly referencias?: ReadonlyArray<ReferenciaBoe>
  readonly testigos?: ReadonlyArray<TestigoAeat>
  readonly notas?: ReadonlyArray<string>
  readonly verificaciones?: ReadonlyArray<Verificacion>
}): PasoTraza => ({
  id,
  titulo,
  formula,
  importesCentimos,
  referencias: deduplicarReferencias([
    ...parametros.flatMap((parametro) => parametro.referencias),
    ...referencias,
  ]),
  testigos: deduplicarTestigos([
    ...parametros.flatMap((parametro) => parametro.testigos),
    ...testigos,
  ]),
  notas: unicos([
    ...parametros.flatMap((parametro) => parametro.notas),
    ...notas,
  ]),
  verificacion: combinarVerificaciones([
    ...parametros.map((parametro) => parametro.verificacion),
    ...verificaciones,
    ...(anio === 2026
      ? [pendienteVerificacion(NOTA_EJERCICIO_NO_DEVENGADO)]
      : []),
  ]),
})

const unicos = (textos: ReadonlyArray<string>): ReadonlyArray<string> => [
  ...new Set(textos),
]

const deduplicarReferencias = (
  referencias: ReadonlyArray<ReferenciaBoe>
): ReadonlyArray<ReferenciaBoe> => {
  const vistas = new Set<string>()

  return referencias.filter((referencia) => {
    const clave = `${referencia.norma}#${referencia.bloque}#${referencia.redaccion}#${referencia.precepto}`
    const repetida = vistas.has(clave)
    vistas.add(clave)
    return !repetida
  })
}

const deduplicarTestigos = (
  testigos: ReadonlyArray<TestigoAeat>
): ReadonlyArray<TestigoAeat> => {
  const vistos = new Set<string>()

  return testigos.filter((testigo) => {
    const clave = `${testigo.manual}#${testigo.ubicacion}`
    const repetido = vistos.has(clave)
    vistos.add(clave)
    return !repetido
  })
}
