// Semántica de una escala del catálogo (contrato v2, §3): segmentos con
// extremos abiertos o cerrados, referencia del exceso y anclaje con origen.
// Cuota del segmento = anclaje + (base − referencia) × tipo / 100.
//
// La aritmética es exacta para operandos decimales finitos: solo hay sumas,
// restas, productos y la división entre 100. No cuantiza: la frontera de
// cada casilla la decide la liquidación.
import Decimal from "decimal.js"

import type { EvidenciaId, Extremo, ReglaEscala, Segmento } from "./esquema"

const DecimalExacto = Decimal.clone({ precision: 1000 })

export const exacto = (valor: Decimal.Value): Decimal =>
  new DecimalExacto(valor)

const CIEN = exacto(100)
const CENTIMO = exacto("0.01")

export type CuotaEscala =
  | {
      readonly _tag: "Exacta"
      readonly valor: Decimal
      readonly segmento: number
    }
  | {
      // La base cae en un segmento cuyo anclaje la fuente no permite fijar
      // (Canarias 2019). La cuota queda pendiente, localizada.
      readonly _tag: "AnclajeIndeterminado"
      readonly segmento: number
      readonly literal: string
      readonly motivo: string
      readonly evidencia: EvidenciaId
    }
  | {
      // Ningún segmento contiene la base: base negativa o hueco entre una
      // fila «hasta 12.450,00» y otra «desde 12.450,01». El hueco no se
      // rellena extendiendo un extremo.
      readonly _tag: "BaseSinSegmento"
      readonly base: Decimal
    }

const cumpleDesde = (extremo: Extremo, base: Decimal): boolean => {
  const comparacion = base.cmp(exacto(extremo.valor))
  return extremo.incluido ? comparacion >= 0 : comparacion > 0
}

const cumpleHasta = (extremo: Extremo | null, base: Decimal): boolean => {
  if (extremo === null) {
    return true
  }
  const comparacion = base.cmp(exacto(extremo.valor))
  return extremo.incluido ? comparacion <= 0 : comparacion < 0
}

export const contiene = (segmento: Segmento, base: Decimal.Value): boolean => {
  const valor = exacto(base)
  return (
    cumpleDesde(segmento.desde, valor) && cumpleHasta(segmento.hasta, valor)
  )
}

export const cuotaEscala = (
  escala: ReglaEscala,
  base: Decimal.Value
): CuotaEscala => {
  const valor = exacto(base)
  const indice = escala.segmentos.findIndex((segmento) =>
    contiene(segmento, valor)
  )
  const segmento = escala.segmentos[indice]

  if (segmento === undefined) {
    return { _tag: "BaseSinSegmento", base: valor }
  }

  const anclaje = segmento.anclaje
  if (anclaje._tag === "Indeterminado") {
    return {
      _tag: "AnclajeIndeterminado",
      segmento: indice,
      literal: anclaje.literal,
      motivo: anclaje.motivo,
      evidencia: segmento.evidencia,
    }
  }

  return {
    _tag: "Exacta",
    segmento: indice,
    valor: exacto(anclaje.valor).plus(
      valor.minus(segmento.referencia).times(segmento.tipo).div(CIEN)
    ),
  }
}

const esCentimoEntero = (valor: Decimal): boolean =>
  valor.times(CIEN).isInteger()

// Dos segmentos consecutivos son contiguos sobre los racionales si comparten
// extremo y exactamente uno lo incluye. Son contiguos solo en céntimos si
// ambos extremos están incluidos, son céntimos enteros y distan 0,01.
const problemaDeUnion = (
  anterior: Segmento,
  siguiente: Segmento
): string | undefined => {
  const hasta = anterior.hasta
  if (hasta === null) {
    return "un segmento intermedio no puede ser abierto por arriba"
  }
  const desde = siguiente.desde
  const fin = exacto(hasta.valor)
  const inicio = exacto(desde.valor)

  if (fin.eq(inicio)) {
    return hasta.incluido !== desde.incluido
      ? undefined
      : hasta.incluido
        ? `solape en ${hasta.valor}`
        : `hueco en ${hasta.valor}`
  }

  const contiguoEnCentimos =
    hasta.incluido &&
    desde.incluido &&
    inicio.minus(fin).eq(CENTIMO) &&
    esCentimoEntero(fin)

  return contiguoEnCentimos
    ? undefined
    : `hueco o solape entre ${hasta.valor} y ${desde.valor}`
}

// Un anclaje derivado afirma una operación: integrar los marginales desde el
// origen. Se comprueba la afirmación, no se acepta por declarada.
const problemaDeAnclajeDerivado = (
  segmentos: ReadonlyArray<Segmento>,
  indice: number
): string | undefined => {
  const segmento = segmentos[indice]
  if (segmento === undefined || segmento.anclaje._tag !== "Derivado") {
    return undefined
  }
  const anterior = segmentos[indice - 1]
  if (anterior === undefined) {
    return exacto(segmento.anclaje.valor).isZero()
      ? undefined
      : "el anclaje derivado del primer segmento debe ser 0"
  }
  if (anterior.anclaje._tag === "Indeterminado") {
    return `el anclaje derivado del segmento ${indice + 1} depende de un anclaje indeterminado`
  }
  const integrado = exacto(anterior.anclaje.valor).plus(
    exacto(segmento.referencia)
      .minus(anterior.referencia)
      .times(anterior.tipo)
      .div(CIEN)
  )
  return integrado.eq(segmento.anclaje.valor)
    ? undefined
    : `anclaje derivado del segmento ${indice + 1}: declara ${segmento.anclaje.valor}, la integración da ${integrado.toFixed()}`
}

export const problemasDeEscala = (
  escala: ReglaEscala
): ReadonlyArray<string> => {
  const segmentos = escala.segmentos
  const primero = segmentos[0]
  const ultimo = segmentos[segmentos.length - 1]
  const problemas: Array<string> = []

  if (!exacto(primero.desde.valor).isZero() || !primero.desde.incluido) {
    problemas.push("la escala debe empezar en 0 incluido")
  }
  if (ultimo !== undefined && ultimo.hasta !== null) {
    problemas.push("el último segmento debe ser abierto por arriba")
  }

  segmentos.forEach((segmento, indice) => {
    if (exacto(segmento.referencia).gt(segmento.desde.valor)) {
      problemas.push(
        `segmento ${indice + 1}: la referencia del exceso supera su extremo inferior`
      )
    }
    const siguiente = segmentos[indice + 1]
    const union =
      siguiente === undefined ? undefined : problemaDeUnion(segmento, siguiente)
    if (union !== undefined) {
      problemas.push(`segmentos ${indice + 1}–${indice + 2}: ${union}`)
    }
    const derivado = problemaDeAnclajeDerivado(segmentos, indice)
    if (derivado !== undefined) {
      problemas.push(derivado)
    }
  })

  return problemas
}
