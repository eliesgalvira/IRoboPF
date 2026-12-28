import { Result, Schema } from "effect"

// Lectura de JSON en el perfil I-JSON (RFC 7493): además de la gramática de
// RFC 8259, rechaza nombres repetidos en un objeto, sustitutos UTF-16 sueltos y
// números que no caben en un doble. `JSON.parse` se queda en silencio con el
// último de dos «sha256» repetidos; un manifiesto de procedencia no puede
// permitirse esa ambigüedad.

export class JsonNoValido extends Schema.TaggedErrorClass<JsonNoValido>()(
  "JsonNoValido",
  { posicion: Schema.Int, motivo: Schema.String }
) {}

export class ClaveDuplicada extends Schema.TaggedErrorClass<ClaveDuplicada>()(
  "ClaveDuplicada",
  {
    // Puntero JSON (RFC 6901) del objeto que repite el nombre.
    puntero: Schema.String,
    clave: Schema.String,
    posicion: Schema.Int,
  }
) {}

export type ErrorJsonEstricto = JsonNoValido | ClaveDuplicada

const NUMERO = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y
const ESCAPES: Readonly<Record<string, string>> = {
  '"': '"',
  "\\": "\\",
  "/": "/",
  b: "\b",
  f: "\f",
  n: "\n",
  r: "\r",
  t: "\t",
}

const segmentoDePuntero = (clave: string) =>
  clave.replaceAll("~", "~0").replaceAll("/", "~1")

class Lector {
  posicion = 0
  constructor(private readonly texto: string) {}

  fallo(motivo: string): never {
    throw new JsonNoValido({ posicion: this.posicion, motivo })
  }

  blancos() {
    while (/[ \t\n\r]/.test(this.texto.charAt(this.posicion))) {
      this.posicion++
    }
  }

  esperar(literal: string) {
    if (!this.texto.startsWith(literal, this.posicion)) {
      this.fallo(`se esperaba «${literal}»`)
    }
    this.posicion += literal.length
  }

  valor(puntero: string): unknown {
    this.blancos()
    const caracter = this.texto.charAt(this.posicion)
    switch (caracter) {
      case "{":
        return this.objeto(puntero)
      case "[":
        return this.lista(puntero)
      case '"':
        return this.cadena()
      case "t":
        this.esperar("true")
        return true
      case "f":
        this.esperar("false")
        return false
      case "n":
        this.esperar("null")
        return null
      default:
        return this.numero()
    }
  }

  objeto(puntero: string): Record<string, unknown> {
    const inicio = this.posicion
    this.esperar("{")
    // Las propiedades se definen una a una: una clave «__proto__» queda como
    // propiedad propia y no cambia el prototipo del objeto.
    const resultado: Record<string, unknown> = {}
    const vistas = new Set<string>()
    this.blancos()
    if (this.texto.charAt(this.posicion) === "}") {
      this.posicion++
      return resultado
    }
    for (;;) {
      this.blancos()
      const posicionClave = this.posicion
      if (this.texto.charAt(this.posicion) !== '"') {
        this.fallo("se esperaba el nombre de una propiedad")
      }
      const clave = this.cadena()
      if (vistas.has(clave)) {
        throw new ClaveDuplicada({
          puntero,
          clave,
          posicion: posicionClave,
        })
      }
      vistas.add(clave)
      this.blancos()
      this.esperar(":")
      Object.defineProperty(resultado, clave, {
        value: this.valor(`${puntero}/${segmentoDePuntero(clave)}`),
        enumerable: true,
        writable: true,
        configurable: true,
      })
      this.blancos()
      const separador = this.texto.charAt(this.posicion)
      this.posicion++
      if (separador === "}") {
        return resultado
      }
      if (separador !== ",") {
        this.posicion = inicio
        this.fallo("objeto sin cerrar")
      }
    }
  }

  lista(puntero: string): ReadonlyArray<unknown> {
    this.esperar("[")
    const resultado: Array<unknown> = []
    this.blancos()
    if (this.texto.charAt(this.posicion) === "]") {
      this.posicion++
      return resultado
    }
    for (;;) {
      resultado.push(this.valor(`${puntero}/${resultado.length}`))
      this.blancos()
      const separador = this.texto.charAt(this.posicion)
      this.posicion++
      if (separador === "]") {
        return resultado
      }
      if (separador !== ",") {
        this.fallo("lista sin cerrar")
      }
    }
  }

  cadena(): string {
    this.esperar('"')
    let resultado = ""
    for (;;) {
      const caracter = this.texto.charAt(this.posicion)
      if (caracter === "") {
        this.fallo("cadena sin cerrar")
      }
      this.posicion++
      if (caracter === '"') {
        break
      }
      if (caracter < " ") {
        this.fallo("carácter de control sin escapar en una cadena")
      }
      if (caracter !== "\\") {
        resultado += caracter
        continue
      }
      const escape = this.texto.charAt(this.posicion)
      this.posicion++
      const simple = ESCAPES[escape]
      if (simple !== undefined) {
        resultado += simple
        continue
      }
      if (escape !== "u") {
        this.fallo(`escape no admitido «\\${escape}»`)
      }
      const hex = this.texto.slice(this.posicion, this.posicion + 4)
      if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
        this.fallo("escape \\u incompleto")
      }
      this.posicion += 4
      resultado += String.fromCharCode(Number.parseInt(hex, 16))
    }
    if (!resultado.isWellFormed()) {
      this.fallo("sustituto UTF-16 suelto (I-JSON lo prohíbe)")
    }
    return resultado
  }

  numero(): number {
    NUMERO.lastIndex = this.posicion
    const encontrado = NUMERO.exec(this.texto)
    if (encontrado === null) {
      this.fallo("valor JSON no válido")
    }
    this.posicion += encontrado[0].length
    const numero = Number(encontrado[0])
    if (!Number.isFinite(numero)) {
      this.fallo("número fuera del intervalo de un doble IEEE 754")
    }
    return numero
  }
}

export const leerJsonEstricto = (
  texto: string
): Result.Result<unknown, ErrorJsonEstricto> => {
  const lector = new Lector(texto)
  try {
    const valor = lector.valor("")
    lector.blancos()
    if (lector.posicion !== texto.length) {
      lector.fallo("contenido tras el valor JSON")
    }
    return Result.succeed(valor)
  } catch (error) {
    if (Schema.is(JsonNoValido)(error) || Schema.is(ClaveDuplicada)(error)) {
      return Result.fail(error)
    }
    throw error
  }
}
