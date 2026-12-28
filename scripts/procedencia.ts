import { BunRuntime, BunServices } from "@effect/platform-bun"
import {
  Config,
  Console,
  Effect,
  FileSystem,
  Option,
  Path,
  Result,
  Schedule,
  Schema,
} from "effect"
import { Command, Flag } from "effect/unstable/cli"
import { FetchHttpClient, HttpClient } from "effect/unstable/http"

import { rutaDeFacsimil } from "../lib/procedencia/contrato"
import { renderizarRecorte } from "../lib/procedencia/facsimil-pdf"
import { serializarFicha, rutaDeFicha } from "../lib/procedencia/ficha"
import {
  capaFuentesEnDisco,
  rutaDelRenderizador,
  rutaEnAlmacen,
} from "../lib/procedencia/fuentes-disco"
import { decodificarManifiesto } from "../lib/procedencia/manifiesto"
import { ejecutarPuerta, generarFichas } from "../lib/procedencia/puerta"
import { sha256 } from "../lib/procedencia/sha256"
import { type Informe, verificar } from "../lib/procedencia/verificador"

class ProcedenciaRechazada extends Schema.TaggedErrorClass<ProcedenciaRechazada>()(
  "ProcedenciaRechazada",
  { message: Schema.String }
) {}

const RAIZ = decodeURIComponent(
  new URL("../lib/procedencia/", import.meta.url).pathname
)

const almacenOpcional = Flag.string("almacen").pipe(
  Flag.withDescription(
    "Almacén de originales direccionado por contenido (<almacen>/sha256/<hex>)"
  ),
  Flag.withFallbackConfig(Config.string("PROCEDENCIA_ALMACEN")),
  Flag.optional
)

const exigirAlmacen = (almacen: Option.Option<string>) =>
  Option.match(almacen, {
    onNone: () =>
      Effect.fail(
        new ProcedenciaRechazada({
          message:
            "falta --almacen (o PROCEDENCIA_ALMACEN): obtén los originales con «procedencia obtener --almacen <dir>»",
        })
      ),
    onSome: Effect.succeed,
  })

const leerManifiesto = Effect.fn("procedencia.cli.leerManifiesto")(
  function* () {
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const texto = yield* fs.readFileString(path.join(RAIZ, "manifiesto.json"))
    const manifiesto = decodificarManifiesto(texto)
    if (Result.isFailure(manifiesto)) {
      return yield* new ProcedenciaRechazada({
        message: manifiesto.failure.detalle,
      })
    }
    return manifiesto.success
  }
)

const informar = Effect.fn("procedencia.cli.informar")(function* (
  informe: Informe
) {
  yield* Console.log(`modo ${informe.modo}`)
  for (const [id, estado] of Object.entries(informe.pasos)) {
    yield* Console.log(
      `  paso ${id}: ${estado} (huella ${informe.huellas[id] ?? "—"})`
    )
  }
  const contar = (estados: Readonly<Record<string, string>>) =>
    Object.values(estados).filter((e) => e === "verificado").length
  yield* Console.log(
    `  documentos verificados ${contar(informe.documentos)}/${Object.keys(informe.documentos).length}, ` +
      `facsímiles ${contar(informe.facsimiles)}/${Object.keys(informe.facsimiles).length}, ` +
      `pasajes ${contar(informe.pasajes)}/${Object.keys(informe.pasajes).length}`
  )
  for (const { codigo, entidad, detalle } of informe.hallazgos) {
    yield* Console.error(`  ✗ ${codigo} · ${entidad} · ${detalle}`)
  }
})

const verificarComando = Command.make(
  "verificar",
  {
    almacen: almacenOpcional,
    sinOriginales: Flag.boolean("sin-originales").pipe(
      Flag.withDescription(
        "Comprueba sólo lo sellado en el repositorio; nada queda verificado (todo incompleto)"
      )
    ),
  },
  Effect.fn(function* ({ almacen, sinOriginales }) {
    if (Option.isNone(almacen) && !sinOriginales) {
      yield* exigirAlmacen(almacen)
    }
    const informe = yield* ejecutarPuerta().pipe(
      // La capa depende de las banderas del comando: este es su punto de entrada.
      // @effect-diagnostics-next-line effect/strictEffectProvide:off
      Effect.provide(
        capaFuentesEnDisco({
          raiz: RAIZ,
          almacen: Option.getOrUndefined(almacen),
        })
      )
    )
    yield* informar(informe)
    if (informe.hallazgos.length > 0) {
      return yield* new ProcedenciaRechazada({
        message: `${informe.hallazgos.length} hallazgos: la procedencia no se sostiene`,
      })
    }
  })
).pipe(
  Command.withDescription(
    "Falla en cerrado si un byte de un original, facsímil, literal, localizador o ficha no es el sellado"
  )
)

