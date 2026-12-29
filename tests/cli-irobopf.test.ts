// Test de integración de CLI y E2E del servidor MCP por stdio: invoca procesos hijos reales.
// @effect-diagnostics effect/nodeBuiltinImport:off
import { spawn, spawnSync } from "node:child_process"
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

import Decimal from "decimal.js"
import { Deferred, Effect, Result } from "effect"
import { describe, expect, it } from "@effect/vitest"

import { serializarJsonSeguro } from "../cli/serializar"
import { SANITARIA_EXENTA_IVA } from "../lib/dominio/irpf/autonomos/perfiles-actividad"
import { sinDiscapacidad } from "../lib/dominio/irpf/caso-fiscal-anual"
import type {
  HechosCorte2,
  TrimestreCorte2,
} from "../lib/dominio/irpf/liquidar-corte2"
import { DEVENGO_ORDINARIO } from "../lib/dominio/irpf/trabajo/traza-normativa"
import { leerAuditoriaLiquidacionUnificada } from "../lib/export/auditoria-liquidacion-unificada"
import { leerJsonEstricto } from "../lib/procedencia/json-estricto"

const RAIZ_REPO = resolve(import.meta.dirname, "..")
const RUTA_CLI = resolve(RAIZ_REPO, "cli/irobopf.ts")

const ejecutarCli = (
  args: ReadonlyArray<string>,
  stdin?: string
): { readonly status: number; readonly stdout: string; readonly stderr: string } => {
  const res = spawnSync("bun", [RUTA_CLI, ...args], {
    cwd: RAIZ_REPO,
    input: stdin,
    encoding: "utf8",
    timeout: 30_000,
  })
  return {
    status: res.status ?? -1,
    stdout: res.stdout ?? "",
    stderr: res.stderr ?? "",
  }
}

const parsearJson = (texto: string): Record<string, unknown> => {
  const parsed = leerJsonEstricto(texto)
  expect(Result.isSuccess(parsed)).toBe(true)
  if (Result.isFailure(parsed)) {
    throw new RangeError(`JSON inválido: ${texto}`)
  }
  return parsed.success as Record<string, unknown>
}

const d = (valor: Decimal.Value) => new Decimal(valor)

const gastoProfesional = (
  concepto: string,
  base: Decimal,
  cuotaIva: Decimal = d(0)
) => ({
  concepto,
  base,
  cuotaIva,
})

const trimestreProfesional = (numero: 1 | 2 | 3 | 4): TrimestreCorte2 => {
  const fraccion = d(numero).div(4)
  return {
    rendimiento: {
      ingresos: fraccion.mul(46_000),
      gastos: [
        gastoProfesional(
          "alquiler del local",
          fraccion.mul(7200),
          fraccion.mul(1512)
        ),
        gastoProfesional("material", fraccion.mul(1200), fraccion.mul(252)),
        gastoProfesional("seguro de responsabilidad civil", fraccion.mul(300)),
        gastoProfesional("colegio profesional", fraccion.mul(240)),
        gastoProfesional("gestoría", fraccion.mul(600), fraccion.mul(126)),
      ],
      cuotasSeguridadSocial: d("345.40").mul(3 * numero),
      primasSeguroEnfermedad: [
        { asegurado: "titular", prima: fraccion.mul(600), discapacidad: false },
      ],
      suministrosVivienda: null,
      manutencion: [],
      amortizaciones: [],
    },
    rendimientoIrregularAcumulado: d(0),
    retencionesAcumuladas: fraccion.mul(12_000).mul("0.15"),
    ingresosConRetencionAcumulados: fraccion.mul(12_000),
  }
}

