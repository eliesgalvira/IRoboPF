// Script entry point: genera dos suites de contraste independiente
// sin importar nunca importes ni funciones de `lib/`:
//   1. `renta-web-open-murcia-2024` (verdad): 5 capturas reales de Renta WEB Open
//      2024 conservadas en la rama archivada `procedencia-documental` (commit fijo).
//   2. `contraste-estatal-boe-2012-2025` (regresión): casos estatales puros
//      calculados en aritmética exacta BigInt desde los preceptos del BOE
//      (arts. 19.2.f, 20, 57, 66, DA 35.ª LIRPF y RDL 9/2015) exclusivamente para
//      celdas `SinOraculo` de 2012–2025 en `trabajo` y `escala-ahorro` (normativa
//      100 % estatal uniforme en régimen común), sin tocar empates, rojos ni 2026.
// @effect-diagnostics effect/nodeBuiltinImport:off
// @effect-diagnostics effect/globalConsole:off
// @effect-diagnostics effect/preferSchemaOverJson:off
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"

import type {
  CasoContraste,
  Centimos,
  HechosCaso,
  Modelo100Ejercicio,
  SuiteContraste,
} from "./modelo"

const COMMIT_ARCHIVADO = "a66968a8f29c675820793fdeb8a28a73da26470c"
const RUTA_MURCIA_2024 = "tests/fixtures/revision-b05-capturas2024.json"
const SHA_MURCIA_2024 =
  "48fe4916c86c5c5d01cdef49514c7c1492a43af91da2a6e6f1321cca2748e259"

const DIRECTORIO_SUITES = resolve(import.meta.dirname, "suites")
const BANCO_JSON = resolve(
  DIRECTORIO_SUITES,
  "banco-normativo-2026-11-29",
  "casos.json"
)
const OPEN_JSON = resolve(DIRECTORIO_SUITES, "renta-web-open", "casos.json")

const TERRITORIOS_COMUN: ReadonlyArray<readonly [string, string]> = [
  ["Andalucía", "AN"],
  ["Aragón", "AR"],
  ["Asturias", "AS"],
  ["Illes Balears", "IB"],
  ["Canarias", "CN"],
  ["Cantabria", "CB"],
  ["Castilla-La Mancha", "CM"],
  ["Castilla y León", "CL"],
  ["Cataluña", "CT"],
  ["Extremadura", "EX"],
  ["Galicia", "GA"],
  ["Madrid", "MD"],
  ["Murcia", "MC"],
  ["La Rioja", "RI"],
  ["Comunitat Valenciana", "VC"],
  ["Ceuta", "CE"],
  ["Melilla", "ML"],
]

const sinHechos: HechosCaso = {
  edad: 40,
  trabajo: null,
  discapacidadContribuyente: null,
  interesesCapitalMobiliario: 0,
  alquilerLocal: null,
  transmisiones: [],
  perdidasNoTransmision: 0,
  saldosPendientesPerdidasAhorro: [],
  descendientes: [],
  titularesMinimoDescendientes: 1,
  ascendientes: [],
  anualidadesAlimentosHijos: 0,
  aportacionesPlanPensiones: 0,
  deduccionAutonomicaCuantificada: 0,
}

const aCentimosExacto = (texto: string): Centimos => {
  const limpio = texto.trim()
  const negativo = limpio.startsWith("-")
  const abs = negativo ? limpio.slice(1) : limpio
  const [enteros, decimales = ""] = abs.split(".")
  if (decimales.length > 2) {
    throw new Error(`Importe con más de dos decimales: ${texto}`)
  }
  const valor =
    BigInt(enteros) * 100n + BigInt(decimales.padEnd(2, "0"))
  return Number(negativo ? -valor : valor)
}

const sha256 = (bytes: Buffer | string) =>
  createHash("sha256").update(bytes).digest("hex")

/**
 * Aritmética racional exacta en BigInt sobre una escala estatal publicada en el BOE.
 * Cada tramo es `[hastaCentimos | null, tipoDiezMilesimas]` (p. ej. 9,50 % = 950n).
 * Falla en cerrado si el resultado cae en medio céntimo exacto.
 */
