import { Effect, Schema } from "effect"

// Huella SHA-256 en hexadecimal en minúsculas: la identidad de unos bytes.
export const Sha256 = Schema.String.check(
  Schema.isPattern(/^[0-9a-f]{64}$/)
).pipe(Schema.brand("Sha256"))
export type Sha256 = typeof Sha256.Type

const hexadecimal = (resumen: ArrayBuffer): string =>
  Array.from(new Uint8Array(resumen), (octeto) =>
    octeto.toString(16).padStart(2, "0")
  ).join("")

// WebCrypto: la misma primitiva en Bun, Node y el navegador, de modo que una
// vista futura puede volver a calcular la huella de un facsímil sin otra
// implementación.
export const sha256 = (bytes: Uint8Array): Effect.Effect<Sha256> =>
  Effect.promise(() => crypto.subtle.digest("SHA-256", bytes.slice())).pipe(
    Effect.map((resumen) => Sha256.make(hexadecimal(resumen)))
  )

export const sha256Texto = (texto: string): Effect.Effect<Sha256> =>
  sha256(new TextEncoder().encode(texto))
