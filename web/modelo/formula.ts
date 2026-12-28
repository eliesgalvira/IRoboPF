/**
 * La fórmula de una fila, leída de la regla de propagación del nodo.
 *
 * - Una regla lineal se escribe con los términos que tienen fila en la hoja.
 *   Un término sin fila se expande en sus propios términos mientras su regla
 *   sea lineal o una identidad. Un suelo en cero se escribe `máx(0, …)` y
 *   sólo se omite cuando todos los términos suman y ninguno puede ser
 *   negativo.
 * - Los gastos del trabajo y los de una actividad de la hoja son nodos hoja
 *   que suman sus entradas: se escriben con las filas de esas entradas.
 * - Una regla no lineal se escribe como función de sus entradas.
 * - La deducción de la DA 61.ª es un nodo hoja para el grafo, porque el
 *   motor la recibe calculada al cierre: se escribe como función de los
 *   cinco datos que la hoja le pidió, cada uno en su fila o su nodo.
 *
 * Los términos a cero sin fila se apartan y se dicen aparte: nunca se omiten
 * sin decirlo.
 */
import type {
  GrafoProcedencia,
  IdNodoProcedencia,
  NodoProcedencia,
} from "@/lib/dominio/irpf/auditoria/grafo-procedencia"

import { centimosDeDecimal } from "./dinero"
import {
  type DeduccionTrabajo,
  NODO_DEDUCCION_TRABAJO,
} from "./deduccion-trabajo"
import { type Fila, simboloDeClave } from "./hoja"

export type Expresion =
  /** Término con fila en la hoja: chip de color y carril. */
  | { readonly _tag: "Fila"; readonly fila: Fila }
  /** Nodo del grafo sin fila: chip neutro que abre su lente. */
  | {
      readonly _tag: "Nodo"
      readonly nodo: NodoProcedencia
      readonly simbolo: string
    }
  /** Dato que entra en una regla no lineal: hecho declarado o parámetro del catálogo. */
  | {
      readonly _tag: "Dato"
      readonly simbolo: string
      readonly etiqueta: string
      readonly valor: string
      readonly centimos: bigint | null
      readonly origen: "hecho" | "catalogo"
    }
  | {
      readonly _tag: "Suma"
      readonly terminos: ReadonlyArray<Termino>
      readonly sueloCero: boolean
    }

export interface Termino {
  readonly signo: 1 | -1
  readonly expresion: Expresion
}

export type Cuerpo =
  | {
      readonly _tag: "Suma"
      readonly terminos: ReadonlyArray<Termino>
      readonly sueloCero: boolean
    }
  | {
      readonly _tag: "Funcion"
      readonly argumentos: ReadonlyArray<Expresion>
      /** Nombre de la función, si no es el de la regla del nodo. */
      readonly nombre?: string
    }
  /** Hecho declarado o importe del catálogo: no tiene fórmula. */
  | { readonly _tag: "Dato" }

export interface Formula {
  readonly cuerpo: Cuerpo
  /** Términos a cero sin fila que la fórmula no escribe. */
  readonly aCero: ReadonlyArray<NodoProcedencia>
}

interface Indices {
  readonly grafo: GrafoProcedencia
  readonly porNodo: ReadonlyMap<IdNodoProcedencia, Fila>
  /** Nodos hoja que la hoja escribe como suma de varias filas. */
  readonly sumandos: ReadonlyMap<IdNodoProcedencia, ReadonlyArray<Fila>>
  /** Filas de entradas, por `nodo|clave`. */
  readonly entradas: ReadonlyMap<string, Fila>
  readonly deduccionTrabajo: DeduccionTrabajo | null
}

