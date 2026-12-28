/**
 * Servidor MCP local por stdio (JSON-RPC 2.0, NDJSON) para IRoboPF.
 *
 * - Cero dependencias de red: todos los datos fiscales y las verificaciones
 *   permanecen en la máquina local.
 * - Reutiliza exactamente la misma capa pura del motor IRPF y `lib/procedencia/`.
 * - Expone 4 tools: `liquidar`, `auditar`, `citar_ley`, `verificar_fuentes`.
 */
import { Cause, Effect, Exit, Result } from "effect"

import {
  auditar,
  type ErrorAuditoriaDeclaracion,
} from "../lib/dominio/irpf/auditoria/auditar"
import {
  formatearAuditoriaMarkdown,
  formatearConsultaLegalMarkdown,
  formatearLiquidacionMarkdown,
} from "../lib/dominio/irpf/auditoria/formato-markdown"
import { construirGrafoProcedencia } from "../lib/dominio/irpf/auditoria/grafo-procedencia"
import { liquidarAnualUnificada } from "../lib/dominio/irpf/liquidar-anual-unificada"
import { CatalogoNormativo } from "../lib/catalogo/catalogo-normativo"
import { aniosFiscalesLegacy, type AnioFiscal } from "../lib/dominio/normativa/anio-fiscal"
import { consultarProcedenciaLegal } from "../lib/procedencia/consulta-pura"
import { leerJsonEstricto } from "../lib/procedencia/json-estricto"
import {
  parsearEntradaAuditoriaObjeto,
  parsearEntradaLiquidacionObjeto,
  type ErrorEntradaCli,
} from "./formato-entrada"
import {
  normalizarParaJson,
  proyectarAuditoriaJson,
  proyectarLiquidacionJson,
  serializarJsonSeguro,
} from "./serializar"
import {
  formatearVerificacionMarkdown,
  verificarFuentesLocales,
} from "./verificar-fuentes"

const PROTOCOLO_POR_DEFECTO = "2025-03-26"
const PROTOCOLOS_SOPORTADOS = new Set([
  "2024-11-05",
  "2025-03-26",
  "2025-06-18",
])

interface JsonRpcRespuestaExito {
  readonly jsonrpc: "2.0"
  readonly id: string | number | null
  readonly result: unknown
}

interface JsonRpcRespuestaError {
  readonly jsonrpc: "2.0"
  readonly id: string | number | null
  readonly error: {
    readonly code: number
    readonly message: string
    readonly data?: unknown
  }
}

export type JsonRpcRespuesta = JsonRpcRespuestaExito | JsonRpcRespuestaError

