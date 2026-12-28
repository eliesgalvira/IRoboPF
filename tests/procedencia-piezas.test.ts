import { describe, expect, it } from "@effect/vitest"
import { Effect, Result } from "effect"

import {
  aDecimal,
  analizarExpresion,
  contieneLiteralNumerico,
  decimalDesdeLiteralEspanol,
  desdeDecimal,
  esEmpateDeMedioCentimo,
  evaluar,
  redondearACentimos,
} from "../lib/procedencia/aritmetica"
import { canonico, huellaCanonica } from "../lib/procedencia/canonico"
import { leerJsonEstricto } from "../lib/procedencia/json-estricto"
import { fijaLaRegla } from "../lib/procedencia/manifiesto"
import {
  leerFragmentoXml,
  versionesDelBloque,
  versionVigenteEn,
} from "../lib/procedencia/lectura-xml"

const decimal = (valor: ReturnType<typeof desdeDecimal>) =>
  Result.getOrThrow(aDecimal(valor))

describe("fundamento léxico de la regla de redondeo", () => {
  const AL_PAR =
    "se redondeará al céntimo más próximo y, en caso de empate, al número par"
  const AL_ALZA =
    "se redondeará al céntimo más próximo; si equidista, por exceso"

  it("«céntimo» a secas no fundamenta ninguna de las dos reglas", () => {
    for (const regla of ["mitad-alejandose-de-cero", "mitad-al-par"] as const) {
      expect(fijaLaRegla(regla, "importes en céntimo"), regla).toBe(false)
      expect(fijaLaRegla(regla, "redondeo al céntimo"), regla).toBe(false)
    }
  })

  it("cada regla exige su desempate y rechaza el texto que prescribe la otra", () => {
    expect(fijaLaRegla("mitad-al-par", AL_PAR)).toBe(true)
    expect(fijaLaRegla("mitad-alejandose-de-cero", AL_ALZA)).toBe(true)
    expect(fijaLaRegla("mitad-alejandose-de-cero", AL_PAR)).toBe(false)
    expect(fijaLaRegla("mitad-al-par", AL_ALZA)).toBe(false)
    expect(
      fijaLaRegla(
        "mitad-alejandose-de-cero",
        "las fracciones iguales o superiores a medio céntimo se redondean al alza, salvo redondeo bancario"
      )
    ).toBe(false)
  })

  it("«equidista» sin dirección al alza no fundamenta ninguna regla, y hacia cero las contradice", () => {
    const HACIA_CERO =
      "Redondear al céntimo más próximo y, si equidista, hacia cero"
    for (const regla of ["mitad-alejandose-de-cero", "mitad-al-par"] as const) {
      expect(fijaLaRegla(regla, HACIA_CERO), regla).toBe(false)
    }
  })
})

describe("JSON estricto (I-JSON)", () => {
  it("rechaza un nombre repetido y dice dónde", () => {
    const leido = leerJsonEstricto(
      '{"a": {"sha256": "x", "b": [1, {"c": 1, "c": 2}]}}'
    )
    expect(Result.isFailure(leido) && leido.failure).toMatchObject({
      _tag: "ClaveDuplicada",
      puntero: "/a/b/1",
      clave: "c",
    })
  })

  it("rechaza sustitutos sueltos y contenido sobrante; «__proto__» es una propiedad más", () => {
    expect(Result.isFailure(leerJsonEstricto('"\\ud800"'))).toBe(true)
    expect(Result.isFailure(leerJsonEstricto("{} {}"))).toBe(true)
    const objeto = Result.getOrThrow(
      leerJsonEstricto('{"__proto__": {"x": 1}}')
    ) as object
    expect(Object.getPrototypeOf(objeto)).toBe(Object.prototype)
    expect(Object.keys(objeto)).toEqual(["__proto__"])
  })
})

describe("JSON canónico (RFC 8785)", () => {
  it.effect(
    "el orden de las propiedades no cambia la huella; un valor sí",
    () =>
      Effect.gen(function* () {
        expect(canonico({ b: [1, "ñ"], a: { d: null, c: true } })).toBe(
          '{"a":{"c":true,"d":null},"b":[1,"ñ"]}'
        )
        const a = yield* huellaCanonica({ x: 1, y: "z" })
        expect(yield* huellaCanonica({ y: "z", x: 1 })).toBe(a)
        expect(yield* huellaCanonica({ y: "z", x: 2 })).not.toBe(a)
      })
  )
})

