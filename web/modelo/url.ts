/**
 * El estado de la página en el fragmento de la URL: qué caso, qué fila, qué
 * grupos abiertos, qué comparación, qué tema y qué hechos ha cambiado el
 * ciudadano respecto del caso de partida. Un caso pegado en JSON no viaja
 * en la URL: se queda en el navegador. Tampoco una declaración propia en
 * Auditar: la URL sólo dice que hay una (`ext=propia`).
 */
import { residencias, type Residencia } from "@/lib/catalogo/esquema"
import {
  aniosFiscalesLegacy,
  type AnioFiscal,
} from "@/lib/dominio/normativa/anio-fiscal"

import {
  type Campo,
  type Caso,
  conEjercicio,
  conResidencia,
  DESPLIEGUES,
  type Despliegue,
  type IdCaso,
  alternarDespliegue,
  ejercicioDe,
  escribirCampo,
  leerCampo,
  residenciaDe,
  tieneDespliegue,
} from "./caso"
import { CASOS, casoInicial } from "./casos"
import type { Referencia } from "./comparar"

export type Tema = "claro" | "oscuro"
export type Vista = "hoja" | "graficas"
export type Modo = "liquidar" | "auditar"
/** Declaración contrastada en Auditar: la de ejemplo o una propia en memoria. */
export type Externa = "ejemplo" | "propia"

export interface EstadoUrl {
  readonly caso: IdCaso
  readonly sel: string | null
  readonly abre: ReadonlyArray<string> | null
  readonly cmp: Referencia | null
  readonly tema: Tema | null
  readonly vista: Vista
  readonly modo: Modo
  readonly boe: string | null
  readonly ext: Externa | null
  /** Cambios sobre el caso de partida. */
  readonly ejercicio: AnioFiscal | null
  readonly residencia: Residencia | null
  readonly despliegues: ReadonlyArray<Despliegue> | null
  readonly campos: Readonly<Partial<Record<Campo, bigint>>>
}

/** Orden en que se aplican los hechos: el salario antes que lo que depende de él. */
const CAMPOS: ReadonlyArray<Campo> = [
  "hijos",
  "salario",
  "cotizacion",
  "retenciones",
  "actividad.ingresos",
  "actividad.gastos",
  "actividad.reta",
  "alquiler.ingresos",
  "alquiler.gastos",
  "ahorro.intereses",
  "ahorro.dividendos",
  "plan",
]

const esAnio = (valor: number): valor is AnioFiscal =>
  (aniosFiscalesLegacy as ReadonlyArray<number>).includes(valor)
const esResidencia = (valor: string): valor is Residencia =>
  (residencias as ReadonlyArray<string>).includes(valor)
const esCaso = (valor: string): valor is Exclude<IdCaso, "json"> =>
  CASOS.some((c) => c.id === valor)

const leerReferencia = (texto: string | null): Referencia | null => {
  if (texto === null) return null
  const anio = Number(texto)
  if (Number.isInteger(anio) && esAnio(anio)) return { _tag: "Ejercicio", anio }
  return esResidencia(texto) ? { _tag: "Comunidad", residencia: texto } : null
}