export const HERRAMIENTAS_MCP = [
  {
    name: "liquidar",
    description:
      "Liquida el IRPF anual en local con aritmética exacta BigInt y devuelve cada cifra acompañada de su regla legal BOE, entradas y grafo de procedencia (JSON o Markdown).",
    inputSchema: {
      type: "object",
      properties: {
        declaracion: {
          type: "object",
          description:
            "Declaración anual unificada (`_tag`: 'General' | 'ConActividad', `hechos`, `pagosACuenta?`).",
        },
        hechos: {
          type: "object",
          description:
            "Forma abreviada equivalente a `declaracion: { _tag: 'General', hechos }`.",
        },
        pagosACuenta: {
          type: "array",
          description: "Pagos a cuenta certificados (cuando se usa la forma abreviada `hechos`).",
        },
        cierre: {
          type: "object",
          description: "Opciones de cierre de cuota diferencial (maternidad art. 81, art. 81 bis, doble imposición).",
        },
        formato: {
          type: "string",
          enum: ["json", "md"],
          description: "Formato de la respuesta textual (`json` por defecto o `md`).",
        },
      },
    },
  },
  {
    name: "auditar",
    description:
      "Audita una declaración externa (gestoría o Renta WEB) frente al motor oficial mediante diff topológico del DAG, separando divergencias raíz de divergencias derivadas en cascada con citas BOE e hipótesis ordenadas.",
    inputSchema: {
      type: "object",
      required: ["declaracionExterna"],
      properties: {
        entrada: {
          type: "object",
          description: "Entrada completa de liquidación (`declaracion`, `cierre?`).",
        },
        declaracion: {
          type: "object",
          description: "Declaración anual unificada alternativa a `entrada`.",
        },
        hechos: {
          type: "object",
          description: "Hechos fiscales en forma abreviada alternativa a `entrada`.",
        },
        pagosACuenta: {
          type: "array",
          description: "Pagos a cuenta certificados cuando se usa `hechos`.",
        },
        cierre: {
          type: "object",
          description: "Opciones de cierre de cuota diferencial.",
        },
        declaracionExterna: {
          type: "object",
          description:
            "Declaración externa a contrastar (`origen?`, `ejercicio?`, `casillas?`, `hitos?`).",
        },
        formato: {
          type: "string",
          enum: ["json", "md"],
          description: "Formato de la respuesta textual (`json` por defecto o `md`).",
        },
      },
    },
  },
  {
    name: "citar_ley",
    description:
      "Consulta sin red sobre `lib/procedencia/` por pasaje BOE, casilla del Modelo 100, artículo o texto y devuelve literal legal, vigencia, URL oficial boe.es, SHA-256 y facsímil.",
    inputSchema: {
      type: "object",
      properties: {
        pasaje: {
          type: "string",
          description: "Identificador de pasaje sellado (p. ej. `boe-a-2006-20764.a63.1.2021`).",
        },
        casilla: {
          type: "string",
          description: "Número de casilla del Modelo 100 (p. ej. `0532`, `0670`, `460`).",
        },
        articulo: {
          type: "string",
          description: "Artículo o precepto (p. ej. `art. 63`, `19.2`, `81`, `30`).",
        },
        texto: {
          type: "string",
          description: "Búsqueda textual libre sobre literales y referencias selladas.",
        },
        ejercicio: {
          type: "integer",
          description: "Ejercicio fiscal (2012–2026) para resolver casillas del Modelo 100 (por defecto 2025).",
        },
        formato: {
          type: "string",
          enum: ["json", "md"],
          description: "Formato de la respuesta textual (`json` por defecto o `md`).",
        },
      },
    },
  },
  {
    name: "verificar_fuentes",
    description:
      "Verifica sin red la integridad criptográfica SHA-256 de `lib/procedencia/manifiesto.json`, facsímiles embebidos, fichas selladas y opcionalmente originales BOE en disco.",
    inputSchema: {
      type: "object",
      properties: {
        originales: {
          type: "string",
          description: "Ruta opcional a un almacén local de originales BOE (`<dir>/sha256/<hex>`).",
        },
        formato: {
          type: "string",
          enum: ["json", "md"],
          description: "Formato de la respuesta textual (`json` por defecto o `md`).",
        },
      },
    },
  },
] as const

const esObjeto = (valor: unknown): valor is Record<string, unknown> =>
  valor !== null && typeof valor === "object" && !Array.isArray(valor)

const exitoRpc = (
  id: string | number | null,
  result: unknown
): JsonRpcRespuestaExito => ({
  jsonrpc: "2.0",
  id,
  result,
})

const errorRpc = (
  id: string | number | null,
  code: number,
  message: string,
  data?: unknown
): JsonRpcRespuestaError => ({
  jsonrpc: "2.0",
  id,
  error: data === undefined ? { code, message } : { code, message, data },
})

const respuestaToolExito = (
  texto: string,
  structuredContent: unknown
) => ({
  content: [{ type: "text", text: texto }],
  structuredContent: normalizarParaJson(structuredContent),
  isError: false,
})

const respuestaToolError = (mensaje: string, detalle?: unknown) => ({
  content: [{ type: "text", text: mensaje }],
  ...(detalle === undefined
    ? {}
    : { structuredContent: normalizarParaJson(detalle) }),
  isError: true,
})

const describirErrorDominio = (
  error: ErrorEntradaCli | ErrorAuditoriaDeclaracion | unknown
): string => {
  if (esObjeto(error)) {
    const tag = typeof error._tag === "string" ? error._tag : "Error"
    const detalle =
      typeof error.detalle === "string"
        ? error.detalle
        : typeof error.message === "string"
          ? error.message
          : serializarJsonSeguro(error, 0)
    return `${tag}: ${detalle}`
  }
  return String(error)
}