const obtenerComando = Command.make(
  "obtener",
  { almacen: almacenOpcional },
  Effect.fn(function* ({ almacen }) {
    const destino = yield* exigirAlmacen(almacen)
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    const cliente = (yield* HttpClient.HttpClient).pipe(
      HttpClient.filterStatusOk
    )
    const manifiesto = yield* leerManifiesto()
    for (const [sha, documento] of Object.entries(manifiesto.documentos)) {
      const ruta = rutaEnAlmacen(path, destino, sha)
      if (yield* fs.exists(ruta)) {
        const actual = yield* fs.readFile(ruta)
        if ((yield* sha256(actual)) === sha) {
          yield* Console.log(
            `= ${sha} ${documento.idOficial} (${documento.formato}) ya está`
          )
          continue
        }
      }
      const bytes = yield* cliente
        .get(documento.url, {
          headers:
            documento.formato === "xml" ? { accept: "application/xml" } : {},
        })
        .pipe(
          Effect.flatMap((respuesta) => respuesta.arrayBuffer),
          Effect.map((buffer) => new Uint8Array(buffer)),
          Effect.timeout("2 minutes"),
          Effect.retry(
            Schedule.exponential("1 second").pipe(
              Schedule.both(Schedule.recurs(3))
            )
          )
        )
      const huella = yield* sha256(bytes)
      if (huella !== sha || bytes.length !== documento.bytes) {
        // Otra edición (u otros bytes) en la misma URL: no se guarda nada.
        return yield* new ProcedenciaRechazada({
          message: `${documento.url} sirve ${bytes.length} bytes con SHA-256 ${huella}; el manifiesto sella ${documento.bytes} bytes con ${sha}`,
        })
      }
      yield* fs.makeDirectory(path.dirname(ruta), { recursive: true })
      const temporal = `${ruta}.parcial`
      yield* fs.writeFile(temporal, bytes)
      yield* fs.rename(temporal, ruta)
      yield* Console.log(
        `+ ${sha} ${documento.idOficial} (${documento.formato}) ${bytes.length} bytes`
      )
    }
  })
).pipe(
  Command.withDescription(
    "Descarga cada documento del manifiesto de su URL oficial y lo guarda sólo si su SHA-256 y su tamaño son los sellados"
  )
)

const sellarComando = Command.make(
  "sellar",
  { almacen: almacenOpcional },
  Effect.fn(function* ({ almacen }) {
    const directorio = yield* exigirAlmacen(almacen)
    const fs = yield* FileSystem.FileSystem
    const path = yield* Path.Path
    // Los facsímiles sólo dependen de la receta; la coherencia del resto la
    // comprueba la verificación de después.
    const manifiesto = yield* leerManifiesto()
    const wasm = yield* fs.readFile(rutaDelRenderizador())
    const huellaWasm = yield* sha256(wasm)
    let cambios = 0
    if (huellaWasm !== manifiesto.herramientas.renderizadoPdf.wasmSha256) {
      yield* Console.log(
        `  herramientas.renderizadoPdf.wasmSha256 = ${huellaWasm}`
      )
      cambios++
    }
    for (const [id, facsimil] of Object.entries(manifiesto.facsimiles)) {
      const original = yield* fs.readFile(
        rutaEnAlmacen(path, directorio, facsimil.documento)
      )
      const bytes =
        facsimil.tipo === "recorte-pdf"
          ? (yield* renderizarRecorte(
              wasm,
              original,
              facsimil.pagina,
              facsimil.encuadre,
              facsimil.escala
            )).png
          : original.slice(facsimil.inicio, facsimil.fin)
      const huella = yield* sha256(bytes)
      const ruta = path.join(
        RAIZ,
        rutaDeFacsimil({ ...facsimil, sha256: huella })
      )
      yield* fs.makeDirectory(path.dirname(ruta), { recursive: true })
      yield* fs.writeFile(ruta, bytes)
      const bytesDeclarados =
        facsimil.tipo === "recorte-pdf" ? facsimil.bytes : bytes.length
      if (huella !== facsimil.sha256 || bytes.length !== bytesDeclarados) {
        yield* Console.log(
          `  facsimiles.${id}: sha256 = ${huella}, bytes = ${bytes.length}`
        )
        cambios++
      }
    }
    if (cambios > 0) {
      return yield* new ProcedenciaRechazada({
        message: `${cambios} valores del manifiesto no son los derivados: revísalos contra los facsímiles y actualízalo`,
      })
    }
    const informe = yield* verificar().pipe(
      // La capa depende de las banderas del comando: este es su punto de entrada.
      // @effect-diagnostics-next-line effect/strictEffectProvide:off
      Effect.provide(capaFuentesEnDisco({ raiz: RAIZ, almacen: directorio }))
    )
    yield* informar(informe)
    const fichas = generarFichas(informe)
    if (Result.isFailure(fichas)) {
      return yield* new ProcedenciaRechazada({ message: fichas.failure })
    }
    for (const [id, ficha] of fichas.success) {
      const ruta = path.join(RAIZ, rutaDeFicha(id))
      yield* fs.makeDirectory(path.dirname(ruta), { recursive: true })
      yield* fs.writeFileString(ruta, serializarFicha(ficha))
      yield* Console.log(`  ficha ${rutaDeFicha(id)} → ${ficha.ruta}`)
    }
  })
).pipe(
  Command.withDescription(
    "Vuelve a derivar los facsímiles de los originales y, si el manifiesto los recoge, genera las fichas documentales"
  )
)

Command.make("procedencia").pipe(
  Command.withDescription(
    "Procedencia documental verificable: documento oficial con SHA-256, localizador exacto, facsímil reproducible y ficha por paso"
  ),
  Command.withSubcommands([obtenerComando, verificarComando, sellarComando]),
  Command.run({ version: "1" }),
  Effect.provide([BunServices.layer, FetchHttpClient.layer]),
  BunRuntime.runMain
)