describe("aritmética exacta y cuantización", () => {
  it("casilla 460 de AH-03: 570 + 11.301 × 10,50 % = 1.756,605, empate de medio céntimo", () => {
    const termino = Result.getOrThrow(
      analizarExpresion("6000 * 9.5% + (c458 - 6000) * 10.50%")
    )
    const exacto = Result.getOrThrow(
      evaluar(termino, new Map([["c458", desdeDecimal("17301")]]))
    )
    expect(decimal(exacto)).toBe("1756.605")
    expect(esEmpateDeMedioCentimo(exacto)).toBe(true)
    expect(
      decimal(redondearACentimos(exacto, "mitad-alejandose-de-cero"))
    ).toBe("1756.61")
    expect(decimal(redondearACentimos(exacto, "mitad-al-par"))).toBe("1756.6")
    // Redondear la suma de casillas en lugar de cada casilla pierde el céntimo.
    const suma = Result.getOrThrow(
      evaluar(
        Result.getOrThrow(analizarExpresion("1756.605 + 572.04 + 1718.049")),
        new Map()
      )
    )
    expect(decimal(redondearACentimos(suma, "mitad-alejandose-de-cero"))).toBe(
      "4046.69"
    )
  })

  it("los empates negativos se alejan de cero o van al par según la regla", () => {
    expect(
      decimal(
        redondearACentimos(desdeDecimal("-0.125"), "mitad-alejandose-de-cero")
      )
    ).toBe("-0.13")
    expect(
      decimal(redondearACentimos(desdeDecimal("-0.125"), "mitad-al-par"))
    ).toBe("-0.12")
    expect(
      decimal(redondearACentimos(desdeDecimal("2.344999"), "mitad-al-par"))
    ).toBe("2.34")
  })

  it("una división sin decimal finito no se presenta como decimal", () => {
    const tercio = Result.getOrThrow(
      evaluar(Result.getOrThrow(analizarExpresion("1 / 3")), new Map())
    )
    expect(Result.isFailure(aDecimal(tercio))).toBe(true)
    expect(Result.isFailure(analizarExpresion("6000 *"))).toBe(true)
    expect(
      Result.isFailure(
        evaluar(Result.getOrThrow(analizarExpresion("x + 1")), new Map())
      )
    ).toBe(true)
  })

  it("los literales españoles se leen como número entero dentro del texto", () => {
    expect(decimalDesdeLiteralEspanol("6.000,01")).toBe("6000.01")
    expect(decimalDesdeLiteralEspanol("10,50")).toBe("10.50")
    expect(decimalDesdeLiteralEspanol("6.00")).toBeNull()
    expect(contieneLiteralNumerico("Hasta 6.000 euros", "6.000")).toBe(true)
    expect(contieneLiteralNumerico("Hasta 16.000 euros", "6.000")).toBe(false)
    expect(contieneLiteralNumerico("Desde 6.000,01 euros", "6.000")).toBe(false)
    expect(contieneLiteralNumerico("9,5 10,50", "10,5")).toBe(false)
  })
})

describe("lectura de un bloque consolidado del BOE", () => {
  const bloque = new TextEncoder().encode(
    [
      "<bloque>",
      '<version id_norma="BOE-A-2010-19703" fecha_publicacion="20101223" fecha_vigencia="20110112">',
      '<p class="parrafo">Tipo: <b>9,5</b></p><table><tr><td><p>Hasta 6.000 euros</p></td></tr></table>',
      '<p class="nota_pie">Ref. <a class="refPost">BOE-A-2010-19703</a>.</p>',
      "</version>",
      '<version id_norma="BOE-A-2014-12327" fecha_publicacion="20141128" fecha_vigencia="20150101"><p>Otra</p></version>',
      "</bloque>",
    ].join("\n")
  )
  const texto = new TextDecoder().decode(bloque)
  const desde = (fragmento: string) => texto.indexOf(fragmento)

  it("cada intervalo cita la redacción vigente en su fecha", () => {
    const versiones = Result.getOrThrow(versionesDelBloque(bloque))
    expect(versiones.map((v) => [v.idNorma, v.fechaVigencia])).toEqual([
      ["BOE-A-2010-19703", "2011-01-12"],
      ["BOE-A-2014-12327", "2015-01-01"],
    ])
    expect(
      Result.getOrThrow(versionVigenteEn(versiones, "2013-12-31")).idNorma
    ).toBe("BOE-A-2010-19703")
    expect(
      Result.getOrThrow(versionVigenteEn(versiones, "2015-01-01")).idNorma
    ).toBe("BOE-A-2014-12327")
    expect(Result.isFailure(versionVigenteEn(versiones, "2010-12-31"))).toBe(
      true
    )
  })

  it("el literal sale de elementos completos; un corte a medias se rechaza", () => {
    const inicio = desde('<p class="parrafo">')
    const fin = desde("</table>") + "</table>".length
    expect(Result.getOrThrow(leerFragmentoXml(bloque, inicio, fin))).toBe(
      "Tipo: 9,5 Hasta 6.000 euros"
    )
    const nota = desde('<p class="nota_pie">')
    expect(
      Result.getOrThrow(
        leerFragmentoXml(bloque, nota, desde("</p>\n</version>") + 4)
      )
    ).toBe("Ref. BOE-A-2010-19703.")
    expect(Result.isFailure(leerFragmentoXml(bloque, inicio, fin - 3))).toBe(
      true
    )
    expect(Result.isFailure(leerFragmentoXml(bloque, inicio + 1, fin))).toBe(
      true
    )
  })
})