export const indices = (
  grafo: GrafoProcedencia,
  filas: ReadonlyArray<Fila>,
  deduccionTrabajo: DeduccionTrabajo | null = null
): Indices => {
  const porNodo = new Map<IdNodoProcedencia, Fila>()
  const sumandos = new Map<IdNodoProcedencia, Array<Fila>>()
  const entradas = new Map<string, Fila>()
  for (const fila of filas) {
    if (fila.origen._tag === "Nodo") porNodo.set(fila.origen.nodo, fila)
    if (fila.origen._tag === "Entrada")
      entradas.set(`${fila.origen.nodo}|${fila.origen.clave}`, fila)
    if (
      fila.origen._tag === "Entrada" &&
      fila.origen.nodo === "trabajo.gastos_deducibles"
    ) {
      sumandos.set(fila.origen.nodo, [
        ...(sumandos.get(fila.origen.nodo) ?? []),
        fila,
      ])
    }
    if (
      fila.origen._tag === "Hecho" &&
      (fila.origen.alimenta === "actividad.gastos_deducibles" ||
        fila.origen.alimenta === "trabajo.gastos_deducibles")
    ) {
      sumandos.set(fila.origen.alimenta, [
        ...(sumandos.get(fila.origen.alimenta) ?? []),
        fila,
      ])
    }
  }
  // Sólo vale escribir un nodo como suma de filas si las filas suman el nodo.
  for (const [id, filasNodo] of sumandos) {
    const total = filasNodo.reduce((suma, f) => suma + f.centimos, 0n)
    if (total !== grafo.porId[id]?.cifra.centimos) sumandos.delete(id)
  }
  return { grafo, porNodo, sumandos, entradas, deduccionTrabajo }
}

const simboloDeNodo = (nodo: NodoProcedencia, clavePadre: string | null) =>
  simboloDeClave(clavePadre ?? nodo.id)

/** Si el valor del término no puede ser negativo por su propia regla. */
const noNegativo = (expresion: Expresion, ix: Indices): boolean => {
  switch (expresion._tag) {
    case "Suma":
      return (
        expresion.sueloCero ||
        expresion.terminos.every(
          (t) => t.signo === 1 && noNegativo(t.expresion, ix)
        )
      )
    case "Fila":
    case "Nodo": {
      const id =
        expresion._tag === "Fila" ? filaNodo(expresion.fila) : expresion.nodo.id
      return id !== null && reglaNoNegativa(id, ix)
    }
    case "Dato":
      return false
  }
}

const reglaNoNegativa = (id: IdNodoProcedencia, ix: Indices): boolean => {
  const nodo = ix.grafo.porId[id]
  if (nodo === undefined) return false
  const regla = nodo.propagacion
  if (regla._tag === "Lineal") return regla.sueloCero
  if (regla._tag === "Identidad") return reglaNoNegativa(regla.origen, ix)
  return false
}

const filaNodo = (fila: Fila): IdNodoProcedencia | null =>
  fila.origen._tag === "Nodo" ? fila.origen.nodo : null

/** Aplana sumas sin suelo dentro de sumas: `a − (b + c)` es `a − b − c`. */
const aplanar = (terminos: ReadonlyArray<Termino>): ReadonlyArray<Termino> =>
  terminos.flatMap((t) =>
    t.expresion._tag === "Suma" && !t.expresion.sueloCero
      ? aplanar(t.expresion.terminos).map((interno) => ({
          signo: (t.signo * interno.signo) as 1 | -1,
          expresion: interno.expresion,
        }))
      : [t]
  )

interface Acumulado {
  readonly aCero: Array<NodoProcedencia>
}

const expandir = (
  id: IdNodoProcedencia,
  ix: Indices,
  acc: Acumulado,
  clavePadre: string | null
): Expresion | null => {
  const fila = ix.porNodo.get(id)
  if (fila !== undefined) return { _tag: "Fila", fila }
  const nodo = ix.grafo.porId[id]
  if (nodo === undefined) return null
  const sumandos = ix.sumandos.get(id)
  if (sumandos !== undefined) {
    return {
      _tag: "Suma",
      sueloCero: false,
      terminos: sumandos.map((f) => ({
        signo: 1,
        expresion: { _tag: "Fila", fila: f },
      })),
    }
  }
  const regla = nodo.propagacion
  if (regla._tag === "Identidad")
    return expandir(regla.origen, ix, acc, clavePadre)
  if (regla._tag === "Lineal") {
    const suma = sumaLineal(regla.terminos, regla.sueloCero, ix, acc)
    return suma
  }
  if (nodo.cifra.centimos === 0n) {
    acc.aCero.push(nodo)
    return null
  }
  return { _tag: "Nodo", nodo, simbolo: simboloDeNodo(nodo, clavePadre) }
}

/** Fila de un nodo o del nodo del que es identidad (0505 → 0500). */
const filaPorIdentidad = (id: IdNodoProcedencia, ix: Indices): Fila | null => {
  const fila = ix.porNodo.get(id)
  if (fila !== undefined) return fila
  const regla = ix.grafo.porId[id]?.propagacion
  return regla?._tag === "Identidad" ? filaPorIdentidad(regla.origen, ix) : null
}

