// Script entry point: lee en solo lectura las capturas de Renta WEB Open que
// conserva la rama archivada `procedencia-documental` (por commit fijo) y
// escribe la suite de verdad. Git, crypto y fs son la frontera.
// @effect-diagnostics effect/nodeBuiltinImport:off
// @effect-diagnostics effect/globalConsole:off
// @effect-diagnostics effect/preferSchemaOverJson:off
import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { resolve } from "node:path"

import { RESIDENCIAS } from "./adaptador-corte1"
import {
  CAMPOS_BANCO,
  type CampoBanco,
  type CasoContraste,
  type CasoExcluido,
  type Centimos,
  type FuenteVerificada,
  type HechosCaso,
  type SuiteContraste,
  type TrazabilidadOpen,
} from "./modelo"

/** `origin/procedencia-documental`, archivo congelado. Nunca se fusiona: solo se lee. */
const COMMIT = "a66968a8f29c675820793fdeb8a28a73da26470c"
const CORTE = "2026-11-20"
const NOMBRE_SUITE = "renta-web-open"
const DIRECTORIO = resolve(import.meta.dirname, "suites")
const SALIDA = resolve(DIRECTORIO, NOMBRE_SUITE, "casos.json")
const BANCO = resolve(DIRECTORIO, "banco-normativo-2026-11-29", "casos.json")

const FUENTES = {
  open2018Etapas: {
    archivo: "tests/fixtures/open-2018-etapas.json",
    sha256: "619b3a38b9af07127c5a132ed1830882b048373ba29ec2ea00f34fa45b843d92",
  },
  open2018Parciales: {
    archivo: "tests/fixtures/open-2018-parciales.json",
    sha256: "6474bf2b7d8d9f93cfa65e7bbf96eb37920ff7c1457d2215ec0be1a931b6e140",
  },
  open2019Etapas: {
    archivo: "tests/fixtures/open-2019-etapas.json",
    sha256: "00b05b8e750311ccf9caf6478ab44ba0a8268c74e6e997b0f2f9bd159c7412d2",
  },
  open2020Control: {
    archivo: "tests/fixtures/open-2020-2022-control.json",
    sha256: "0fde8e8d8ad15befab6c1ef27de549d07cfe824bdb26b4543e385d6c3ec01058",
  },
  c300: {
    archivo: "tests/fixtures/c300-variantes.json",
    sha256: "e5a34e57fa6b5286df06cda656eab8d9786a1327c66f06ca11c309038ed10c01",
  },
  correspondenciaSesion: {
    archivo: "tools/procedencia/simuladores/conjunta-estricta.mjs",
    sha256: "f8d4091cd279dfb9fa1e59847da1bb24731bc067dba5ea4c8262c980a9411b2e",
  },
  medicion2025: {
    archivo: "docs/procedencia/simuladores/medicion-2025/observaciones.json",
    sha256: "463411598b430d3e33b69ca575cd0d5c1c6c2a134f7579eb4f3058225e299a81",
  },
} as const satisfies Record<string, FuenteVerificada>

const DIRECTORIO_MEDICION = "docs/procedencia/simuladores/medicion-2025"

/**
 * Variable de la sesión guardada de Open (SES) → casilla del impreso, copiada
 * de `pdfMapping` en `FUENTES.correspondenciaSesion`. Allí `validatePdf` exige
 * que cada importe del PDF iguale su variable; el generador comprueba que la
 * fuente contiene cada par literal.
 */
const VARIABLES_SESION: Readonly<Record<string, string>> = {
  MPER: "0511",
  MPERAU: "0512",
  MDES: "0513",
  MDESAU: "0514",
  MPERFA: "0519",
  MPERFAAU: "0520",
  REDCONJUNTA: "0461",
  JREDU11: "0491",
  BLGRAL: "0500",
  BLGGRAV: "0505",
  CINTEST: "0545",
  CINTAUT: "0546",
  CLIQEST: "0570",
  CLIQAUT: "0571",
  CLEIN: "0585",
  CLAIN: "0586",
  CLIQT: "0587",
  CAUTLIQ: "0595",
  RET1: "0596",
  PAGOS: "0609",
  CDIF: "0610",
  RESULTADO: "0670",
}