const ejecutarHerramientaMcp = Effect.fn("mcp.ejecutarHerramienta")(function* (
  nombre: string,
  argumentos: Record<string, unknown>
) {
  const formato = argumentos.formato === "md" ? "md" : "json"

  switch (nombre) {
    case "liquidar": {
      const resultado = yield* Effect.exit(
        Effect.gen(function* () {
          const entrada = yield* parsearEntradaLiquidacionObjeto(argumentos)
          const liquidacion = yield* liquidarAnualUnificada(entrada)
          const grafo = construirGrafoProcedencia(liquidacion)
          const estructurado = proyectarLiquidacionJson(liquidacion, grafo)
          const texto =
            formato === "md"
              ? formatearLiquidacionMarkdown(liquidacion, grafo)
              : serializarJsonSeguro(estructurado)
          return respuestaToolExito(texto, estructurado)
        })
      )
      return Exit.isSuccess(resultado)
        ? resultado.value
        : respuestaToolError(
            describirErrorDominio(Cause.squash(resultado.cause))
          )
    }

    case "auditar": {
      const resultado = yield* Effect.exit(
        Effect.gen(function* () {
          const peticion = yield* parsearEntradaAuditoriaObjeto(argumentos)
          const auditoria = yield* auditar(peticion)
          const estructurado = proyectarAuditoriaJson(auditoria)
          const texto =
            formato === "md"
              ? formatearAuditoriaMarkdown(auditoria)
              : serializarJsonSeguro(estructurado)
          return respuestaToolExito(texto, estructurado)
        })
      )
      return Exit.isSuccess(resultado)
        ? resultado.value
        : respuestaToolError(
            describirErrorDominio(Cause.squash(resultado.cause))
          )
    }

    case "citar_ley": {
      const ejercicioCrudo = argumentos.ejercicio
      let ejercicio: AnioFiscal = 2025
      if (ejercicioCrudo !== undefined) {
        if (
          typeof ejercicioCrudo !== "number" ||
          !aniosFiscalesLegacy.includes(ejercicioCrudo as AnioFiscal)
        ) {
          return respuestaToolError(
            "El parámetro `ejercicio` debe ser un año fiscal entre 2012 y 2026."
          )
        }
        ejercicio = ejercicioCrudo as AnioFiscal
      }

      const pasaje =
        typeof argumentos.pasaje === "string" ? argumentos.pasaje : undefined
      const casilla =
        typeof argumentos.casilla === "string" ? argumentos.casilla : undefined
      const articulo =
        typeof argumentos.articulo === "string"
          ? argumentos.articulo
          : undefined
      const textoQuery =
        typeof argumentos.texto === "string" ? argumentos.texto : undefined

      const resultados = consultarProcedenciaLegal({
        ...(pasaje === undefined ? {} : { pasaje }),
        ...(casilla === undefined ? {} : { casilla }),
        ...(articulo === undefined ? {} : { articulo }),
        ...(textoQuery === undefined ? {} : { texto: textoQuery }),
        ejercicio,
      })

      if (resultados.length === 0) {
        return respuestaToolError(
          "No se encontró ningún pasaje BOE o casilla del Modelo 100 para esa consulta."
        )
      }

      const estructurado = {
        total: resultados.length,
        resultados,
      }
      const texto =
        formato === "md"
          ? formatearConsultaLegalMarkdown(resultados)
          : serializarJsonSeguro(estructurado)
      return respuestaToolExito(texto, estructurado)
    }

    case "verificar_fuentes": {
      const originales =
        typeof argumentos.originales === "string" &&
        argumentos.originales.trim() !== ""
          ? argumentos.originales.trim()
          : undefined
      const informe = yield* verificarFuentesLocales({ originales })
      const texto =
        formato === "md"
          ? formatearVerificacionMarkdown(informe)
          : serializarJsonSeguro(informe)
      return {
        content: [{ type: "text", text: texto }],
        structuredContent: normalizarParaJson(informe),
        isError: !informe.ok,
      }
    }

    default:
      return null
  }
})

/**
 * Procesa una única línea JSON-RPC 2.0 recibida por stdio.
 * Devuelve `null` para notificaciones (sin `id`), o la respuesta JSON-RPC.
 */