const cuotaEscalaBoeBigInt = (
  baseCentimos: bigint,
  tramos: ReadonlyArray<readonly [bigint | null, bigint]>
): bigint => {
  let previo = 0n
  // Unidades de 1/10.000 de céntimo.
  let numerador = 0n
  for (const [hasta, tipoDiezMilesimas] of tramos) {
    if (baseCentimos <= previo) break
    const techo = hasta === null || baseCentimos < hasta ? baseCentimos : hasta
    const ancho = techo - previo
    if (ancho > 0n) {
      numerador += ancho * tipoDiezMilesimas
    }
    if (hasta !== null) previo = hasta
  }
  const resto = numerador % 10_000n
  if (resto === 5_000n) {
    throw new Error(`Empate exacto de medio céntimo en base ${baseCentimos}`)
  }
  return numerador / 10_000n + (resto > 5_000n ? 1n : 0n)
}

/**
 * Cuota íntegra estatal del ahorro (art. 66 + DA 35.ª LIRPF + RDL 9/2015),
 * calculada en BigInt exacto sin depender de ninguna escala ni mínimo autonómico.
 */
const calculoAhorroEstatalBoe = (
  ejercicio: number
): {
  readonly edad: number
  readonly interesesCentimos: Centimos
  readonly cuotaIntegraEstatalCentimos: Centimos
  readonly norma: string
} => {
  if (ejercicio >= 2012 && ejercicio <= 2014) {
    // 2012-2014: base neta = ahorro - mínimo estatal (5.151 €).
    // 20.001,00 - 5.151,00 = 14.850,00 €.
    // Art. 66.1 (Ley 39/2010): 9,50 % hasta 6.000 €, 10,50 % en adelante.
    // DA 35.ª.3 (RDL 20/2011): +2 % hasta 6.000 €, +4 % de 6.000 a 24.000 €.
    const intereses = 2_000_100n
    const baseNeta = intereses - 515_100n
    const escala = cuotaEscalaBoeBigInt(baseNeta, [
      [600_000n, 950n],
      [null, 1_050n],
    ])
    const complemento = cuotaEscalaBoeBigInt(baseNeta, [
      [600_000n, 200n],
      [2_400_000n, 400n],
      [null, 600n],
    ])
    return {
      edad: 40,
      interesesCentimos: Number(intereses),
      cuotaIntegraEstatalCentimos: Number(escala + complemento),
      norma:
        "Art. 57.1 (5.151 €), art. 66.1 (9,5 % / 10,5 %) y DA 35.ª.3 (+2 % / +4 %) LIRPF",
    }
  }
  // 2015-2025: art. 66.1 LIRPF (Ley 26/2014 + adelanto 2015 por RDL 9/2015, DA 31.ª):
  // 9,50 % hasta 6.000 €, 10,50 % de 6.000 a 50.000 €.
  // Mínimo estatal (40 años) = 5.550,00 € → escala(20.000) - escala(5.550) = 2.040,00 - 527,25 = 1.512,75 €.
  const intereses = 2_000_000n
  const minimoEstatal = 555_000n
  const tramos: ReadonlyArray<readonly [bigint | null, bigint]> = [
    [600_000n, 950n],
    [5_000_000n, 1_050n],
    [null, 1_150n],
  ]
  const sobreBase = cuotaEscalaBoeBigInt(intereses, tramos)
  const sobreMinimo = cuotaEscalaBoeBigInt(minimoEstatal, tramos)
  return {
    edad: 40,
    interesesCentimos: Number(intereses),
    cuotaIntegraEstatalCentimos: Number(sobreBase - sobreMinimo),
    norma:
      ejercicio === 2015
        ? "Art. 57.1 (5.550 €), art. 66.1 y DA 31.ª LIRPF (RDL 9/2015, BOE-A-2015-7765: 9,50 % / 10,50 %)"
        : "Art. 57.1 (5.550 €) y art. 66.1 LIRPF (9,50 % / 10,50 %)",
  }
}