const sha256 = (contenido: Buffer) =>
  createHash("sha256").update(contenido).digest("hex")

const leer = (fuente: FuenteVerificada): string => {
  const contenido = execFileSync(
    "git",
    ["show", `${COMMIT}:${fuente.archivo}`],
    {
      cwd: import.meta.dirname,
      maxBuffer: 64 * 1024 * 1024,
    }
  )
  const obtenido = sha256(contenido)
  if (obtenido !== fuente.sha256) {
    throw new Error(
      `${fuente.archivo}: SHA-256 ${obtenido}, se esperaba ${fuente.sha256}`
    )
  }
  return contenido.toString("utf8")
}

/** Importe de la fuente (`17000.41`, `499.5`, `-600.0`) a céntimos sin coma flotante. */
const centimos = (texto: string): Centimos => {
  const partes = /^(-?)(\d+)(?:\.(\d{1,2})0*)?$/.exec(texto)
  if (partes === null) throw new Error(`Importe no reconocido: ${texto}`)
  const [, signo, enteros, decimales = ""] = partes
  const valor = Number(enteros) * 100 + Number(decimales.padEnd(2, "0"))
  return signo === "-" ? -valor : valor
}

const euros = (c: Centimos) =>
  `${c < 0 ? "−" : ""}${Math.floor(Math.abs(c) / 100)
    .toString()
    .replace(
      /\B(?=(\d{3})+(?!\d))/g,
      "."
    )},${String(Math.abs(c) % 100).padStart(2, "0")} €`

// ---------------------------------------------------------------------------
// Entrada del simulador tal como la conserva la fuente archivada.

interface RendimientoOpen {
  readonly clase: string
  readonly integro: string
  readonly cotizaciones: {
    readonly clase: string
    readonly seguridadSocial: string
    readonly derechosPasivos: string
    readonly colegiosHuerfanos: string
  }
  readonly sindicato: { readonly importe: string; readonly satisfecho: string }
  readonly colegio: {
    readonly importe: string
    readonly satisfecho: string
    readonly obligatorio: string
    readonly finesEsenciales?: string
  }
  readonly defensa: {
    readonly importe: string
    readonly satisfecho: string
    readonly litigioDirectoPagador: string
  }
}

interface EntradaOpen {
  readonly ejercicio: number
  readonly comunidadAutonoma: string
  readonly edad: number
  readonly modalidad: string
  readonly residenciaTodoElAnio: boolean
  readonly devengo: string
  readonly otrasRentas: string
  readonly familiaresConDerechoMinimo: string
  readonly discapacidad: string
  readonly reduccionesBase: string
  readonly saldosAnteriores: string
  readonly deducciones: string
  readonly rentasExtranjeras: string
  readonly especialidades: string
  readonly perfil: string
  readonly trabajo: {
    readonly reduccionesArt18: string
    readonly movilidad: string
    readonly discapacidadActiva: string
    readonly rendimientos: ReadonlyArray<RendimientoOpen>
  } | null
  readonly retenciones: ReadonlyArray<{
    readonly importe: string
    readonly efectiva: boolean
  }>
}

const CLAVES_ENTRADA = new Set([
  "ejercicio",
  "comunidadAutonoma",
  "edad",
  "modalidad",
  "residenciaTodoElAnio",
  "devengo",
  "otrasRentas",
  "familiaresConDerechoMinimo",
  "discapacidad",
  "reduccionesBase",
  "saldosAnteriores",
  "deducciones",
  "rentasExtranjeras",
  "especialidades",
  "perfil",
  "conciliacion",
  "trabajo",
  "retenciones",
])

const NOMBRE_TERRITORIO = new Map(
  Object.entries(RESIDENCIAS).map(([nombre, id]) => [id as string, nombre])
)

