/** Las cifras del texto, sin separador de miles ni ceros decimales: «1.200,00» → «1200». */
const cifras = (texto: string): ReadonlyArray<string> => [
  ...new Set(
    [...texto.matchAll(/\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?/g)].map(
      ([c]) =>
        c
          .replaceAll(".", "")
          .replace(/,(\d*?)0+$/, (_, d: string) => (d === "" ? "" : `,${d}`))
    )
  ),
]

/** Las cifras distintas de cada página de una transcripción que cierra cada página con «Página N». */
export const cifrasDeTranscripcion = (
  texto: string
): Readonly<Record<string, ReadonlyArray<string>>> =>
  Object.fromEntries(
    texto.split(/(?<=Página +\d+)\s/).flatMap((pagina) => {
      const numero = /Página +(\d+)$/.exec(pagina)?.[1]
      return numero === undefined ? [] : [[numero, cifras(pagina)] as const]
    })
  )