export const leerFragmento = (hash: string): EstadoUrl => {
  const p = new URLSearchParams(hash.replace(/^#/, ""))
  const caso = p.get("caso")
  const ejercicio = Number(p.get("ejercicio"))
  const residencia = p.get("residencia")
  const campos: Partial<Record<Campo, bigint>> = {}
  for (const campo of CAMPOS) {
    const valor = p.get(campo)
    if (valor !== null && /^\d{1,12}$/.test(valor))
      campos[campo] = BigInt(valor)
  }
  const despliegues = p.get("con")
  return {
    caso:
      caso === "json"
        ? "json"
        : caso !== null && esCaso(caso)
          ? caso
          : "sueldo",
    sel: p.get("sel"),
    abre: p.has("abre")
      ? (p.get("abre") ?? "").split(",").filter((x) => x !== "")
      : null,
    cmp: leerReferencia(p.get("cmp")),
    tema:
      p.get("tema") === "oscuro"
        ? "oscuro"
        : p.get("tema") === "claro"
          ? "claro"
          : null,
    vista: p.get("vista") === "graficas" ? "graficas" : "hoja",
    modo: p.get("modo") === "auditar" ? "auditar" : "liquidar",
    boe: p.get("boe"),
    ext:
      p.get("ext") === "ejemplo"
        ? "ejemplo"
        : p.get("ext") === "propia"
          ? "propia"
          : null,
    ejercicio: esAnio(ejercicio) ? ejercicio : null,
    residencia:
      residencia !== null && esResidencia(residencia) ? residencia : null,
    despliegues:
      despliegues === null
        ? null
        : DESPLIEGUES.filter((d) => despliegues.split(",").includes(d)),
    campos,
  }
}

/**
 * El caso de partida con los cambios que trae la URL. De un caso pegado en
 * JSON la URL sólo dice que lo hubo: quien lo conserve en memoria lo repone.
 */
export const casoDeUrl = (estado: EstadoUrl): Caso => {
  let caso = casoInicial(estado.caso === "json" ? "sueldo" : estado.caso)
  if (estado.ejercicio !== null) caso = conEjercicio(caso, estado.ejercicio)
  if (estado.residencia !== null) caso = conResidencia(caso, estado.residencia)
  if (estado.despliegues !== null) {
    for (const despliegue of DESPLIEGUES) {
      if (
        tieneDespliegue(caso, despliegue) !==
        estado.despliegues.includes(despliegue)
      ) {
        caso = alternarDespliegue(caso, despliegue)
      }
    }
  }
  for (const campo of CAMPOS) {
    const valor = estado.campos[campo]
    if (valor !== undefined && leerCampo(caso, campo) !== null)
      caso = escribirCampo(caso, campo, valor)
  }
  return caso
}

/** Los hechos del caso que difieren del caso de partida. */
export const cambiosDelCaso = (
  caso: Caso
): Pick<EstadoUrl, "ejercicio" | "residencia" | "despliegues" | "campos"> => {
  if (caso.id === "json")
    return { ejercicio: null, residencia: null, despliegues: null, campos: {} }
  const inicial = casoInicial(caso.id)
  const campos: Partial<Record<Campo, bigint>> = {}
  for (const campo of CAMPOS) {
    const valor = leerCampo(caso, campo)
    if (valor === null) continue
    const precargado =
      (campo === "cotizacion" && caso.precargas.cotizacion) ||
      (campo === "retenciones" && caso.precargas.retenciones)
    if (!precargado && valor !== leerCampo(inicial, campo))
      campos[campo] = valor
    if (!precargado && campo === "cotizacion" && inicial.precargas.cotizacion)
      campos[campo] = valor
    if (!precargado && campo === "retenciones" && inicial.precargas.retenciones)
      campos[campo] = valor
  }
  const despliegues = DESPLIEGUES.filter((d) => tieneDespliegue(caso, d))
  const mismos = DESPLIEGUES.every(
    (d) => tieneDespliegue(inicial, d) === despliegues.includes(d)
  )
  return {
    ejercicio:
      ejercicioDe(caso) === ejercicioDe(inicial) ? null : ejercicioDe(caso),
    residencia:
      residenciaDe(caso) === residenciaDe(inicial) ? null : residenciaDe(caso),
    despliegues: mismos ? null : despliegues,
    campos,
  }
}

export const escribirFragmento = (estado: EstadoUrl): string => {
  const p = new URLSearchParams()
  if (estado.caso !== "sueldo") p.set("caso", estado.caso)
  if (estado.ejercicio !== null) p.set("ejercicio", String(estado.ejercicio))
  if (estado.residencia !== null) p.set("residencia", estado.residencia)
  if (estado.despliegues !== null) p.set("con", estado.despliegues.join(","))
  for (const campo of CAMPOS) {
    const valor = estado.campos[campo]
    if (valor !== undefined) p.set(campo, valor.toString())
  }
  if (estado.modo !== "liquidar") p.set("modo", estado.modo)
  if (estado.ext !== null) p.set("ext", estado.ext)
  if (estado.vista !== "hoja") p.set("vista", estado.vista)
  if (estado.sel !== null) p.set("sel", estado.sel)
  if (estado.abre !== null) p.set("abre", estado.abre.join(","))
  if (estado.cmp !== null)
    p.set(
      "cmp",
      estado.cmp._tag === "Ejercicio"
        ? String(estado.cmp.anio)
        : estado.cmp.residencia
    )
  if (estado.boe !== null) p.set("boe", estado.boe)
  if (estado.tema !== null) p.set("tema", estado.tema)
  const texto = p
    .toString()
    .replace(/%2C/g, ",")
    .replace(/%3A/g, ":")
    .replace(/%7C/g, "|")
  return texto === "" ? "" : `#${texto}`
}

/** Parámetros del fragmento que describen el caso y sus hechos. */
const PARAMETROS_DEL_CASO = [
  "caso",
  "ejercicio",
  "residencia",
  "con",
  ...CAMPOS,
]

/** Si dos fragmentos describen el mismo caso con los mismos hechos. */
export const mismoCaso = (a: string, b: string): boolean => {
  const pa = new URLSearchParams(a.replace(/^#/, ""))
  const pb = new URLSearchParams(b.replace(/^#/, ""))
  return PARAMETROS_DEL_CASO.every((clave) => pa.get(clave) === pb.get(clave))
}