const PROFESIONAL_MADRID_2025: HechosCorte2 = (() => {
  const anual = trimestreProfesional(4).rendimiento
  const { cuotasSeguridadSocial, ...datos } = anual
  return {
    ejercicio: 2025,
    residencia: "madrid",
    devengo: DEVENGO_ORDINARIO,
    contribuyente: { edad: 45, discapacidad: sinDiscapacidad },
    trabajo: null,
    capitalInmobiliario: [],
    capitalMobiliario: [],
    transmisiones: [],
    gananciasNoTransmision: [],
    saldosPendientesGananciasAhorro: [],
    descendientes: [],
    ascendientes: [],
    aportacionesPrevisionSocialCentimos: 0,
    anualidadesAlimentosHijos: null,
    ceutaMelilla: null,
    actividad: {
      perfil: SANITARIA_EXENTA_IVA,
      metodo: "directa-simplificada",
      enAtribucionRentas: false,
      datos: { ...datos, optaReduccionArt32_2: false },
      reta: { cuotasPagadas: cuotasSeguridadSocial, basesProvisionales: null },
      reducciones: {
        rendimientoIrregular: d(0),
        irregularObtenidoDeFormaHabitual: false,
        hechosDependiente: {
          clienteUnicoOTrade: false,
          obligacionesFormales: true,
        },
        inicioActividad: null,
      },
      modelo130: {
        trimestres: [
          trimestreProfesional(1),
          trimestreProfesional(2),
          trimestreProfesional(3),
          trimestreProfesional(4),
        ],
        referenciaDispensa: {
          _tag: "EjercicioAnterior",
          ingresos: d(42_000),
          ingresosConRetencion: d(12_000),
        },
        rendimientoEjercicioAnterior: { _tag: "Conocido", importe: d(24_000) },
      },
    },
    pagosACuenta: {
      retencionesTrabajoCentimos: 0,
      otrasRetencionesCentimos: 0,
    },
  }
})()

const ENTRADA_N024_JSON = {
  declaracion: {
    _tag: "General",
    hechos: {
      ejercicio: 2025,
      residencia: "castilla-la-mancha",
      contribuyente: { edad: 40 },
      trabajo: {
        rendimientoIntegroCentimos: 3_200_000,
      },
      aportacionesPrevisionSocialCentimos: 100_000,
    },
    pagosACuenta: [
      {
        clase: "rendimientos_trabajo",
        importe: "5000.00",
        origen: "certificado-n024-2025",
      },
    ],
  },
}

