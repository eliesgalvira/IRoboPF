import { Result } from "effect"

// Aritmética racional exacta con BigInt para cotejar las operaciones de una
// ficha: ningún resultado se compara después de pasar por coma flotante.
export interface Racional {
  readonly numerador: bigint
  readonly denominador: bigint
}

const absoluto = (n: bigint) => (n < 0n ? -n : n)
const mcd = (a: bigint, b: bigint): bigint => {
  let [x, y] = [absoluto(a), absoluto(b)]
  while (y !== 0n) {
    ;[x, y] = [y, x % y]
  }
  return x
}

const racional = (numerador: bigint, denominador: bigint): Racional => {
  if (denominador === 0n) {
    throw new RangeError("división por cero")
  }
  const signo = denominador < 0n ? -1n : 1n
  const divisor = mcd(numerador, denominador)
  return {
    numerador: (signo * numerador) / divisor,
    denominador: absoluto(denominador) / divisor,
  }
}

export const sumar = (a: Racional, b: Racional) =>
  racional(
    a.numerador * b.denominador + b.numerador * a.denominador,
    a.denominador * b.denominador
  )
export const restar = (a: Racional, b: Racional) =>
  sumar(a, { numerador: -b.numerador, denominador: b.denominador })
export const multiplicar = (a: Racional, b: Racional) =>
  racional(a.numerador * b.numerador, a.denominador * b.denominador)
export const dividir = (a: Racional, b: Racional) =>
  racional(a.numerador * b.denominador, a.denominador * b.numerador)
export const iguales = (a: Racional, b: Racional) =>
  a.numerador === b.numerador && a.denominador === b.denominador

// Decimal con punto, tal como lo escribe el manifiesto: «17301», «10.50».
export const DECIMAL = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/

export const desdeDecimal = (texto: string): Racional => {
  if (!DECIMAL.test(texto)) {
    throw new RangeError(`decimal no válido: «${texto}»`)
  }
  const [entera, fraccion = ""] = texto.split(".")
  return racional(
    BigInt(`${entera}${fraccion}`),
    10n ** BigInt(fraccion.length)
  )
}

// Representación decimal finita, sin ceros sobrantes. Un racional cuyo
// denominador tenga factores distintos de 2 y 5 no la tiene.
export const aDecimal = (valor: Racional): Result.Result<string, string> => {
  let resto = valor.denominador
  let cifras = 0
  for (const factor of [2n, 5n]) {
    let veces = 0
    while (resto % factor === 0n) {
      resto /= factor
      veces++
    }
    cifras = Math.max(cifras, veces)
  }
  if (resto !== 1n) {
    return Result.fail(
      `${valor.numerador}/${valor.denominador} no tiene expresión decimal finita`
    )
  }
  const escalado = (valor.numerador * 10n ** BigInt(cifras)) / valor.denominador
  const signo = escalado < 0n ? "-" : ""
  const digitos = absoluto(escalado)
    .toString()
    .padStart(cifras + 1, "0")
  const entera = digitos.slice(0, digitos.length - cifras)
  const fraccion = digitos.slice(digitos.length - cifras).replace(/0+$/, "")
  return Result.succeed(
    `${signo}${entera}${fraccion === "" ? "" : `.${fraccion}`}`
  )
}

// Cuantización a céntimos. Ninguna regla se elige por defecto: el llamador
// nombra la regla y la ficha declara si hay fundamento oficial para ella.
export type ReglaRedondeo = "mitad-alejandose-de-cero" | "mitad-al-par"

export const enCentimos = (valor: Racional) =>
  multiplicar(valor, { numerador: 100n, denominador: 1n })

// El valor exacto cae justo en medio de dos céntimos.
export const esEmpateDeMedioCentimo = (valor: Racional) =>
  enCentimos(valor).denominador === 2n

export const redondearACentimos = (
  valor: Racional,
  regla: ReglaRedondeo
): Racional => {
  const centimos = enCentimos(valor)
  const { numerador: n, denominador: d } = centimos
  const truncado = n / d // BigInt trunca hacia cero
  const resto = absoluto(n % d) * 2n
  const signo = n < 0n ? -1n : 1n
  let entero = truncado
  if (resto > d) {
    entero = truncado + signo
  } else if (resto === d) {
    entero =
      regla === "mitad-alejandose-de-cero" || absoluto(truncado) % 2n === 1n
        ? truncado + signo
        : truncado
  }
  return racional(entero, 100n)
}