const calculoTrabajoEstatalBoe = (
  ejercicio: number
): {
  readonly integroCentimos: Centimos
  readonly gastoArt19FCentimos: Centimos
  readonly reduccionArt20Centimos: Centimos
  readonly baseGeneralCentimos: Centimos
  readonly norma: string
} => {
  const integro = 3_000_000n
  if (ejercicio <= 2014) {
    // Art. 20 LIRPF (redacción 2007-2014): rendimiento neto 30.000 € > 13.260 € → reducción fija 2.652,00 €.
    const gasto = 0n
    const reduccion = 265_200n
    return {
      integroCentimos: Number(integro),
      gastoArt19FCentimos: Number(gasto),
      reduccionArt20Centimos: Number(reduccion),
      baseGeneralCentimos: Number(integro - gasto - reduccion),
      norma: "Art. 20.1 LIRPF (redacción 2007-2014): reducción general 2.652,00 €",
    }
  }
  // Art. 19.2.f LIRPF (Ley 26/2014): otros gastos 2.000,00 €.
  // Rendimiento neto previo = 28.000,00 € > límite excluyente art. 20 en todos los ejercicios 2015-2025 → reducción 0 €.
  const gasto = 200_000n
  const reduccion = 0n
  return {
    integroCentimos: Number(integro),
    gastoArt19FCentimos: Number(gasto),
    reduccionArt20Centimos: Number(reduccion),
    baseGeneralCentimos: Number(integro - gasto - reduccion),
    norma:
      "Art. 19.2.f LIRPF (gasto general 2.000,00 €) y art. 20 LIRPF (0 € por superar umbral excluyente)",
  }
}

const generarMurcia2024 = (
  modelo100: Readonly<Record<string, Modelo100Ejercicio>>
): SuiteContraste => {
  const bruto = execFileSync(
    "git",
    ["show", `${COMMIT_ARCHIVADO}:${RUTA_MURCIA_2024}`],
    { maxBuffer: 50 * 1024 * 1024 }
  )
  const huella = sha256(bruto)
  if (huella !== SHA_MURCIA_2024) {
    throw new Error(
      `${RUTA_MURCIA_2024}: SHA-256 ${huella}, se esperaba ${SHA_MURCIA_2024}`
    )
  }
  const fuente = JSON.parse(bruto.toString("utf8")) as {
    readonly rows: ReadonlyArray<{
      readonly id: string
      readonly visibleVersion: string
      readonly metadata: {
        readonly year: number
        readonly rules: string
        readonly model: string
        readonly header: string
      }
      readonly input: {
        readonly gross: string
        readonly ss: string
        readonly cost: string
      }
      readonly artifacts: {
        readonly ses: { readonly sha256: string }
        readonly pdf: { readonly sha256: string }
      }
      readonly observed: Readonly<Record<string, string>>
    }>
  }

  const casos: Array<CasoContraste> = fuente.rows.map((row) => {
    const casillas: Record<string, Centimos> = {}
    for (const [numero, valor] of Object.entries(row.observed)) {
      casillas[numero] = aCentimosExacto(valor)
    }
    const blg = casillas["0505"]!
    const cie = casillas["0532"]!
    const cia = casillas["0533"]!
    return {
      id: `open2024-${row.id.toLowerCase()}`,
      ejercicio: 2024,
      territorio: "Murcia",
      categoria: "murcia-2024-open",
      defecto: null,
      estadoBanco:
        "captura verificada de Renta WEB Open 2024 (SES y PDF con huella SHA-256)",
      hechosTexto: `Murcia 2024, declaración individual, 40 años, trabajo íntegro ${row.input.gross} €, cotizaciones efectivas ${row.input.ss} €; incluye inversión energética autonómica (${row.input.cost} €), por lo que el contraste del primer corte se detiene en la cuota íntegra (casillas 0532 y 0533).`,
      hechos: {
        ...sinHechos,
        trabajo: {
          integro: aCentimosExacto(row.input.gross),
          cotizacionesTrabajador: aCentimosExacto(row.input.ss),
          prolongacionLaboralTras65: false,
          gastosDefensaJuridica: 0,
        },
      },
      esperado: {
        base_liquidable_general: blg,
        cuota_integra_estatal: cie,
        cuota_integra_autonomica: cia,
      },
      // Las 5 capturas aplican deducción autonómica en cuota líquida (casilla 1055):
      // marcarla garantiza que la matriz compare únicamente hasta la cuota íntegra.
      deducciones: ["autonomica"],
      empates: [],
      escenarios: [],
      deduccionAutonomica: {
        estado: "aplicada_en_captura_open",
        adicionalVerificada: casillas["1055"] ?? null,
      },
      arbitraje: null,
      trazabilidad: {
        campana: 2024,
        sesion: {
          VersionReglas: row.metadata.rules,
          VersionModelo: row.metadata.model,
          VersionVisible: row.visibleVersion,
        },
        lote: "revision-b05-capturas2024",
        fuente: { archivo: RUTA_MURCIA_2024, sha256: SHA_MURCIA_2024 },
        huellas: {
          ses: row.artifacts.ses.sha256,
          pdf: row.artifacts.pdf.sha256,
        },
        casillas,
        lectura: "pdf=ses",
        equivalencias: {
          base_liquidable_general: "0505",
          cuota_integra_estatal: "0532",
          cuota_integra_autonomica: "0533",
        },
      },
    }
  })

  return {
    nombre: "renta-web-open-murcia-2024",
    oraculo: {
      tipo: "renta-web-open",
      rol: "verdad",
      descripcion:
        "5 capturas reales de Renta WEB Open 2024 en Región de Murcia (verificadas SES y PDF en rama archivada `procedencia-documental`). Contrastan trabajo, escala general y mínimos hasta cuota íntegra.",
    },
    procedencia: {
      corte: "2026-11-20",
      ubicacion: `Rama archivada procedencia-documental@${COMMIT_ARCHIVADO}`,
      manifiesto: { archivo: RUTA_MURCIA_2024, sha256: SHA_MURCIA_2024 },
      fuentes: [{ archivo: RUTA_MURCIA_2024, sha256: SHA_MURCIA_2024 }],
      generador: "bun tests/contraste/generar-suites-boe-y-murcia.ts",
    },
    convenciones:
      "Capturas reales de Renta WEB Open 2024 (v1.24, modelo 0.09, reglas N000086471). Sin base del ahorro, las casillas 0505, 0532 y 0533 igualan respectivamente base liquidable general y cuotas íntegras estatal y autonómica.",
    modelo100: { "2024": modelo100["2024"]! },
    casos,
  }
}

