#!/usr/bin/env bun
/**
 * CLI local-first de IRoboPF:
 *   - `irobopf liquidar`          (JSON -> JSON / Markdown / XLSX)
 *   - `irobopf auditar`           (hechos + declaración externa -> JSON / Markdown)
 *   - `irobopf ley`               (consulta offline de procedencia BOE)
 *   - `irobopf verificar-fuentes` (verificación SHA-256 sin red de `lib/procedencia/`)
 *   - `irobopf mcp`               (servidor MCP local por stdio JSON-RPC 2.0)
 */
import { BunRuntime, BunServices } from "@effect/platform-bun"
import { Console, Effect, FileSystem, Layer, Option, Schema } from "effect"
import { Command, Flag } from "effect/unstable/cli"

import { CatalogoNormativo } from "../lib/catalogo/catalogo-normativo"
import { auditar } from "../lib/dominio/irpf/auditoria/auditar"
import {
  formatearAuditoriaMarkdown,
  formatearConsultaLegalMarkdown,
  formatearLiquidacionMarkdown,
} from "../lib/dominio/irpf/auditoria/formato-markdown"
import { construirGrafoProcedencia } from "../lib/dominio/irpf/auditoria/grafo-procedencia"
import { liquidarAnualUnificada } from "../lib/dominio/irpf/liquidar-anual-unificada"
import {
  aniosFiscalesLegacy,
  type AnioFiscal,
} from "../lib/dominio/normativa/anio-fiscal"
import { exportarBufferXlsxLiquidacionUnificada } from "../lib/export/auditoria-liquidacion-unificada"
import { consultarProcedenciaLegal } from "../lib/procedencia/consulta-pura"
import {
  decodificarTextoJsonEstricto,
  ErrorEntradaCli,
  parsearEntradaAuditoriaJson,
  parsearEntradaAuditoriaObjeto,
  parsearEntradaLiquidacionJson,
} from "./formato-entrada"
import { ejecutarServidorMcpStdio } from "./mcp-servidor"
import {
  proyectarAuditoriaJson,
  proyectarLiquidacionJson,
  serializarJsonSeguro,
} from "./serializar"
import {
  formatearVerificacionMarkdown,
  verificarFuentesLocales,
} from "./verificar-fuentes"

class ErrorCliIrobopf extends Schema.TaggedErrorClass<ErrorCliIrobopf>()(
  "ErrorCliIrobopf",
  {
    message: Schema.String,
  }
) {}

const leerStdinTexto = Effect.callback<string, ErrorCliIrobopf>((resume) => {
  const trozos: Array<string> = []
  const dec = new TextDecoder()
  const onData = (chunk: Uint8Array | string) => {
    trozos.push(typeof chunk === "string" ? chunk : dec.decode(chunk, { stream: true }))
  }
  const onEnd = () => {
    limpiar()
    resume(Effect.succeed(trozos.join("")))
  }
  const onError = (err: Error) => {
    limpiar()
    resume(Effect.fail(new ErrorCliIrobopf({ message: err.message })))
  }
  const limpiar = () => {
    process.stdin.off("data", onData)
    process.stdin.off("end", onEnd)
    process.stdin.off("error", onError)
  }
  process.stdin.on("data", onData)
  process.stdin.once("end", onEnd)
  process.stdin.once("error", onError)
  process.stdin.resume()
  return Effect.sync(limpiar)
})

const leerTextoDesdeArchivoOStdin = Effect.fn("cli.leerEntrada")(function* (
  ruta: Option.Option<string>
) {
  if (Option.isSome(ruta)) {
    const fs = yield* FileSystem.FileSystem
    return yield* fs.readFileString(ruta.value)
  }
  return yield* leerStdinTexto
})

const escribirSalidaTexto = Effect.fn("cli.escribirSalidaTexto")(function* (
  contenido: string,
  salida: Option.Option<string>
) {
  if (Option.isSome(salida)) {
    const fs = yield* FileSystem.FileSystem
    yield* fs.writeFileString(salida.value, contenido)
    return
  }
  yield* Effect.sync(() => {
    process.stdout.write(contenido.endsWith("\n") ? contenido : `${contenido}\n`)
  })
})

// ─── 1. irobopf liquidar ─────────────────────────────────────────────────────