/**
 * Por qué la entrada no cabe en el modelo de hechos del contraste, o `null` si
 * cabe sin aproximar. Ante cualquier valor no previsto, excluye.
 */
const motivoExclusion = (e: EntradaOpen): string | null => {
  const extra = Object.keys(e).filter((clave) => !CLAVES_ENTRADA.has(clave))
  if (extra.length > 0)
    return `entrada con campos no transcritos: ${extra.join(", ")}`
  if (e.modalidad !== "individual") return `tributación ${e.modalidad}`
  if (e.perfil !== "solo-trabajo") return `perfil ${e.perfil}`
  if (e.familiaresConDerechoMinimo !== "ninguno")
    return "mínimos familiares por derechos: hechos aún no transcritos al contraste"
  if (!NOMBRE_TERRITORIO.has(e.comunidadAutonoma))
    return `territorio ${e.comunidadAutonoma}`
  const neutros: ReadonlyArray<readonly [string, unknown, unknown]> = [
    ["discapacidad", e.discapacidad, "ninguna"],
    ["residenciaTodoElAnio", e.residenciaTodoElAnio, true],
    ["devengo", e.devengo, `${e.ejercicio}-12-31`],
    ["otrasRentas", e.otrasRentas, "ninguna"],
    ["reduccionesBase", e.reduccionesBase, "ninguna"],
    ["saldosAnteriores", e.saldosAnteriores, "ninguno"],
    ["rentasExtranjeras", e.rentasExtranjeras, "ninguna"],
    ["especialidades", e.especialidades, "ninguna"],
    ["trabajo.reduccionesArt18", e.trabajo?.reduccionesArt18, "ninguna"],
    ["trabajo.movilidad", e.trabajo?.movilidad, "ninguna"],
    ["trabajo.discapacidadActiva", e.trabajo?.discapacidadActiva, "ninguna"],
  ]
  const distinto = neutros.find(([, valor, esperado]) => valor !== esperado)
  if (distinto !== undefined) return `${distinto[0]} = ${String(distinto[1])}`
  if (!["ninguna", "solo-da61-si-procede"].includes(e.deducciones))
    return `deducciones ${e.deducciones}`
  const rendimientos = e.trabajo?.rendimientos ?? []
  if (rendimientos.length !== 1)
    return `${rendimientos.length} rendimientos del trabajo`
  const [r] = rendimientos as [RendimientoOpen]
  if (r.clase !== "empleo-laboral") return `rendimiento ${r.clase}`
  if (r.cotizaciones.clase !== "efectivas")
    return `cotizaciones ${r.cotizaciones.clase}`
  if (
    [r.sindicato.satisfecho, r.colegio.satisfecho, r.defensa.satisfecho].some(
      (s) => s !== "si"
    ) ||
    (centimos(r.colegio.importe) > 0 &&
      (r.colegio.obligatorio !== "si" || r.colegio.finesEsenciales !== "si")) ||
    (centimos(r.defensa.importe) > 0 &&
      r.defensa.litigioDirectoPagador !== "si")
  )
    return "gastos del art. 19.2 con requisitos no acreditados"
  if (e.retenciones.some((ret) => !ret.efectiva))
    return "retenciones no efectivas"
  return null
}

