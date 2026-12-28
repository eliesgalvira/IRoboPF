/**
 * Los facsímiles sellados viajan con el sitio como ficheros propios (nunca
 * incrustados en el JavaScript) y se piden sólo al abrir su cita.
 */
const URLS = import.meta.glob<string>(
  "../../lib/procedencia/facsimiles/*.{png,xml}",
  { query: "?url", import: "default", eager: true }
)

/** URL servida del facsímil `facsimiles/<sha256>.<ext>` de una referencia. */
export const urlDeFacsimil = (fichero: string): string | null =>
  URLS[`../../lib/procedencia/${fichero}`] ?? null

/** Espejo opcional de originales completos, direccionado por su huella. */
const ESPEJO = (import.meta.env.VITE_BOE_ARCHIVO_URL ?? "").replace(/\/+$/, "")

export const urlDeOriginal = (sha256: string): string | null =>
  ESPEJO === "" ? null : `${ESPEJO}/sha256/${sha256}`