/** `escala.general.estatal` → `ESCALA_GENERAL_ESTATAL`. */
const simboloCatalogo = (clave: string) =>
  clave.replace(/[^A-Za-z0-9]+/g, "_").toUpperCase()

/**
 * Entradas declaradas que suman en una regla lineal sin ser término suyo: la
 * base imponible general recibe así las rentas que no tienen nodo. Sólo se
 * añaden si con ellas los términos cuadran con el importe del nodo.
 */
const entradasHecho = (
  nodo: NodoProcedencia,
  terminos: ReadonlyArray<{
    readonly nodo: IdNodoProcedencia
    readonly signo: 1n | -1n
  }>,
  ix: Indices
): ReadonlyArray<Termino> => {
  const lineal = terminos.reduce(
    (suma, t) =>
      suma + t.signo * (ix.grafo.porId[t.nodo]?.cifra.centimos ?? 0n),
    0n
  )
  if (lineal === nodo.cifra.centimos) return []
  const extra = nodo.cifra.entradas.filter(
    (e) => e.origen === "hecho" && e.nodoOrigen === null && e.centimos !== null
  )
  const total = extra.reduce((suma, e) => suma + (e.centimos ?? 0n), lineal)
  if (total !== nodo.cifra.centimos) return []
  return extra
    .filter((e) => e.centimos !== 0n)
    .map((e) => {
      const fila = ix.entradas.get(`${nodo.id}|${e.clave}`)
      return {
        signo: 1,
        expresion:
          fila === undefined
            ? {
                _tag: "Dato",
                simbolo: simboloDeClave(e.clave),
                etiqueta: e.etiqueta,
                valor: e.valor,
                centimos: e.centimos,
                origen: "hecho",
              }
            : { _tag: "Fila", fila },
      }
    })
}

const sumaLineal = (
  terminos: ReadonlyArray<{
    readonly nodo: IdNodoProcedencia
    readonly signo: 1n | -1n
  }>,
  sueloCero: boolean,
  ix: Indices,
  acc: Acumulado,
  extra: ReadonlyArray<Termino> = []
): Expresion & { _tag: "Suma" } => {
  const escritos: Array<Termino> = []
  for (const termino of terminos) {
    const expresion = expandir(termino.nodo, ix, acc, null)
    if (expresion !== null)
      escritos.push({ signo: termino.signo === 1n ? 1 : -1, expresion })
  }
  escritos.push(...extra)
  const planos = aplanar(escritos)
  const suelo =
    sueloCero &&
    !planos.every((t) => t.signo === 1 && noNegativo(t.expresion, ix))
  return { _tag: "Suma", terminos: planos, sueloCero: suelo }
}

/** Un dato de la deducción leído de un nodo: su fila, o el nodo si no la tiene. */
const argumentoDeNodo = (
  id: IdNodoProcedencia,
  simbolo: string,
  ix: Indices
): ReadonlyArray<Expresion> => {
  const fila = filaPorIdentidad(id, ix)
  if (fila !== null) return [{ _tag: "Fila", fila }]
  const nodo = ix.grafo.porId[id]
  return nodo === undefined ? [] : [{ _tag: "Nodo", nodo, simbolo }]
}

/**
 * Los cinco datos de la DA 61.ª en el orden del motor. Cada nodo vale lo
 * mismo que el dato que recibió el motor, porque los dos salen de la misma
 * liquidación. Las rentas distintas del trabajo no tienen nodo: suman
 * componentes de varias bases.
 */
const formulaDeduccionTrabajo = (
  deduccion: DeduccionTrabajo,
  ix: Indices
): Formula => ({
  cuerpo: {
    _tag: "Funcion",
    nombre: "deducción",
    argumentos: [
      ...argumentoDeNodo("trabajo.rendimiento_integro", "SALARIO", ix),
      {
        _tag: "Dato",
        simbolo: "OTRAS_RENTAS",
        etiqueta: "Rentas distintas del trabajo, excluidas las exentas",
        valor: deduccion.entrada.rentasDistintasNoExentas.toFixed(2),
        centimos: centimosDeDecimal(deduccion.entrada.rentasDistintasNoExentas),
        origen: "hecho",
      },
      ...argumentoDeNodo(
        "trabajo.rendimiento_neto_reducido",
        "RENDIMIENTO_TRABAJO",
        ix
      ),
      ...argumentoDeNodo(
        "bases.base_liquidable_general",
        "BASE_LIQUIDABLE",
        ix
      ),
      ...argumentoDeNodo("cuota_general.estatal", "CUOTA_GENERAL", ix),
      ...argumentoDeNodo(
        "cuota_general.autonomica",
        "CUOTA_GENERAL_AUTONOMICA",
        ix
      ),
    ],
  },
  aCero: [],
})

