import type { AnioFiscal } from "../../normativa/anio-fiscal"
import type { PorGravamen } from "./modelo-cuota-general"

/** Precepto que justifica un paso del cálculo que no es una escala. */
export interface FundamentoNormativo {
  /** Cita legible: «LIRPF, art. 68.4.1.º a)». */
  readonly precepto: string
  readonly norma: string
  /** Norma que da la redacción vigente a 31 de diciembre del ejercicio. */
  readonly redaccion: string
  readonly url: string
  readonly sha256: string
}

/**
 * Preceptos de la Ley 35/2006 (BOE-A-2006-20764) que fijan cada operación de
 * la cuota general y de la deducción por rentas obtenidas en Ceuta o Melilla.
 * Cada bloque consolidado del BOE trae todas sus versiones; `redaccion` es la
 * aplicable al ejercicio y `sha256` la huella del XML descargado al corte
 * 2026-11-29.
 */
const LIRPF = "BOE-A-2006-20764"

const bloque = (
  precepto: string,
  id: string,
  sha256: string,
  redaccion: string
): FundamentoNormativo => ({
  precepto,
  norma: LIRPF,
  redaccion,
  url: `https://www.boe.es/datosabiertos/api/legislacion-consolidada/id/${LIRPF}/texto/bloque/${id}`,
  sha256,
})

// a64 y a75 se descargaron el 2026-12-19; su última versión entra en vigor el
// 3 de abril de 2025, antes del corte, y el resto de huellas del mismo día
// coinciden con las del corte.
const SHA = {
  a56: "7d6a2a2e28ca1b4ae5d44c1dd7166023d6355d4d26126be010b852045807f1b1",
  a63: "0f2c66867d3f7cfda7a02358adaac5e8e595109e83f6396e227e007b77ecca58",
  a64: "d3571da77e00a6974a19a7977691ccda7c742767b7cf984165abf66be584605f",
  a67: "020004909056862893953126bf68d0defc30b68b26de346a9ec4a24a61c7f91e",
  a68: "22dfa967b2c87d933194849f60d7a7d940003d4f6bbf60d29647fc4399d0b614",
  a74: "288663ec6c57bc457021ca853316ef0efb128c5abbc9a3676eca388d583a8a55",
  a75: "0b8a2d198460db71a7e0905b858dab2e3f79d33f212a9a84d05fe559d70453ce",
  a77: "1b7d074b5a73bc67eb6b6af3cbd91393049369d56078d10a915707453a4b4b84",
  da31: "5eacf5827958c25d4d1152115f7d85ab93fe6e790a3e71582cad1754120b3e9a",
  da35: "ef4587bb5f73d45a6e05ae621cd83b4a0d34e9a24aec9562d5fb7c90c9c747f9",
} as const

/** Art. 56.2: el mínimo forma parte de la base general hasta su importe. */
export const MINIMO_EN_BASE_GENERAL = bloque(
  "LIRPF, art. 56.2",
  "a56",
  SHA.a56,
  "BOE-A-2009-20375"
)

/** Art. 74.1: escala autonómica sobre la base menos escala sobre el mínimo. */
export const CUOTA_GENERAL_AUTONOMICA = bloque(
  "LIRPF, art. 74.1",
  "a74",
  SHA.a74,
  "BOE-A-2010-19703"
)

/**
 * Art. 63.1: escala estatal sobre la base menos escala sobre el mínimo. En
 * 2015 la escala es la de la DA 31.ª.1, añadida por el Real Decreto-ley
 * 9/2015 con efectos desde el 1 de enero de 2015.
 */
export const cuotaGeneralEstatal = (
  ejercicio: AnioFiscal
): FundamentoNormativo =>
  ejercicio === 2015
    ? bloque(
        "LIRPF, art. 63.1 y DA 31.ª.1",
        "datrigesimaprimera",
        SHA.da31,
        "BOE-A-2015-7765"
      )
    : bloque(
        "LIRPF, art. 63.1",
        "a63",
        SHA.a63,
        ejercicio <= 2014
          ? "BOE-A-2010-19703"
          : ejercicio <= 2020
            ? "BOE-A-2014-12327"
            : "BOE-A-2020-17339"
      )