const liquidarComando = Command.make(
  "liquidar",
  {
    entrada: Flag.string("entrada").pipe(
      Flag.withDescription("Fichero JSON con la entrada fiscal (si se omite, lee de stdin)"),
      Flag.optional
    ),
    formato: Flag.choice("formato", ["json", "md", "xlsx"]).pipe(
      Flag.withDescription("Formato de salida: json (defecto), md o xlsx"),
      Flag.withDefault("json")
    ),
    salida: Flag.string("salida").pipe(
      Flag.withDescription("Ruta de salida (obligatoria para --formato xlsx)"),
      Flag.optional
    ),
  },
  Effect.fn(function* ({ entrada, formato, salida }) {
    if (formato === "xlsx" && Option.isNone(salida)) {
      return yield* new ErrorCliIrobopf({
        message: "El formato `xlsx` requiere indicar `--salida <ruta.xlsx>`.",
      })
    }
    const texto = yield* leerTextoDesdeArchivoOStdin(entrada)
    const peticion = yield* parsearEntradaLiquidacionJson(texto)
    const liquidacion = yield* liquidarAnualUnificada(peticion)
    const grafo = construirGrafoProcedencia(liquidacion)

    if (formato === "xlsx") {
      if (Option.isNone(salida)) {
        return yield* new ErrorCliIrobopf({
          message: "El formato `xlsx` requiere indicar `--salida <ruta.xlsx>`.",
        })
      }
      const fs = yield* FileSystem.FileSystem
      const bytes = yield* exportarBufferXlsxLiquidacionUnificada(liquidacion)
      yield* fs.writeFile(salida.value, bytes)
      yield* Console.error(
        `XLSX de auditoría escrito en ${salida.value} (${bytes.length} bytes).`
      )
      return
    }

    const contenido =
      formato === "md"
        ? formatearLiquidacionMarkdown(liquidacion, grafo)
        : serializarJsonSeguro(proyectarLiquidacionJson(liquidacion, grafo))

    yield* escribirSalidaTexto(contenido, salida)
  })
).pipe(
  Command.withDescription(
    "Liquida el IRPF anual en local (JSON -> JSON, Markdown con citas BOE o XLSX)"
  )
)

// ─── 2. irobopf auditar ──────────────────────────────────────────────────────

const auditarComando = Command.make(
  "auditar",
  {
    entrada: Flag.string("entrada").pipe(
      Flag.withDescription(
        "Fichero JSON combinado con hechos + declaracionExterna (si se omiten --entrada y --hechos, lee de stdin)"
      ),
      Flag.optional
    ),
    hechos: Flag.string("hechos").pipe(
      Flag.withDescription("Fichero JSON de hechos/declaración (combinable con --externa)"),
      Flag.optional
    ),
    externa: Flag.string("externa").pipe(
      Flag.withDescription("Fichero JSON con la declaración externa a contrastar"),
      Flag.optional
    ),
    formato: Flag.choice("formato", ["json", "md"]).pipe(
      Flag.withDescription("Formato de salida: json (defecto) o md"),
      Flag.withDefault("json")
    ),
    salida: Flag.string("salida").pipe(
      Flag.withDescription("Ruta opcional de salida (por defecto stdout)"),
      Flag.optional
    ),
  },
  Effect.fn(function* ({ entrada, hechos, externa, formato, salida }) {
    let peticion
    if (Option.isSome(hechos) || Option.isSome(externa)) {
      if (Option.isNone(hechos) || Option.isNone(externa)) {
        return yield* new ErrorEntradaCli({
          motivo: "BanderasIncompletas",
          detalle:
            "Usa `--hechos <fichero> --externa <fichero>` juntos o `--entrada <fichero>`.",
        })
      }
      const fs = yield* FileSystem.FileSystem
      const hechosObj = yield* decodificarTextoJsonEstricto(
        yield* fs.readFileString(hechos.value),
        hechos.value
      )
      const externaObj = yield* decodificarTextoJsonEstricto(
        yield* fs.readFileString(externa.value),
        externa.value
      )
      peticion = yield* parsearEntradaAuditoriaObjeto({
        entrada: hechosObj,
        declaracionExterna: externaObj,
      })
    } else {
      const texto = yield* leerTextoDesdeArchivoOStdin(entrada)
      peticion = yield* parsearEntradaAuditoriaJson(texto)
    }

    const resultado = yield* auditar(peticion)
    const contenido =
      formato === "md"
        ? formatearAuditoriaMarkdown(resultado)
        : serializarJsonSeguro(proyectarAuditoriaJson(resultado))

    yield* escribirSalidaTexto(contenido, salida)
  })
).pipe(
  Command.withDescription(
    "Contrasta una declaración externa frente al motor separando divergencias raíz y arrastre en cascada"
  )
)

// ─── 3. irobopf ley ──────────────────────────────────────────────────────────