const hechosDe = (e: EntradaOpen): HechosCaso => {
  const [r] = e.trabajo!.rendimientos as [RendimientoOpen]
  // El colegio tiene límite propio (art. 19.2.d) y el sindicato no: nunca se suman.
  const sindicato = centimos(r.sindicato.importe)
  const colegio = centimos(r.colegio.importe)
  return {
    edad: e.edad,
    trabajo: {
      integro: centimos(r.integro),
      cotizacionesTrabajador:
        centimos(r.cotizaciones.seguridadSocial) +
        centimos(r.cotizaciones.derechosPasivos) +
        centimos(r.cotizaciones.colegiosHuerfanos),
      prolongacionLaboralTras65: false,
      gastosDefensaJuridica: centimos(r.defensa.importe),
      ...(sindicato > 0 ? { cuotasSindicales: sindicato } : {}),
      ...(colegio > 0 ? { cuotasColegioProfesionalObligatorio: colegio } : {}),
    },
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
}

const textoHechos = (e: EntradaOpen, h: HechosCaso) => {
  const t = h.trabajo!
  const otros = [
    t.gastosDefensaJuridica > 0
      ? `defensa jurídica ${euros(t.gastosDefensaJuridica)}`
      : null,
    (t.cuotasSindicales ?? 0) > 0
      ? `cuotas sindicales ${euros(t.cuotasSindicales!)}`
      : null,
    (t.cuotasColegioProfesionalObligatorio ?? 0) > 0
      ? `colegio profesional obligatorio ${euros(t.cuotasColegioProfesionalObligatorio!)}`
      : null,
  ].filter((x) => x !== null)
  const retenciones = e.retenciones.reduce(
    (total, r) => total + centimos(r.importe),
    0
  )
  return [
    `${NOMBRE_TERRITORIO.get(e.comunidadAutonoma)} ${e.ejercicio}, declaración individual, ${e.edad} años, residente todo el año, sin familiares con derecho a mínimo ni discapacidad.`,
    `Trabajo por cuenta ajena: íntegro ${euros(t.integro)}, cotizaciones efectivas ${euros(t.cotizacionesTrabajador)}${otros.length === 0 ? ", sin otros gastos" : `, ${otros.join(", ")}`}.`,
    `Retenciones ${euros(retenciones)}. Deducciones: ${e.deducciones === "ninguna" ? "ninguna" : "solo la de la DA 61.ª si procede"}.`,
  ].join(" ")
}

// ---------------------------------------------------------------------------
// Casillas observadas.

type CasillaOficial = {
  readonly pdf: string | null
  readonly ses: string | null
  readonly status: string
}

/** Casillas acreditadas con el mismo importe en el PDF y en la sesión; `reserva` no se usa. */
const casillasAcreditadas = (
  id: string,
  oficial: Readonly<Record<string, CasillaOficial>>
): Record<string, Centimos> =>
  Object.fromEntries(
    Object.entries(oficial)
      .filter(([, c]) => c.status === "acreditada")
      .map(([casilla, c]): readonly [string, Centimos] => {
        if (
          c.pdf === null ||
          c.ses === null ||
          centimos(c.pdf) !== centimos(c.ses)
        ) {
          throw new Error(`${id}/${casilla}: acreditada sin PDF y SES iguales`)
        }
        return [casilla, centimos(c.pdf)]
      })
      .toSorted(([a], [b]) => a.localeCompare(b))
  )

/** Variables de la sesión con casilla conocida → casilla e importe. Una variable repetida con otro importe es un error. */
const casillasDeVariables = (
  id: string,
  variables: ReadonlyArray<readonly [string, string | null]>
): Record<string, Centimos> => {
  const casillas = new Map<string, Centimos>()
  for (const [variable, valor] of variables) {
    const casilla = VARIABLES_SESION[variable]
    if (casilla === undefined || valor === null) continue
    const importe = centimos(valor)
    const previo = casillas.get(casilla)
    if (previo !== undefined && previo !== importe) {
      throw new Error(`${id}: ${variable} con dos importes en la sesión`)
    }
    casillas.set(casilla, importe)
  }
  return Object.fromEntries(
    [...casillas].toSorted(([a], [b]) => a.localeCompare(b))
  )
}

const variablesSesion = (persistencia: string) =>
  [...persistencia.matchAll(/^\s*([A-Z0-9_]+)~1~(.*)$/gm)].map(
    (m) => [m[1]!, m[2]!.trim()] as const
  )

const cabeceraSesion = (persistencia: string): Record<string, string> => {
  const cabecera = /^<\?xml([^?]*)\?>/.exec(persistencia)?.[1] ?? ""
  return Object.fromEntries(
    [
      ...cabecera.matchAll(
        /(VersionReglas|VersionModelo|EjModelo|FechaCreacion)="([^"]*)"/g
      ),
    ].map((m) => [m[1]!, m[2]!])
  )
}