// Literal numérico tal como lo imprime una norma española: «6.000», «9,5»,
// «6.000,01», «10,50». Devuelve el decimal con punto o nada si no lo es.
export const decimalDesdeLiteralEspanol = (literal: string): string | null => {
  if (!/^(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?$/.test(literal)) {
    return null
  }
  return literal.replaceAll(".", "").replace(",", ".")
}

// Apariciones del literal como número entero en el texto: ni precedido de
// cifra o separador, ni seguido de cifra o de un separador con más cifras.
// Devuelve la posición de cada una.
export const aparicionesLiteralNumerico = (
  texto: string,
  literal: string
): ReadonlyArray<number> => {
  const posiciones: Array<number> = []
  let desde = 0
  for (;;) {
    const indice = texto.indexOf(literal, desde)
    if (indice === -1) {
      return posiciones
    }
    const antes = texto.charAt(indice - 1)
    const despues = texto.slice(
      indice + literal.length,
      indice + literal.length + 2
    )
    if (!/[\d.,]/.test(antes) && !/^(?:\d|[.,]\d)/.test(despues)) {
      posiciones.push(indice)
    }
    desde = indice + 1
  }
}

export const contieneLiteralNumerico = (texto: string, literal: string) =>
  aparicionesLiteralNumerico(texto, literal).length > 0

// Expresiones de una línea de operación: decimales, porcentajes («9.5%» vale
// 9,5/100), referencias a entradas o a líneas anteriores, + - * / y paréntesis.
export type Termino =
  | {
      readonly _tag: "Numero"
      readonly texto: string
      readonly valor: Racional
    }
  | { readonly _tag: "Referencia"; readonly nombre: string }
  | {
      readonly _tag: "Operacion"
      readonly operador: "+" | "-" | "*" | "/"
      readonly izquierda: Termino
      readonly derecha: Termino
    }

const FICHA = /\s*(?:(\d+(?:\.\d+)?%?)|([a-z][a-z0-9]*)|([-+*/()]))/y

const fichas = (expresion: string): ReadonlyArray<string> => {
  const resultado: Array<string> = []
  FICHA.lastIndex = 0
  while (FICHA.lastIndex < expresion.length) {
    if (/^\s*$/.test(expresion.slice(FICHA.lastIndex))) {
      break
    }
    const encontrada = FICHA.exec(expresion)
    if (encontrada === null) {
      throw new SyntaxError(
        `expresión no válida en la posición ${FICHA.lastIndex}: «${expresion}»`
      )
    }
    resultado.push(encontrada[1] ?? encontrada[2] ?? encontrada[3] ?? "")
  }
  return resultado
}

export const analizarExpresion = (
  expresion: string
): Result.Result<Termino, string> => {
  try {
    const lista = fichas(expresion)
    let posicion = 0
    const siguiente = () => lista[posicion]
    const primario = (): Termino => {
      const ficha = lista[posicion++]
      if (ficha === undefined) {
        throw new SyntaxError("expresión incompleta")
      }
      if (ficha === "(") {
        const interior = suma()
        if (lista[posicion++] !== ")") {
          throw new SyntaxError("falta «)»")
        }
        return interior
      }
      if (/^\d/.test(ficha)) {
        const porcentaje = ficha.endsWith("%")
        const decimal = desdeDecimal(porcentaje ? ficha.slice(0, -1) : ficha)
        return {
          _tag: "Numero",
          texto: ficha,
          valor: porcentaje
            ? dividir(decimal, { numerador: 100n, denominador: 1n })
            : decimal,
        }
      }
      if (/^[a-z]/.test(ficha)) {
        return { _tag: "Referencia", nombre: ficha }
      }
      throw new SyntaxError(`ficha inesperada «${ficha}»`)
    }
    const producto = (): Termino => {
      let izquierda = primario()
      for (let op = siguiente(); op === "*" || op === "/"; op = siguiente()) {
        posicion++
        izquierda = {
          _tag: "Operacion",
          operador: op,
          izquierda,
          derecha: primario(),
        }
      }
      return izquierda
    }
    const suma = (): Termino => {
      let izquierda = producto()
      for (let op = siguiente(); op === "+" || op === "-"; op = siguiente()) {
        posicion++
        izquierda = {
          _tag: "Operacion",
          operador: op,
          izquierda,
          derecha: producto(),
        }
      }
      return izquierda
    }
    const termino = suma()
    if (posicion !== lista.length) {
      throw new SyntaxError(`sobra «${lista.slice(posicion).join(" ")}»`)
    }
    return Result.succeed(termino)
  } catch (error) {
    return Result.fail(error instanceof Error ? error.message : String(error))
  }
}

export const numerosDe = (termino: Termino): ReadonlyArray<string> =>
  termino._tag === "Numero"
    ? [termino.texto]
    : termino._tag === "Referencia"
      ? []
      : [...numerosDe(termino.izquierda), ...numerosDe(termino.derecha)]

export const referenciasDe = (termino: Termino): ReadonlyArray<string> =>
  termino._tag === "Referencia"
    ? [termino.nombre]
    : termino._tag === "Numero"
      ? []
      : [...referenciasDe(termino.izquierda), ...referenciasDe(termino.derecha)]

export const evaluar = (
  termino: Termino,
  valores: ReadonlyMap<string, Racional>
): Result.Result<Racional, string> => {
  switch (termino._tag) {
    case "Numero":
      return Result.succeed(termino.valor)
    case "Referencia": {
      const valor = valores.get(termino.nombre)
      return valor === undefined
        ? Result.fail(`referencia sin valor: «${termino.nombre}»`)
        : Result.succeed(valor)
    }
    case "Operacion": {
      const izquierda = evaluar(termino.izquierda, valores)
      const derecha = evaluar(termino.derecha, valores)
      if (Result.isFailure(izquierda)) return izquierda
      if (Result.isFailure(derecha)) return derecha
      const [a, b] = [izquierda.success, derecha.success]
      if (termino.operador === "/" && b.numerador === 0n) {
        return Result.fail("división por cero")
      }
      const operar = { "+": sumar, "-": restar, "*": multiplicar, "/": dividir }
      return Result.succeed(operar[termino.operador](a, b))
    }
  }
}