export const procesarLineaMcp = Effect.fn("mcp.procesarLinea")(function* (
  linea: string
) {
  const recortada = linea.trim()
  if (recortada === "") return null

  const jsonRes = leerJsonEstricto(recortada)
  if (Result.isFailure(jsonRes)) {
    return errorRpc(null, -32700, "Parse error: JSON inválido")
  }

  const mensaje = jsonRes.success
  if (!esObjeto(mensaje) || mensaje.jsonrpc !== "2.0") {
    return errorRpc(null, -32600, "Invalid Request: se requiere jsonrpc 2.0")
  }

  const tieneId = "id" in mensaje && mensaje.id !== undefined
  const id: string | number | null =
    typeof mensaje.id === "string" || typeof mensaje.id === "number"
      ? mensaje.id
      : null

  if (typeof mensaje.method !== "string") {
    return tieneId
      ? errorRpc(id, -32600, "Invalid Request: falta `method`")
      : null
  }

  // Notificaciones sin id: no producen respuesta
  if (!tieneId) {
    return null
  }

  const params = esObjeto(mensaje.params) ? mensaje.params : {}

  switch (mensaje.method) {
    case "initialize": {
      const solicitada =
        typeof params.protocolVersion === "string"
          ? params.protocolVersion
          : PROTOCOLO_POR_DEFECTO
      const protocolVersion = PROTOCOLOS_SOPORTADOS.has(solicitada)
        ? solicitada
        : PROTOCOLO_POR_DEFECTO
      return exitoRpc(id, {
        protocolVersion,
        capabilities: {
          tools: { listChanged: false },
        },
        serverInfo: {
          name: "irobopf",
          version: "0.0.1",
        },
        instructions:
          "Motor local-first de IRPF con procedencia BOE verificable. Todos los cálculos y verificaciones se ejecutan en local sin red.",
      })
    }

    case "ping":
      return exitoRpc(id, {})

    case "tools/list":
      return exitoRpc(id, { tools: HERRAMIENTAS_MCP })

    case "tools/call": {
      if (typeof params.name !== "string" || params.name.trim() === "") {
        return errorRpc(id, -32602, "Invalid params: falta `name` de herramienta")
      }
      const args =
        params.arguments === undefined
          ? {}
          : esObjeto(params.arguments)
            ? params.arguments
            : null
      if (args === null) {
        return errorRpc(
          id,
          -32602,
          "Invalid params: `arguments` debe ser un objeto JSON"
        )
      }
      const resTool = yield* ejecutarHerramientaMcp(params.name, args)
      if (resTool === null) {
        return errorRpc(
          id,
          -32602,
          `Herramienta MCP desconocida: ${params.name}`
        )
      }
      return exitoRpc(id, resTool)
    }

    default:
      return errorRpc(id, -32601, `Method not found: ${mensaje.method}`)
  }
})

/**
 * Ejecuta el bucle de servidor MCP sobre `process.stdin` / `process.stdout`
 * manteniendo una única instancia compilada de `CatalogoNormativo`.
 */
export const ejecutarServidorMcpStdio = Effect.fn("mcp.ejecutarStdio")(
  function* () {
    // Compila y valida el catálogo normativo K una sola vez al arrancar el servidor.
    yield* CatalogoNormativo

    // Bucle streaming real por eventos de stdin (responde a cada línea al instante).
    const servicios = yield* Effect.context<
      Effect.Services<ReturnType<typeof procesarLineaMcp>>
    >()
    const ejecutarLinea = Effect.runPromiseWith(servicios)

    yield* Effect.callback<void>((resume) => {
      const decoder = new TextDecoder("utf-8")
      let buffer = ""
      let cola: Promise<void> = Promise.resolve()

      const encolarLinea = (linea: string) => {
        cola = cola.then(() =>
          ejecutarLinea(procesarLineaMcp(linea)).then((respuesta) => {
            if (respuesta !== null) {
              process.stdout.write(`${JSON.stringify(respuesta)}\n`)
            }
          })
        )
      }

      const drenarLineas = () => {
        let salto = buffer.indexOf("\n")
        while (salto !== -1) {
          const linea = buffer.slice(0, salto)
          buffer = buffer.slice(salto + 1)
          encolarLinea(linea)
          salto = buffer.indexOf("\n")
        }
      }

      const onData = (chunk: Uint8Array | string) => {
        buffer +=
          typeof chunk === "string"
            ? chunk
            : decoder.decode(chunk, { stream: true })
        drenarLineas()
      }

      const onEnd = () => {
        buffer += decoder.decode()
        drenarLineas()
        if (buffer.trim() !== "") {
          encolarLinea(buffer)
          buffer = ""
        }
        cola.then(
          () => resume(Effect.void),
          (err) => resume(Effect.die(err))
        )
      }

      const onError = (err: Error) => {
        resume(Effect.die(err))
      }

      process.stdin.on("data", onData)
      process.stdin.once("end", onEnd)
      process.stdin.once("error", onError)
      process.stdin.resume()

      return Effect.sync(() => {
        process.stdin.off("data", onData)
        process.stdin.off("end", onEnd)
        process.stdin.off("error", onError)
      })
    })
  }
)