/** Huellas SHA-256 de las referencias de la fuente, sin sus rutas locales. */
const huellasDe = (registro: Record<string, unknown>) => {
  const refs = {
    ...registro,
    ...((registro.refs as Record<string, unknown>) ?? {}),
  }
  const huellas: Record<string, string> = {}
  let lote: string | null = null
  for (const clave of [
    "ses",
    "pdf",
    "summary",
    "captureReceipt",
    "receipt",
    "source",
  ]) {
    const ref = refs[clave] as { sha256?: string; path?: string } | undefined
    if (ref?.sha256 === undefined) continue
    huellas[clave] = ref.sha256
    lote ??= /simuladores\/([^/]+)\/sha256\//.exec(ref.path ?? "")?.[1] ?? null
  }
  return { huellas, lote }
}

// ---------------------------------------------------------------------------

type Modelo100 = SuiteContraste["modelo100"]

/**
 * Casilla que iguala a la del Modelo 100 en los perfiles de la suite. Desde
 * 2018, la cuota íntegra (0545, 0546) es la cuota general (0532, 0533) más la
 * del ahorro, y `motivoExclusion` solo admite perfiles sin base del ahorro.
 * Open acredita la cuota general en 2018–2020 y no muestra la íntegra.
 */
const CUOTA_GENERAL: Readonly<Partial<Record<CampoBanco, string>>> = {
  cuota_integra_estatal: "0532",
  cuota_integra_autonomica: "0533",
}

const esperadoDe = (
  id: string,
  casillas: Readonly<Record<string, Centimos>>,
  ejercicio: number,
  modelo100: Modelo100
): Pick<CasoContraste, "esperado"> &
  Pick<TrazabilidadOpen, "equivalencias"> => {
  const numeracion = modelo100[String(ejercicio)]?.casillas
  if (numeracion === null || numeracion === undefined) {
    throw new Error(`Sin numeración del Modelo 100 para ${ejercicio}`)
  }
  const lecturas = CAMPOS_BANCO.flatMap((campo: CampoBanco) => {
    const casilla = numeracion[campo]
    const propia = casilla === undefined ? undefined : casillas[casilla]
    const equivalente = CUOTA_GENERAL[campo]
    const igual = equivalente === undefined ? undefined : casillas[equivalente]
    if (propia !== undefined && igual !== undefined && propia !== igual) {
      throw new Error(`${id}: ${casilla} y ${equivalente} difieren sin ahorro`)
    }
    if (propia !== undefined) return [{ campo, importe: propia }]
    return igual === undefined
      ? []
      : [{ campo, importe: igual, casilla: equivalente! }]
  })
  return {
    esperado: Object.fromEntries(lecturas.map((l) => [l.campo, l.importe])),
    equivalencias: Object.fromEntries(
      lecturas.flatMap((l) => ("casilla" in l ? [[l.campo, l.casilla]] : []))
    ),
  }
}

interface Captura {
  readonly id: string
  readonly categoria: string
  readonly estado: string
  readonly entrada: EntradaOpen
  readonly trazabilidad: Omit<TrazabilidadOpen, "equivalencias">
}

const casoDe = (captura: Captura, modelo100: Modelo100): CasoContraste => {
  const { entrada } = captura
  const hechos = hechosDe(entrada)
  const { esperado, equivalencias } = esperadoDe(
    captura.id,
    captura.trazabilidad.casillas,
    entrada.ejercicio,
    modelo100
  )
  return {
    id: captura.id,
    ejercicio: entrada.ejercicio,
    territorio: NOMBRE_TERRITORIO.get(entrada.comunidadAutonoma)!,
    categoria: captura.categoria,
    defecto: null,
    estadoBanco: captura.estado,
    hechosTexto: textoHechos(entrada, hechos),
    hechos,
    esperado,
    deducciones: [],
    empates: [],
    escenarios: [],
    deduccionAutonomica: { estado: "no_aplica", adicionalVerificada: null },
    arbitraje: null,
    trazabilidad: { ...captura.trazabilidad, equivalencias },
  }
}

