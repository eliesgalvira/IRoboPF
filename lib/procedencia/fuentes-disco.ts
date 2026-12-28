import { Effect, FileSystem, Layer, Option, Path } from "effect"
import type { PlatformError } from "effect/PlatformError"

import type { Sha256 } from "./sha256"
import { FuentesDeVerificacion } from "./verificador"

const siExiste = <A>(efecto: Effect.Effect<A, PlatformError>) =>
  efecto.pipe(
    Effect.map(Option.some),
    Effect.catchIf(
      (error) => error.reason._tag === "NotFound",
      () => Effect.succeed(Option.none<A>())
    ),
    Effect.orDie
  )

// Almacén de originales direccionado por contenido: <almacen>/sha256/<hex>,
// la misma disposición que usan las demás herramientas de procedencia.
export const rutaEnAlmacen = (path: Path.Path, almacen: string, sha: string) =>
  path.join(almacen, "sha256", sha)

export const rutaDelRenderizador = () =>
  decodeURIComponent(
    new URL(import.meta.resolve("@hyzyla/pdfium/pdfium.wasm")).pathname
  )

// Fuentes sobre el sistema de ficheros: `raiz` es el directorio
// lib/procedencia; sin `almacen`, la verificación es sólo sellada.
export const capaFuentesEnDisco = (opciones: {
  readonly raiz: string
  readonly almacen: string | undefined
}) =>
  Layer.effect(
    FuentesDeVerificacion,
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem
      const path = yield* Path.Path
      const { raiz, almacen } = opciones
      return {
        hayAlmacen: almacen !== undefined,
        leerArtefacto: (ruta: string) =>
          siExiste(fs.readFile(path.join(raiz, ruta))),
        listarDirectorio: (ruta: string) =>
          siExiste(fs.readDirectory(path.join(raiz, ruta))).pipe(
            Effect.map((nombres) => Option.getOrElse(nombres, () => []).sort())
          ),
        leerOriginal: (sha: Sha256) =>
          almacen === undefined
            ? Effect.succeed(Option.none())
            : siExiste(fs.readFile(rutaEnAlmacen(path, almacen, sha))),
        leerRenderizador: fs.readFile(rutaDelRenderizador()).pipe(Effect.orDie),
      }
    })
  )