/** La fórmula de la fila, o `Dato` si su importe es un hecho o un parámetro. */
export const formulaDeFila = (fila: Fila, ix: Indices): Formula => {
  const acc: Acumulado = { aCero: [] }
  if (fila.origen._tag !== "Nodo")
    return { cuerpo: { _tag: "Dato" }, aCero: [] }
  const nodo = ix.grafo.porId[fila.origen.nodo]
  if (nodo === undefined) return { cuerpo: { _tag: "Dato" }, aCero: [] }
  return formulaDeNodo(nodo, ix, acc)
}

export const formulaDeNodo = (
  nodo: NodoProcedencia,
  ix: Indices,
  acc: Acumulado = { aCero: [] }
): Formula => {
  const regla = nodo.propagacion
  const sumandos = ix.sumandos.get(nodo.id)
  if (sumandos !== undefined) {
    return {
      cuerpo: {
        _tag: "Suma",
        sueloCero: false,
        terminos: sumandos.map((f) => ({
          signo: 1,
          expresion: { _tag: "Fila", fila: f },
        })),
      },
      aCero: [],
    }
  }
  if (regla._tag === "Lineal" || regla._tag === "Identidad") {
    const terminos =
      regla._tag === "Lineal"
        ? regla.terminos
        : [{ nodo: regla.origen, signo: 1n as const }]
    const suma = sumaLineal(
      terminos,
      regla._tag === "Lineal" && regla.sueloCero,
      ix,
      acc,
      entradasHecho(nodo, terminos, ix)
    )
    return { cuerpo: suma, aCero: acc.aCero }
  }
  if (nodo.id === NODO_DEDUCCION_TRABAJO && ix.deduccionTrabajo !== null)
    return formulaDeduccionTrabajo(ix.deduccionTrabajo, ix)
  if (regla._tag === "Hoja") return { cuerpo: { _tag: "Dato" }, aCero: [] }
  const argumentos = nodo.cifra.entradas.flatMap(
    (entrada): ReadonlyArray<Expresion> => {
      if (entrada.origen === "nodo" && entrada.nodoOrigen !== null) {
        const fila = filaPorIdentidad(entrada.nodoOrigen, ix)
        if (fila !== null) return [{ _tag: "Fila", fila }]
        const origen = ix.grafo.porId[entrada.nodoOrigen]
        return origen === undefined
          ? []
          : [
              {
                _tag: "Nodo",
                nodo: origen,
                simbolo: simboloDeClave(entrada.clave),
              },
            ]
      }
      return [
        {
          _tag: "Dato",
          simbolo:
            entrada.origen === "catalogo"
              ? simboloCatalogo(entrada.clave)
              : simboloDeClave(entrada.clave),
          etiqueta: entrada.etiqueta,
          valor: entrada.valor,
          centimos: entrada.centimos,
          origen: entrada.origen === "catalogo" ? "catalogo" : "hecho",
        },
      ]
    }
  )
  return { cuerpo: { _tag: "Funcion", argumentos }, aCero: [] }
}

/** Filas que la fórmula escribe, en orden de aparición: cada una lleva un color y un carril. */
export const filasDeFormula = (formula: Formula): ReadonlyArray<Fila> => {
  const vistas: Array<Fila> = []
  const recorrer = (e: Expresion) => {
    if (e._tag === "Fila" && !vistas.includes(e.fila)) vistas.push(e.fila)
    if (e._tag === "Suma") e.terminos.forEach((t) => recorrer(t.expresion))
  }
  const { cuerpo } = formula
  if (cuerpo._tag === "Suma")
    cuerpo.terminos.forEach((t) => recorrer(t.expresion))
  if (cuerpo._tag === "Funcion") cuerpo.argumentos.forEach(recorrer)
  return vistas
}