interface CasoHistorico {
  readonly id: string
  readonly caseHash: string
  readonly input: EntradaOpen
  readonly official: Readonly<Record<string, CasillaOficial>>
  readonly groups?: ReadonlyArray<string>
  readonly group?: string
}

const ESTADO_HISTORICO = "acreditado en Renta WEB Open (PDF = SES)"
const LECTURA_HISTORICO =
  "Casillas `acreditada` con el mismo importe en PDF y SES; las `reserva` (0023, 0414) no se usan."

const historicos = (
  fuente: FuenteVerificada,
  casos: ReadonlyArray<CasoHistorico>,
  categoria: (c: CasoHistorico) => string
) =>
  casos.map((c) => {
    if (c.groups?.includes("experimento-aislado") === true) {
      return {
        _tag: "Excluido" as const,
        excluido: {
          id: c.id,
          fuente: fuente.archivo,
          motivo:
            "experimento aislado: la fuente prohíbe promoverlo a la matriz",
        },
      }
    }
    const motivo = motivoExclusion(c.input)
    if (motivo !== null) {
      return {
        _tag: "Excluido" as const,
        excluido: { id: c.id, fuente: fuente.archivo, motivo },
      }
    }
    const { huellas, lote } = huellasDe(c as unknown as Record<string, unknown>)
    return {
      _tag: "Captura" as const,
      hash: c.caseHash,
      captura: {
        id: `open${c.input.ejercicio}-${c.id}`,
        categoria: categoria(c),
        estado: ESTADO_HISTORICO,
        entrada: c.input,
        trazabilidad: {
          campana: c.input.ejercicio,
          sesion: null,
          lote,
          fuente,
          huellas,
          casillas: casillasAcreditadas(c.id, c.official),
          lectura: LECTURA_HISTORICO,
        },
      } satisfies Captura,
    }
  })