const generarContrasteEstatalBoe = (
  modelo100: Readonly<Record<string, Modelo100Ejercicio>>,
  suitesExistentes: ReadonlyArray<SuiteContraste>
): SuiteContraste => {
  // Recoger todas las celdas (ejercicio, territorio, componente) ya tocadas por
  // cualquier caso de las suites existentes (verdes, empates, rojos o sin comparación)
  // para no solapar ni ocultar jamás ningún empate ni rojo.
  const tocadas = new Set<string>()
  for (const suite of suitesExistentes) {
    for (const c of suite.casos) {
      if (c.hechos.trabajo !== null) {
        tocadas.add(`${c.ejercicio}|${c.territorio}|trabajo`)
      }
      if ((c.esperado.base_liquidable_ahorro ?? 0) > 0) {
        tocadas.add(`${c.ejercicio}|${c.territorio}|escala-ahorro`)
      }
    }
  }

  const casos: Array<CasoContraste> = []
  for (let ejercicio = 2012; ejercicio <= 2025; ejercicio++) {
    const trab = calculoTrabajoEstatalBoe(ejercicio)
    const aho = calculoAhorroEstatalBoe(ejercicio)

    for (const [territorio, sigla] of TERRITORIOS_COMUN) {
      if (!tocadas.has(`${ejercicio}|${territorio}|trabajo`)) {
        casos.push({
          id: `BOE-${ejercicio}-${sigla}-TRAB`,
          ejercicio,
          territorio,
          categoria: "estatal-boe-trabajo",
          defecto: null,
          estadoBanco: "identidad normativa BOE (normativa estatal uniforme)",
          hechosTexto: `${territorio} ${ejercicio}: asalariado individual, 40 años, íntegro 30.000,00 €, cotizaciones 0,00 €. ${trab.norma}.`,
          hechos: {
            ...sinHechos,
            trabajo: {
              integro: trab.integroCentimos,
              cotizacionesTrabajador: 0,
              prolongacionLaboralTras65: false,
              gastosDefensaJuridica: 0,
            },
          },
          esperado: {
            gasto_art19_f: trab.gastoArt19FCentimos,
            reduccion_art20: trab.reduccionArt20Centimos,
            base_imponible_general: trab.baseGeneralCentimos,
            base_liquidable_general: trab.baseGeneralCentimos,
          },
          deducciones: [],
          empates: [],
          escenarios: [],
          deduccionAutonomica: {
            estado: "no_aplica",
            adicionalVerificada: null,
          },
          arbitraje: trab.norma,
        })
      }

      if (!tocadas.has(`${ejercicio}|${territorio}|escala-ahorro`)) {
        casos.push({
          id: `BOE-${ejercicio}-${sigla}-AHO`,
          ejercicio,
          territorio,
          categoria: "estatal-boe-ahorro",
          defecto: null,
          estadoBanco: "identidad normativa BOE (escala del ahorro uniforme)",
          hechosTexto: `${territorio} ${ejercicio}: declaración individual, ${aho.edad} años, sin rentas generales, intereses de capital mobiliario ${(aho.interesesCentimos / 100).toFixed(2)} €. ${aho.norma}.`,
          hechos: {
            ...sinHechos,
            edad: aho.edad,
            interesesCapitalMobiliario: aho.interesesCentimos,
          },
          esperado: {
            base_imponible_ahorro: aho.interesesCentimos,
            base_liquidable_ahorro: aho.interesesCentimos,
            cuota_integra_estatal: aho.cuotaIntegraEstatalCentimos,
          },
          deducciones: [],
          empates: [],
          escenarios: [],
          deduccionAutonomica: {
            estado: "no_aplica",
            adicionalVerificada: null,
          },
          arbitraje: aho.norma,
        })
      }
    }
  }

  const modelo2012A2025: Record<string, Modelo100Ejercicio> = {}
  for (let anio = 2012; anio <= 2025; anio++) {
    const m = modelo100[String(anio)]
    if (m !== undefined) modelo2012A2025[String(anio)] = m
  }

  const huellaContenido = sha256(JSON.stringify(casos))
  return {
    nombre: "contraste-estatal-boe-2012-2025",
    oraculo: {
      tipo: "banco-normativo",
      rol: "regresion",
      descripcion:
        "Verificación normativa estatal BOE 2012–2025 en aritmética exacta BigInt (arts. 19.2.f, 20, 57, 66, DA 35.ª LIRPF y RDL 9/2015) sobre celdas SinOraculo de los dos componentes de normativa estatal uniforme (trabajo y escala del ahorro). Nunca toca empates, rojos ni 2026 provisional.",
    },
    procedencia: {
      corte: "2026-12-19",
      ubicacion:
        "Fórmulas legales exactas del texto consolidado BOE-A-2006-20764 (LIRPF), sin importar datos ni funciones de lib/.",
      manifiesto: {
        archivo: "tests/contraste/generar-suites-boe-y-murcia.ts",
        sha256: huellaContenido,
      },
      fuentes: [
        {
          archivo: "BOE-A-2006-20764 (arts. 19.2.f, 20, 57, 66, DA 35.ª)",
          sha256: huellaContenido,
        },
      ],
      generador: "bun tests/contraste/generar-suites-boe-y-murcia.ts",
    },
    convenciones:
      "Declaración individual sin deducciones ni empates de medio céntimo. Los casos de trabajo solo fijan casillas del trabajo y base general; los casos de ahorro solo fijan base del ahorro y cuota íntegra estatal del ahorro (art. 66 + DA 35.ª), nunca acreditan escalas ni mínimos autonómicos.",
    modelo100: modelo2012A2025,
    casos,
  }
}

const banco = JSON.parse(readFileSync(BANCO_JSON, "utf8")) as SuiteContraste
const open = JSON.parse(readFileSync(OPEN_JSON, "utf8")) as SuiteContraste

const suiteMurcia = generarMurcia2024(banco.modelo100)
const dirMurcia = resolve(DIRECTORIO_SUITES, suiteMurcia.nombre)
mkdirSync(dirMurcia, { recursive: true })
writeFileSync(
  resolve(dirMurcia, "casos.json"),
  `${JSON.stringify(suiteMurcia, null, 2)}\n`
)
console.log(
  `${suiteMurcia.nombre}: ${suiteMurcia.casos.length} casos → ${dirMurcia}/casos.json`
)

const suiteBoe = generarContrasteEstatalBoe(banco.modelo100, [
  open,
  banco,
  suiteMurcia,
])
const dirBoe = resolve(DIRECTORIO_SUITES, suiteBoe.nombre)
mkdirSync(dirBoe, { recursive: true })
writeFileSync(
  resolve(dirBoe, "casos.json"),
  `${JSON.stringify(suiteBoe, null, 2)}\n`
)
console.log(
  `${suiteBoe.nombre}: ${suiteBoe.casos.length} casos → ${dirBoe}/casos.json`
)