const leyComando = Command.make(
  "ley",
  {
    pasaje: Flag.string("pasaje").pipe(
      Flag.withDescription("Identificador de pasaje BOE sellado (p. ej. boe-a-2006-20764.a63.1.2021)"),
      Flag.optional
    ),
    casilla: Flag.string("casilla").pipe(
      Flag.withDescription("Número de casilla del Modelo 100 (p. ej. 0532, 0670, 460)"),
      Flag.optional
    ),
    articulo: Flag.string("articulo").pipe(
      Flag.withDescription("Artículo legal a consultar (p. ej. 63, 19.2, 81, 30)"),
      Flag.optional
    ),
    consulta: Flag.string("consulta").pipe(
      Flag.withDescription("Búsqueda textual libre sobre literales y referencias"),
      Flag.optional
    ),
    ejercicio: Flag.integer("ejercicio").pipe(
      Flag.withDescription("Ejercicio fiscal (2012–2026) para resolver casillas del Modelo 100"),
      Flag.withDefault(2025)
    ),
    formato: Flag.choice("formato", ["json", "md"]).pipe(
      Flag.withDescription("Formato de salida: json (defecto) o md"),
      Flag.withDefault("json")
    ),
  },
  Effect.fn(function* ({
    pasaje,
    casilla,
    articulo,
    consulta,
    ejercicio,
    formato,
  }) {
    if (!aniosFiscalesLegacy.includes(ejercicio as AnioFiscal)) {
      return yield* new ErrorCliIrobopf({
        message: `Ejercicio ${ejercicio} fuera de rango soportado (2012–2026).`,
      })
    }
    const p = Option.getOrUndefined(pasaje)
    const c = Option.getOrUndefined(casilla)
    const a = Option.getOrUndefined(articulo)
    const t = Option.getOrUndefined(consulta)

    const resultados = consultarProcedenciaLegal({
      ...(p === undefined ? {} : { pasaje: p }),
      ...(c === undefined ? {} : { casilla: c }),
      ...(a === undefined ? {} : { articulo: a }),
      ...(t === undefined ? {} : { texto: t }),
      ejercicio: ejercicio as AnioFiscal,
    })

    if (resultados.length === 0) {
      return yield* new ErrorCliIrobopf({
        message:
          "Sin coincidencias en `lib/procedencia/` para los criterios indicados (usa --pasaje, --casilla, --articulo o --consulta).",
      })
    }

    const contenido =
      formato === "md"
        ? formatearConsultaLegalMarkdown(resultados)
        : serializarJsonSeguro({ total: resultados.length, resultados })

    yield* escribirSalidaTexto(contenido, Option.none())
  })
).pipe(
  Command.withDescription(
    "Consulta offline pasajes BOE, casillas o artículos sobre `lib/procedencia/`"
  )
)

// ─── 4. irobopf verificar-fuentes ────────────────────────────────────────────

const verificarFuentesComando = Command.make(
  "verificar-fuentes",
  {
    originales: Flag.string("originales").pipe(
      Flag.withDescription(
        "Directorio opcional de originales BOE en disco (<dir>/sha256/<hex>)"
      ),
      Flag.optional
    ),
    raiz: Flag.string("raiz").pipe(
      Flag.withDescription(
        "Directorio raíz de procedencia sellada (por defecto lib/procedencia/)"
      ),
      Flag.optional
    ),
    formato: Flag.choice("formato", ["json", "md"]).pipe(
      Flag.withDescription("Formato de salida: json (defecto) o md"),
      Flag.withDefault("json")
    ),
  },
  Effect.fn(function* ({ originales, raiz, formato }) {
    const raizOpcional = Option.getOrUndefined(raiz)
    const informe = yield* verificarFuentesLocales({
      ...(raizOpcional === undefined ? {} : { raiz: raizOpcional }),
      originales: Option.getOrUndefined(originales),
    })
    const contenido =
      formato === "md"
        ? formatearVerificacionMarkdown(informe)
        : serializarJsonSeguro(informe)

    yield* escribirSalidaTexto(contenido, Option.none())

    if (!informe.ok) {
      yield* Console.error(
        `Verificación fallida: ${informe.hallazgos.length} hallazgo(s) de integridad en lib/procedencia/.`
      )
      yield* Effect.sync(() => {
        process.exitCode = 1
      })
    }
  })
).pipe(
  Command.withDescription(
    "Verifica sin red la integridad SHA-256 de manifiesto.json, facsímiles, fichas y originales opcionales"
  )
)

// ─── 5. irobopf mcp ──────────────────────────────────────────────────────────

const mcpComando = Command.make(
  "mcp",
  {},
  Effect.fn(function* () {
    yield* ejecutarServidorMcpStdio()
  })
).pipe(
  Command.withDescription(
    "Inicia el servidor MCP local por stdio (JSON-RPC 2.0, sin red) con tools liquidar, auditar, citar_ley y verificar_fuentes"
  )
)

// ─── Raíz CLI ────────────────────────────────────────────────────────────────

const capaCli = Layer.merge(BunServices.layer, CatalogoNormativo.layer)

Command.make("irobopf").pipe(
  Command.withDescription(
    "CLI local-first de IRoboPF: liquidación exacta, auditoría inversa con grafo de procedencia BOE y servidor MCP por stdio"
  ),
  Command.withSubcommands([
    liquidarComando,
    auditarComando,
    leyComando,
    verificarFuentesComando,
    mcpComando,
  ]),
  Command.run({ version: "0.0.1" }),
  // Punto de entrada de la CLI: compone y provee todas las capas una única vez.
  // @effect-diagnostics-next-line effect/strictEffectProvide:off
  Effect.provide(capaCli),
  BunRuntime.runMain
)
