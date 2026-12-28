/**
 * Verificación criptográfica 100 % offline de `lib/procedencia/` para
 * `irobopf verificar-fuentes` y el tool MCP `verificar_fuentes`.
 *
 * Comprueba:
 * 1. SHA-256 del manifiesto (`lib/procedencia/manifiesto.json`) y coherencia
 *    estructural, aritmética y de vigencia.
 * 2. SHA-256 y tamaño de cada facsímil embebido en `lib/procedencia/facsimiles/`
 *    y ausencia de ficheros huérfanos.
 * 3. Integridad byte a byte de cada ficha sellada en `lib/procedencia/fichas/`.
 * 4. Opcionalmente (`--originales <dir>`), verificación completa SHA-256 de los
 *    originales BOE en disco y reproducción de facsímiles y literales.
 */
import { Effect, FileSystem, Path } from "effect"

import { capaFuentesEnDisco } from "../lib/procedencia/fuentes-disco"
import type { Hallazgo } from "../lib/procedencia/manifiesto"
import { ejecutarPuerta } from "../lib/procedencia/puerta"
import { sha256, type Sha256 } from "../lib/procedencia/sha256"
import type { Verificacion } from "../lib/procedencia/verificador"

export const RAIZ_PROCEDENCIA_POR_DEFECTO = decodeURIComponent(
  new URL("../lib/procedencia/", import.meta.url).pathname
)

export interface OpcionesVerificarFuentes {
  readonly raiz?: string
  readonly originales?: string | undefined
}

export interface InformeVerificacionFuentes {
  readonly ok: boolean
  readonly modo: "completo" | "sellado"
  readonly redUsada: false
  readonly manifiestoSha256: Sha256 | null
  readonly recuentos: {
    readonly documentosTotal: number
    readonly documentosVerificados: number
    readonly facsimilesTotal: number
    readonly facsimilesSelladosOk: number
    readonly pasajesTotal: number
    readonly pasajesVerificados: number
    readonly pasosTotal: number
    readonly fichasComprobadas: number
    readonly hallazgos: number
  }
  readonly estados: {
    readonly documentos: Readonly<Record<string, Verificacion>>
    readonly facsimiles: Readonly<Record<string, Verificacion>>
    readonly pasajes: Readonly<Record<string, Verificacion>>
    readonly pasos: Readonly<Record<string, Verificacion>>
  }
  readonly huellasPasos: Readonly<Record<string, Sha256>>
  readonly hallazgos: ReadonlyArray<Hallazgo>
}

const contarVerificados = (
  estados: Readonly<Record<string, Verificacion>>
): number => Object.values(estados).filter((e) => e === "verificado").length

export const verificarFuentesLocales = Effect.fn(
  "cli.verificarFuentesLocales"
)(function* (opciones: OpcionesVerificarFuentes = {}) {
  const fs = yield* FileSystem.FileSystem
  const path = yield* Path.Path
  const raiz = opciones.raiz ?? RAIZ_PROCEDENCIA_POR_DEFECTO

  const rutaManifiesto = path.join(raiz, "manifiesto.json")
  const existeManifiesto = yield* fs.exists(rutaManifiesto)
  const manifiestoSha256: Sha256 | null = existeManifiesto
    ? yield* fs.readFile(rutaManifiesto).pipe(Effect.flatMap(sha256))
    : null

  const informe = yield* ejecutarPuerta().pipe(
    // Punto de entrada de verificación: construye la capa en disco con las opciones recibidas.
    // @effect-diagnostics-next-line effect/strictEffectProvide:off
    Effect.provide(
      capaFuentesEnDisco({
        raiz,
        almacen: opciones.originales,
      })
    )
  )

  const facsimilesTotal = Object.keys(informe.facsimiles).length
  const facsimilesConFallo = new Set(
    informe.hallazgos
      .filter((h) => h.entidad.startsWith("facsimil:"))
      .map((h) => h.entidad)
  )
  const pasosTotal = Object.keys(informe.pasos).length
  const fichasConFallo = new Set(
    informe.hallazgos
      .filter(
        (h) =>
          h.codigo === "ficha-ausente" || h.codigo === "ficha-desactualizada"
      )
      .map((h) => h.entidad)
  )

  return {
    ok: informe.hallazgos.length === 0,
    modo: informe.modo,
    redUsada: false,
    manifiestoSha256,
    recuentos: {
      documentosTotal: Object.keys(informe.documentos).length,
      documentosVerificados: contarVerificados(informe.documentos),
      facsimilesTotal,
      facsimilesSelladosOk: Math.max(0, facsimilesTotal - facsimilesConFallo.size),
      pasajesTotal: Object.keys(informe.pasajes).length,
      pasajesVerificados: contarVerificados(informe.pasajes),
      pasosTotal,
      fichasComprobadas: Math.max(0, pasosTotal - fichasConFallo.size),
      hallazgos: informe.hallazgos.length,
    },
    estados: {
      documentos: informe.documentos,
      facsimiles: informe.facsimiles,
      pasajes: informe.pasajes,
      pasos: informe.pasos,
    },
    huellasPasos: informe.huellas,
    hallazgos: informe.hallazgos,
  } satisfies InformeVerificacionFuentes
})

export const formatearVerificacionMarkdown = (
  informe: InformeVerificacionFuentes
): string => {
  const lineas: Array<string> = [
    "# Verificación offline de fuentes BOE (`lib/procedencia/`)",
    "",
    `- **Estado:** ${informe.ok ? "OK (integridad verificada)" : "FALLO (hallazgos detectados)"}`,
    `- **Modo:** \`${informe.modo}\` (sin red)`,
    `- **SHA-256 manifiesto:** \`${informe.manifiestoSha256 ?? "ausente"}\``,
    `- **Documentos BOE:** ${informe.recuentos.documentosVerificados}/${informe.recuentos.documentosTotal} verificados contra originales`,
    `- **Facsímiles sellados:** ${informe.recuentos.facsimilesSelladosOk}/${informe.recuentos.facsimilesTotal} íntegros`,
    `- **Pasajes:** ${informe.recuentos.pasajesVerificados}/${informe.recuentos.pasajesTotal} verificados contra originales`,
    `- **Fichas selladas:** ${informe.recuentos.fichasComprobadas}/${informe.recuentos.pasosTotal} íntegras byte a byte`,
    `- **Hallazgos:** ${informe.recuentos.hallazgos}`,
    "",
  ]

  if (informe.hallazgos.length > 0) {
    lineas.push("## Hallazgos", "")
    for (const h of informe.hallazgos) {
      lineas.push(`- **\`${h.codigo}\`** · \`${h.entidad}\` — ${h.detalle}`)
    }
    lineas.push("")
  }

  return `${lineas.join("\n")}\n`
}