/** DA 35.ª.1.a: gravamen complementario estatal de 2012, 2013 y 2014. */
export const complementoEstatal = (
  ejercicio: AnioFiscal
): FundamentoNormativo =>
  bloque(
    "LIRPF, DA 35.ª.1.a",
    "datrigesimaquinta",
    SHA.da35,
    ejercicio === 2014 ? "BOE-A-2013-13616" : "BOE-A-2012-8745"
  )

/** Art. 68.4: deducción por rentas obtenidas en Ceuta o Melilla. */
export const deduccionCeutaMelilla = (
  ejercicio: AnioFiscal
): FundamentoNormativo =>
  bloque(
    "LIRPF, art. 68.4",
    "a68",
    SHA.a68,
    ejercicio === 2012
      ? "BOE-A-2011-20638"
      : ejercicio <= 2014
        ? "BOE-A-2013-10074"
        : ejercicio <= 2017
          ? "BOE-A-2014-12327"
          : ejercicio <= 2022
            ? "BOE-A-2018-9268"
            : ejercicio <= 2025
              ? "BOE-A-2022-21739"
              : "BOE-A-2026-20823"
  )

/**
 * Arts. 64 y 75: escala separada de las anualidades por alimentos a los
 * hijos. Redacción vigente al devengo: la original (art. 64) y la de la Ley
 * 22/2009 (art. 75) hasta 2014; la Ley 26/2014 desde el 1 de enero de 2015,
 * que sube el incremento del mínimo de 1.600 a 1.980 € y excluye a los hijos
 * que dan derecho al mínimo por descendientes; y la Ley Orgánica 1/2025
 * desde el 3 de abril de 2025, que remite a las anualidades del art. 7.k.
 */
export const anualidadesAlimentosHijos = (
  devengo: string
): PorGravamen<FundamentoNormativo> => {
  const desde2015 = devengo >= "2015-01-01"
  const desdeLo2025 = devengo >= "2025-04-03"
  const redaccion = (hasta2014: string) =>
    desdeLo2025 ? "BOE-A-2025-76" : desde2015 ? "BOE-A-2014-12327" : hasta2014
  return {
    estatal: bloque(
      "LIRPF, art. 64",
      "a64",
      SHA.a64,
      redaccion("BOE-A-2006-20764")
    ),
    autonomico: bloque(
      "LIRPF, art. 75",
      "a75",
      SHA.a75,
      redaccion("BOE-A-2009-20375")
    ),
  }
}

/** Fundamento de otro bloque consolidado de la LIRPF, con la huella de su XML. */
export const fundamentoLirpf = bloque

const redaccionReparto = (ejercicio: AnioFiscal) =>
  ejercicio === 2012
    ? "BOE-A-2009-20375"
    : ejercicio <= 2014
      ? "BOE-A-2013-10074"
      : "BOE-A-2014-12327"

/**
 * Arts. 67.1.b y 77.1: el 50 % del importe total de la deducción del art.
 * 68.4 minora la cuota íntegra estatal y el otro 50 % la autonómica.
 */
export const repartoDeduccion = (ejercicio: AnioFiscal) => ({
  estatal: bloque(
    "LIRPF, art. 67.1.b",
    "a67",
    SHA.a67,
    ejercicio === 2026 ? "BOE-A-2026-20823" : redaccionReparto(ejercicio)
  ),
  autonomico: bloque(
    ejercicio <= 2012 ? "LIRPF, art. 77.1.b" : "LIRPF, art. 77.1.a",
    "a77",
    SHA.a77,
    redaccionReparto(ejercicio)
  ),
})

/**
 * Arts. 67.2 y 77.2: la cuota líquida de cada gravamen no puede ser negativa.
 * El apartado no cambia en ninguna redacción de 2012 a 2026; se cita la
 * vigente al devengo, la misma que la del reparto del apartado 1.
 */
export const cuotaLiquidaNoNegativa = (ejercicio: AnioFiscal) => ({
  estatal: bloque(
    "LIRPF, art. 67.2",
    "a67",
    SHA.a67,
    ejercicio === 2026 ? "BOE-A-2026-20823" : redaccionReparto(ejercicio)
  ),
  autonomico: bloque(
    "LIRPF, art. 77.2",
    "a77",
    SHA.a77,
    redaccionReparto(ejercicio)
  ),
})