const main = () => {
  const correspondencia = leer(FUENTES.correspondenciaSesion)
  for (const [variable, casilla] of Object.entries(VARIABLES_SESION)) {
    if (!correspondencia.includes(`'${casilla}':'${variable}'`)) {
      throw new Error(
        `La correspondencia ${casilla} → ${variable} no está en la fuente`
      )
    }
  }
  const banco = JSON.parse(readFileSync(BANCO, "utf8")) as SuiteContraste
  const ejercicios = [2018, 2019, 2020, 2025]
  const modelo100: Modelo100 = Object.fromEntries(
    ejercicios.map((e) => [String(e), banco.modelo100[String(e)]!])
  )

  const etapas2018 = JSON.parse(leer(FUENTES.open2018Etapas)) as {
    cases: CasoHistorico[]
  }
  const parciales2018 = JSON.parse(leer(FUENTES.open2018Parciales)) as {
    cases: CasoHistorico[]
  }
  const etapas2019 = JSON.parse(leer(FUENTES.open2019Etapas)) as {
    cases: CasoHistorico[]
  }
  const control2020 = JSON.parse(leer(FUENTES.open2020Control)) as {
    cases: CasoHistorico[]
  }
  const resultadosHistoricos = [
    ...historicos(
      FUENTES.open2018Etapas,
      etapas2018.cases,
      (c) => `open-2018-etapas: ${(c.groups ?? []).join(", ")}`
    ),
    ...historicos(
      FUENTES.open2018Parciales,
      parciales2018.cases,
      () => "open-2018-parciales"
    ),
    ...historicos(
      FUENTES.open2019Etapas,
      etapas2019.cases,
      (c) => `open-2019-etapas: ${c.group}`
    ),
    ...historicos(
      FUENTES.open2020Control,
      control2020.cases,
      () => "open-2020-control"
    ),
  ]

  // Una misma entrada capturada dos veces solo cuenta una; si sus casillas difieren, la fuente es incoherente.
  const porHuella = new Map<string, Captura>()
  const excluidos: CasoExcluido[] = []
  for (const r of resultadosHistoricos) {
    if (r._tag === "Excluido") {
      excluidos.push(r.excluido)
      continue
    }
    const clave = `${r.captura.entrada.ejercicio}:${r.hash}`
    const previa = porHuella.get(clave)
    if (previa === undefined) {
      porHuella.set(clave, r.captura)
    } else if (
      JSON.stringify(previa.trazabilidad.casillas) !==
      JSON.stringify(r.captura.trazabilidad.casillas)
    ) {
      throw new Error(
        `${r.captura.id}: misma entrada que ${previa.id} con otras casillas`
      )
    } else {
      excluidos.push({
        id: r.captura.id,
        fuente: r.captura.trazabilidad.fuente.archivo,
        motivo: `misma entrada y casillas que ${previa.id}`,
      })
    }
  }

  const c300 = JSON.parse(leer(FUENTES.c300)) as ReadonlyArray<{
    id: string
    entrada: EntradaOpen
    fields: Readonly<Record<string, string | null>>
    pdfSha256: string
    sesSha256: string
  }>
  const capturasC300 = c300.flatMap((c): Captura[] => {
    const motivo = motivoExclusion(c.entrada)
    if (motivo !== null) {
      excluidos.push({ id: c.id, fuente: FUENTES.c300.archivo, motivo })
      return []
    }
    return [
      {
        id: `open2025-c300-${c.id}`,
        categoria: "c300-territorios",
        estado:
          "sesión de Renta WEB Open con correspondencia SES → casilla verificada",
        entrada: c.entrada,
        trazabilidad: {
          campana: c.entrada.ejercicio,
          sesion: null,
          lote: null,
          fuente: FUENTES.c300,
          huellas: { ses: c.sesSha256, pdf: c.pdfSha256 },
          casillas: casillasDeVariables(c.id, Object.entries(c.fields)),
          lectura:
            "Variables de la sesión con casilla en la correspondencia SES → PDF de la fuente archivada; el resto de variables no se usa.",
        },
      },
    ]
  })

  const medicion = JSON.parse(leer(FUENTES.medicion2025)) as {
    casos: ReadonlyArray<{
      id: string
      grupo: string
      estado: string
      entradaAPI: EntradaOpen
      resultadoOpenEUR: string | null
      evidenciaOpen?: {
        ses: {
          archivo: string
          sha256: string
          originalComprimidoSha256: string
        }
        pdf: { archivo: string; sha256: string }
      }
    }>
  }
  const fuentesSesion: FuenteVerificada[] = []
  const capturas2025 = medicion.casos.flatMap((c): Captura[] => {
    const fuenteCaso = FUENTES.medicion2025.archivo
    if (c.estado !== "capturado" || c.evidenciaOpen === undefined) {
      excluidos.push({
        id: c.id,
        fuente: fuenteCaso,
        motivo: `estado de la medición: ${c.estado} (grupo ${c.grupo})`,
      })
      return []
    }
    const motivo = motivoExclusion(c.entradaAPI)
    if (motivo !== null) {
      excluidos.push({ id: c.id, fuente: fuenteCaso, motivo })
      return []
    }
    const ses: FuenteVerificada = {
      archivo: `${DIRECTORIO_MEDICION}/${c.evidenciaOpen.ses.archivo}`,
      sha256: c.evidenciaOpen.ses.sha256,
    }
    fuentesSesion.push(ses)
    const persistencia = leer(ses)
    const casillas = casillasDeVariables(c.id, variablesSesion(persistencia))
    if (
      c.resultadoOpenEUR === null ||
      casillas["0670"] !== centimos(c.resultadoOpenEUR)
    ) {
      throw new Error(`${c.id}: la sesión no reproduce el resultado medido`)
    }
    return [
      {
        id: c.id,
        categoria: `medicion-2025: ${c.grupo}`,
        estado:
          "sesión de Renta WEB Open con correspondencia SES → casilla verificada",
        entrada: c.entradaAPI,
        trazabilidad: {
          campana: c.entradaAPI.ejercicio,
          sesion: cabeceraSesion(persistencia),
          lote: null,
          fuente: ses,
          huellas: {
            ses: c.evidenciaOpen.ses.sha256,
            sesOriginalComprimida: c.evidenciaOpen.ses.originalComprimidoSha256,
            pdf: c.evidenciaOpen.pdf.sha256,
          },
          casillas,
          lectura:
            "Variables de la sesión guardada (transcripción Latin-1 → UTF-8 conservada en la fuente) con casilla en la correspondencia SES → PDF; las variables ausentes quedan sin oráculo.",
        },
      },
    ]
  })

  const capturas = [...porHuella.values(), ...capturasC300, ...capturas2025]
  const casos = capturas
    .map((captura) => casoDe(captura, modelo100))
    .toSorted(
      (a, b) =>
        a.ejercicio - b.ejercicio ||
        a.territorio.localeCompare(b.territorio, "es") ||
        a.id.localeCompare(b.id)
    )
  const fuentes: FuenteVerificada[] = [
    ...Object.values(FUENTES),
    ...fuentesSesion,
  ]
  const manifiesto = fuentes
    .map((f) => `${f.sha256}  ${f.archivo}\n`)
    .toSorted()
    .join("")

  const suite: SuiteContraste = {
    nombre: NOMBRE_SUITE,
    oraculo: {
      tipo: "renta-web-open",
      rol: "verdad",
      descripcion:
        "Capturas reales de Renta WEB Open (campañas 2018, 2019, 2020 y 2025) de perfiles sintéticos introducidos en el simulador público. Fijan la nota del motor; mandan sobre el banco normativo.",
    },
    procedencia: {
      corte: CORTE,
      ubicacion: `Rama archivada \`procedencia-documental\` de este repositorio, commit ${COMMIT}, leída sin fusionar. Las sesiones y PDF originales de 2018–2020 viven fuera de Git y se identifican por su SHA-256.`,
      manifiesto: {
        archivo: `git show ${COMMIT}:<archivo> (SHA-256 de cada fuente)`,
        sha256: sha256(Buffer.from(manifiesto)),
      },
      fuentes: fuentes.toSorted((a, b) => a.archivo.localeCompare(b.archivo)),
      generador: "bun tests/contraste/generar-open.ts",
    },
    convenciones:
      "Importes en EUR del impreso de Renta WEB Open. Perfiles inventados (no son declaraciones de personas reales): declaración individual, residencia todo el año, un único rendimiento del trabajo por cuenta ajena con cotizaciones efectivas, sin familiares con derecho a mínimo, discapacidad, otras rentas, reducciones de la base ni saldos anteriores. En 2025 la deducción de la DA 61.ª se aplica tras la cuota líquida (0587 → 0595) y no altera 0570 ni 0571. Solo entran casillas acreditadas: en 2018–2020, las `acreditada` con el mismo importe en PDF y SES; en 2025, las variables de la sesión con correspondencia SES → casilla verificada contra el PDF por la fuente. `esperado` toma una casilla solo si su número coincide con el del Modelo 100 del año o si la iguala en estos perfiles: sin base del ahorro, la cuota íntegra (0545, 0546) es la cuota general (0532, 0533), que es lo que Open acredita en 2018–2020; `trazabilidad.equivalencias` registra esas lecturas. Lo que Open no mostró queda sin oráculo.",
    modelo100,
    casos,
    excluidos: excluidos.toSorted(
      (a, b) => a.fuente.localeCompare(b.fuente) || a.id.localeCompare(b.id)
    ),
  }
  writeFileSync(SALIDA, `${JSON.stringify(suite, null, 2)}\n`)
  console.log(
    `${casos.length} casos de Renta WEB Open, ${suite.excluidos!.length} capturas excluidas → ${SALIDA}`
  )
}

main()