describe("CLI local-first irobopf (5 subcomandos) y servidor MCP por stdio", () => {
  it.effect(
    "irobopf liquidar soporta JSON (stdin), Markdown con citas BOE y exportación XLSX verificable",
    () =>
      Effect.gen(function* () {
        const resJson = ejecutarCli(
          ["liquidar"],
          serializarJsonSeguro(ENTRADA_N024_JSON, 0)
        )
        expect(resJson.status).toBe(0)
        const cuerpo = parsearJson(resJson.stdout)
        expect(cuerpo.ejercicio).toBe(2025)
        expect(cuerpo.residencia).toBe("castilla-la-mancha")
        expect(cuerpo.sentido).toBe("a_ingresar")

        const resumen = cuerpo.resumenConProcedencia as Record<
          string,
          Record<string, unknown>
        >
        expect(resumen.resultadoDeclaracion?.centimos).toBe("81100")
        expect(resumen.resultadoDeclaracion?.euros).toBe("811.00")
        expect(
          Array.isArray(resumen.resultadoDeclaracion?.procedenciaLegal)
        ).toBe(true)
        expect(
          (resumen.resultadoDeclaracion?.procedenciaLegal as ReadonlyArray<unknown>)
            .length
        ).toBeGreaterThan(0)

        const resMd = ejecutarCli(
          ["liquidar", "--formato", "md"],
          serializarJsonSeguro(ENTRADA_N024_JSON, 0)
        )
        expect(resMd.status).toBe(0)
        expect(resMd.stdout).toContain("# Liquidación IRPF 2025")
        expect(resMd.stdout).toContain("[0670]")
        expect(resMd.stdout).toContain("811.00")
        expect(resMd.stdout).toContain("https://www.boe.es/")

        const dirTmp = mkdtempSync(join(tmpdir(), "irobopf-cli-xlsx-"))
        try {
          const rutaEntrada = join(dirTmp, "entrada.json")
          const rutaXlsx = join(dirTmp, "auditoria.xlsx")
          writeFileSync(
            rutaEntrada,
            serializarJsonSeguro(ENTRADA_N024_JSON),
            "utf8"
          )

          const resXlsx = ejecutarCli([
            "liquidar",
            "--entrada",
            rutaEntrada,
            "--formato",
            "xlsx",
            "--salida",
            rutaXlsx,
          ])
          expect(resXlsx.status).toBe(0)

          const bytes = new Uint8Array(readFileSync(rutaXlsx))
          const leido = yield* leerAuditoriaLiquidacionUnificada(bytes)
          expect(leido.ejercicio).toBe(2025)
          expect(leido.resultadoDeclaracionCentimos).toBe(81_100)
          expect(leido.sentidoResultado).toBe("a_ingresar")
        } finally {
          rmSync(dirTmp, { recursive: true, force: true })
        }
      })
  )

  it("irobopf auditar separa divergencias raíz y cascada tanto en JSON como en Markdown", () => {
    const dirTmp = mkdtempSync(join(tmpdir(), "irobopf-cli-auditar-"))
    try {
      const rutaHechos = join(dirTmp, "hechos.json")
      const rutaExterna = join(dirTmp, "externa.json")
      writeFileSync(rutaHechos, serializarJsonSeguro(ENTRADA_N024_JSON), "utf8")
      writeFileSync(
        rutaExterna,
        serializarJsonSeguro({
          origen: "Gestoría test",
          ejercicio: 2025,
          casillas: {
            "0435": { euros: "31000.00" },
            "0545": { euros: "3055.50" },
            "0570": { euros: "3055.50" },
            "0670": { euros: "1111.00" },
          },
        }),
        "utf8"
      )

      const resJson = ejecutarCli([
        "auditar",
        "--hechos",
        rutaHechos,
        "--externa",
        rutaExterna,
      ])
      expect(resJson.status).toBe(0)
      const data = parsearJson(resJson.stdout)
      const resumen = data.resumen as Record<string, unknown>
      expect(resumen.veredicto).toBe("con_divergencias")
      expect(resumen.divergenciasRaiz).toBe(1)
      expect(resumen.divergenciasDerivadas).toBe(3)

      const resMd = ejecutarCli([
        "auditar",
        "--hechos",
        rutaHechos,
        "--externa",
        rutaExterna,
        "--formato",
        "md",
      ])
      expect(resMd.status).toBe(0)
      expect(resMd.stdout).toContain("## Divergencias raíz")
      expect(resMd.stdout).toContain("## Divergencias derivadas (cascada)")
      expect(resMd.stdout).toContain("bases.base_imponible_general")
      expect(resMd.stdout).toContain("https://www.boe.es/")
    } finally {
      rmSync(dirTmp, { recursive: true, force: true })
    }
  })

  it("irobopf ley consulta offline por pasaje, casilla y artículo con literal, SHA-256 y facsímil", () => {
    const porPasaje = ejecutarCli([
      "ley",
      "--pasaje",
      "boe-a-2006-20764.a63.1.2021",
    ])
    expect(porPasaje.status).toBe(0)
    const dataPasaje = parsearJson(porPasaje.stdout)
    expect(dataPasaje.total).toBe(1)
    const primero = (dataPasaje.resultados as ReadonlyArray<Record<string, unknown>>)[0]!
    const ref = primero.referencia as Record<string, unknown>
    expect(ref.idDocumentoBoe).toBe("BOE-A-2006-20764")
    expect(String(ref.urlOficial)).toContain("https://www.boe.es/")
    expect(String(ref.sha256Documento)).toMatch(/^[0-9a-f]{64}$/)
    expect(String(ref.literal)).toContain("12.450,00")
    expect(ref.facsimil).not.toBeNull()

    const porCasillaMd = ejecutarCli([
      "ley",
      "--casilla",
      "0532",
      "--formato",
      "md",
    ])
    expect(porCasillaMd.status).toBe(0)
    expect(porCasillaMd.stdout).toContain("BOE-A-2019-3563")
    expect(porCasillaMd.stdout).toContain("0532")

    const porArticulo = ejecutarCli(["ley", "--articulo", "81"])
    expect(porArticulo.status).toBe(0)
    const dataArt = parsearJson(porArticulo.stdout)
    expect(Number(dataArt.total)).toBeGreaterThanOrEqual(1)
  })

  it("irobopf verificar-fuentes pasa sin red sobre lib/procedencia/ y sale con código != 0 si se altera un facsímil", () => {
    const res = ejecutarCli(["verificar-fuentes"])
    expect(res.status).toBe(0)
    const informe = parsearJson(res.stdout)
    expect(informe.ok).toBe(true)
    expect(informe.modo).toBe("sellado")
    expect(informe.redUsada).toBe(false)
    expect(String(informe.manifiestoSha256)).toMatch(/^[0-9a-f]{64}$/)
    const recuentos = informe.recuentos as Record<string, number>
    expect(recuentos.facsimilesTotal).toBe(14)
    expect(recuentos.facsimilesSelladosOk).toBe(14)
    expect(recuentos.fichasComprobadas).toBe(11)
    expect(recuentos.hallazgos).toBe(0)

    const resMd = ejecutarCli(["verificar-fuentes", "--formato", "md"])
    expect(resMd.status).toBe(0)
    expect(resMd.stdout).toContain("OK (integridad verificada)")

    // Alterar un facsímil debe producir código de salida distinto de 0 y ok: false
    const dirTmp = mkdtempSync(join(tmpdir(), "irobopf-procedencia-tamper-"))
    try {
      cpSync(resolve(RAIZ_REPO, "lib/procedencia"), dirTmp, {
        recursive: true,
      })
      const facsimilXml = join(
        dirTmp,
        "facsimiles",
        "2c96083e287bf893d03f3c217382fa336dc1752bf8a2d691ac676e5c1c0e903e.xml"
      )
      writeFileSync(facsimilXml, "<manipulado/>", "utf8")

      const resManipulado = ejecutarCli([
        "verificar-fuentes",
        "--raiz",
        dirTmp,
      ])
      expect(resManipulado.status).not.toBe(0)
      const informeManipulado = parsearJson(resManipulado.stdout)
      expect(informeManipulado.ok).toBe(false)
      expect(
        (informeManipulado.hallazgos as ReadonlyArray<unknown>).length
      ).toBeGreaterThan(0)
    } finally {
      rmSync(dirTmp, { recursive: true, force: true })
    }
  })

  it.effect(
    "irobopf mcp E2E por stdio responde initialize, tools/list y tools/call para las 4 herramientas",
    () =>
      Effect.callback<void>((resume) => {
        const hijo = spawn("bun", [RUTA_CLI, "mcp"], {
          cwd: RAIZ_REPO,
          stdio: ["pipe", "pipe", "pipe"],
        })

        const respuestas = new Map<number, Record<string, unknown>>()
        let buffer = ""
        let stderr = ""

        const peticiones: ReadonlyArray<Record<string, unknown>> = [
          {
            jsonrpc: "2.0",
            id: 1,
            method: "initialize",
            params: {
              protocolVersion: "2025-03-26",
              capabilities: {},
              clientInfo: { name: "test-e2e", version: "1.0.0" },
            },
          },
          {
            jsonrpc: "2.0",
            method: "notifications/initialized",
          },
          {
            jsonrpc: "2.0",
            id: 2,
            method: "tools/list",
            params: {},
          },
          {
            jsonrpc: "2.0",
            id: 3,
            method: "tools/call",
            params: {
              name: "liquidar",
              arguments: ENTRADA_N024_JSON,
            },
          },
          {
            jsonrpc: "2.0",
            id: 4,
            method: "tools/call",
            params: {
              name: "auditar",
              arguments: {
                entrada: ENTRADA_N024_JSON,
                declaracionExterna: {
                  origen: "Gestoría MCP",
                  ejercicio: 2025,
                  casillas: {
                    "0571": { euros: "3405.50" }, // +500 €
                    "0610": { euros: "1311.00" }, // cascada +500 €
                    "0670": { euros: "1311.00" }, // cascada +500 €
                  },
                },
              },
            },
          },
          {
            jsonrpc: "2.0",
            id: 5,
            method: "tools/call",
            params: {
              name: "citar_ley",
              arguments: { casilla: "0532", ejercicio: 2025 },
            },
          },
          {
            jsonrpc: "2.0",
            id: 6,
            method: "tools/call",
            params: {
              name: "verificar_fuentes",
              arguments: {},
            },
          },
        ]

        hijo.stderr.on("data", (chunk: Buffer) => {
          stderr += chunk.toString("utf8")
        })

        hijo.stdout.on("data", (chunk: Buffer) => {
          buffer += chunk.toString("utf8")
          let nl = buffer.indexOf("\n")
          while (nl !== -1) {
            const linea = buffer.slice(0, nl).trim()
            buffer = buffer.slice(nl + 1)
            if (linea !== "") {
              const msg = parsearJson(linea)
              if (typeof msg.id === "number") {
                respuestas.set(msg.id, msg)
              }
            }
            nl = buffer.indexOf("\n")
          }
          if (respuestas.size === 6) {
            hijo.stdin.end()
          }
        })

        hijo.once("close", (codigo) => {
          try {
            expect(codigo, `stderr MCP: ${stderr}`).toBe(0)
            expect(respuestas.size).toBe(6)

            // 1. initialize
            const rInit = respuestas.get(1)!.result as Record<string, unknown>
            expect(rInit.protocolVersion).toBe("2025-03-26")
            expect((rInit.serverInfo as Record<string, unknown>).name).toBe(
              "irobopf"
            )

            // 2. tools/list
            const rList = respuestas.get(2)!.result as Record<string, unknown>
            const nombres = (
              rList.tools as ReadonlyArray<Record<string, unknown>>
            ).map((t) => t.name)
            expect(nombres).toEqual([
              "liquidar",
              "auditar",
              "citar_ley",
              "verificar_fuentes",
            ])

            // 3. tools/call liquidar
            const rLiq = respuestas.get(3)!.result as Record<string, unknown>
            expect(rLiq.isError).toBe(false)
            const sLiq = rLiq.structuredContent as Record<string, unknown>
            const resProc = sLiq.resumenConProcedencia as Record<
              string,
              Record<string, unknown>
            >
            expect(resProc.resultadoDeclaracion?.euros).toBe("811.00")

            // 4. tools/call auditar
            const rAud = respuestas.get(4)!.result as Record<string, unknown>
            expect(rAud.isError).toBe(false)
            const sAud = rAud.structuredContent as Record<string, unknown>
            const resAud = sAud.resumen as Record<string, unknown>
            expect(resAud.divergenciasRaiz).toBe(1)
            expect(resAud.divergenciasDerivadas).toBe(2)

            // 5. tools/call citar_ley
            const rLey = respuestas.get(5)!.result as Record<string, unknown>
            expect(rLey.isError).toBe(false)
            const sLey = rLey.structuredContent as Record<string, unknown>
            expect(Number(sLey.total)).toBeGreaterThanOrEqual(2)

            // 6. tools/call verificar_fuentes
            const rVer = respuestas.get(6)!.result as Record<string, unknown>
            expect(rVer.isError).toBe(false)
            const sVer = rVer.structuredContent as Record<string, unknown>
            expect(sVer.ok).toBe(true)
            expect(sVer.redUsada).toBe(false)

            resume(Effect.void)
          } catch (error) {
            resume(Effect.die(error))
          }
        })

        hijo.once("error", (err) => resume(Effect.die(err)))

        for (const peticion of peticiones) {
          hijo.stdin.write(`${serializarJsonSeguro(peticion, 0)}\n`)
        }

        return Effect.sync(() => {
          if (!hijo.killed) hijo.kill()
        })
      })
  )

  it.effect(
    "ConActividad (PROFESIONAL_MADRID_2025) atraviesa JSON tanto en irobopf liquidar como en MCP liquidar devolviendo -426,43 €",
    () =>
      Effect.callback<void>((resume) => {
        const entradaJsonTexto = serializarJsonSeguro(
          {
            declaracion: {
              _tag: "ConActividad",
              hechos: PROFESIONAL_MADRID_2025,
            },
          },
          0
        )

        // 1. CLI `irobopf liquidar` con JSON serializado
        const resCli = ejecutarCli(["liquidar"], entradaJsonTexto)
        try {
          expect(resCli.status, `stderr CLI: ${resCli.stderr}`).toBe(0)
          const cuerpoCli = parsearJson(resCli.stdout)
          expect(cuerpoCli.ejercicio).toBe(2025)
          expect(cuerpoCli.residencia).toBe("madrid")
          expect(cuerpoCli.sentido).toBe("a_devolver")
          const resumenCli = cuerpoCli.resumenConProcedencia as Record<
            string,
            Record<string, unknown>
          >
          expect(resumenCli.resultadoDeclaracion?.euros).toBe("-426.43")
          expect(resumenCli.resultadoDeclaracion?.centimos).toBe("-42643")
        } catch (error) {
          resume(Effect.die(error))
          return
        }

        // 2. MCP `tools/call` `liquidar` con el mismo JSON serializado
        const hijo = spawn("bun", [RUTA_CLI, "mcp"], {
          cwd: RAIZ_REPO,
          stdio: ["pipe", "pipe", "pipe"],
        })
        let buffer = ""
        let stderr = ""
        let respuestaLiq: Record<string, unknown> | null = null

        hijo.stderr.on("data", (chunk: Buffer) => {
          stderr += chunk.toString("utf8")
        })
        hijo.stdout.on("data", (chunk: Buffer) => {
          buffer += chunk.toString("utf8")
          let nl = buffer.indexOf("\n")
          while (nl !== -1) {
            const linea = buffer.slice(0, nl).trim()
            buffer = buffer.slice(nl + 1)
            if (linea !== "") {
              const msg = parsearJson(linea)
              if (msg.id === 10) {
                respuestaLiq = msg
                hijo.stdin.end()
              }
            }
            nl = buffer.indexOf("\n")
          }
        })
        hijo.once("close", (codigo) => {
          try {
            expect(codigo, `stderr MCP: ${stderr}`).toBe(0)
            expect(respuestaLiq).not.toBeNull()
            const resTool = respuestaLiq!.result as Record<string, unknown>
            expect(resTool.isError).toBe(false)
            const structured = resTool.structuredContent as Record<
              string,
              unknown
            >
            const resProc = structured.resumenConProcedencia as Record<
              string,
              Record<string, unknown>
            >
            expect(resProc.resultadoDeclaracion?.euros).toBe("-426.43")
            expect(resProc.resultadoDeclaracion?.centimos).toBe("-42643")
            resume(Effect.void)
          } catch (error) {
            resume(Effect.die(error))
          }
        })
        hijo.once("error", (err) => resume(Effect.die(err)))

        const peticion = `{"jsonrpc":"2.0","id":10,"method":"tools/call","params":{"name":"liquidar","arguments":${entradaJsonTexto}}}\n`
        hijo.stdin.write(peticion)

        return Effect.sync(() => {
          if (!hijo.killed) hijo.kill()
        })
      })
  )

  it.live(
    "irobopf mcp preserva UTF-8 multibyte cuando los 2 bytes de «ñ» en id: \"año\" se parten entre dos chunks de stdin",
    () =>
      Effect.gen(function* () {
        const pingSyncBytes = Buffer.from(
          '{"jsonrpc":"2.0","id":"sync-1","method":"ping"}\n',
          "utf8"
        )
        const peticionBytes = Buffer.from(
          '{"jsonrpc":"2.0","id":"año","method":"ping"}\n',
          "utf8"
        )
        // «ñ» en UTF-8 son los 2 bytes 0xc3 0xb1; partimos justo entre ambos.
        const posN = peticionBytes.indexOf(Buffer.from([0xc3, 0xb1]))
        expect(posN).toBeGreaterThan(0)
        const parte1 = peticionBytes.subarray(0, posN + 1)
        const parte2 = peticionBytes.subarray(posN + 1)
        expect(parte1[parte1.length - 1]).toBe(0xc3)
        expect(parte2[0]).toBe(0xb1)

        // Un único write atómico (<< PIPE_BUF) con ping de sincronización + parte1:
        // al recibir la respuesta de "sync-1", el proceso hijo ya ha consumido
        // parte1 (y su byte 0xc3 suelto) en un onData anterior a escribir parte2.
        const primerEnvio = Buffer.concat([pingSyncBytes, parte1])
        const syncRecibido = yield* Deferred.make<boolean>()
        const terminado = yield* Deferred.make<{
          readonly codigo: number | null
          readonly stderr: string
          readonly respuestaSync: Record<string, unknown> | null
          readonly respuesta: Record<string, unknown> | null
        }>()

        const resultado = yield* Effect.acquireUseRelease(
          Effect.sync(() =>
            spawn("bun", [RUTA_CLI, "mcp"], {
              cwd: RAIZ_REPO,
              stdio: ["pipe", "pipe", "pipe"],
            })
          ),
          (hijo) =>
            Effect.gen(function* () {
              const stdoutDecoder = new TextDecoder("utf-8")
              let buffer = ""
              let stderr = ""
              let respuestaSync: Record<string, unknown> | null = null
              let respuesta: Record<string, unknown> | null = null

              hijo.stderr.on("data", (chunk: Buffer) => {
                stderr += chunk.toString("utf8")
              })
              hijo.stdout.on("data", (chunk: Buffer) => {
                buffer += stdoutDecoder.decode(chunk, { stream: true })
                let nl = buffer.indexOf("\n")
                while (nl !== -1) {
                  const linea = buffer.slice(0, nl).trim()
                  buffer = buffer.slice(nl + 1)
                  if (linea !== "") {
                    const parsed = parsearJson(linea)
                    if (parsed.id === "sync-1") {
                      respuestaSync = parsed
                      Deferred.doneUnsafe(
                        syncRecibido,
                        Effect.runSyncExit(Effect.succeed(true))
                      )
                    } else {
                      respuesta = parsed
                      hijo.stdin.end()
                    }
                  }
                  nl = buffer.indexOf("\n")
                }
              })
              hijo.once("close", (codigo) => {
                Deferred.doneUnsafe(
                  syncRecibido,
                  Effect.runSyncExit(Effect.succeed(false))
                )
                Deferred.doneUnsafe(
                  terminado,
                  Effect.runSyncExit(
                    Effect.succeed({ codigo, stderr, respuestaSync, respuesta })
                  )
                )
              })
              hijo.once("error", (err) => {
                Deferred.doneUnsafe(
                  syncRecibido,
                  Effect.runSyncExit(Effect.die(err))
                )
                Deferred.doneUnsafe(
                  terminado,
                  Effect.runSyncExit(Effect.die(err))
                )
              })

              yield* Effect.callback<void>((resume) => {
                hijo.stdin.write(primerEnvio, (err) =>
                  resume(
                    err !== null && err !== undefined
                      ? Effect.die(err)
                      : Effect.void
                  )
                )
              })
              // Barrera determinista sin sleep: parte2 solo sale tras el acuse de "sync-1".
              const syncOk = yield* Deferred.await(syncRecibido)
              if (syncOk) {
                yield* Effect.callback<void>((resume) => {
                  hijo.stdin.write(parte2, (err) =>
                    resume(
                      err !== null && err !== undefined
                        ? Effect.die(err)
                        : Effect.void
                    )
                  )
                })
              }

              return yield* Deferred.await(terminado)
            }),
          (hijo) =>
            Effect.sync(() => {
              if (!hijo.killed) hijo.kill()
            })
        )

        expect(resultado.codigo, `stderr MCP: ${resultado.stderr}`).toBe(0)
        expect(resultado.respuestaSync).not.toBeNull()
        expect(resultado.respuestaSync!.id).toBe("sync-1")
        expect(resultado.respuesta).not.toBeNull()
        expect(resultado.respuesta!.id).toBe("año")
        expect(resultado.respuesta!.result).toEqual({})
      })
  )
})
