// Coherencia entre cada cifra del módulo y el literal BOE que la respalda.
// Si alguien cambia un importe sin cambiar el literal (o al revés), falla.
import Decimal from "decimal.js"
import { Option, Schema } from "effect"
import { describe, expect, it } from "vitest"

import { COTIZACION_INGRESOS_REALES } from "../../lib/dominio/irpf/autonomos/datos-reta"
import { EDICIONES } from "../../lib/dominio/irpf/autonomos/ediciones"
import {
  EvidenciaBoe,
  FundamentoPendiente,
  SEPARADOR_CELDAS,
  type EvidenciaId,
} from "../../lib/dominio/irpf/autonomos/evidencia"
import {
  contieneCifra,
  leerCifraEspanola,
  leerExtremosTramo,
} from "../../lib/dominio/irpf/autonomos/lectura-cifras"
import {
  buscarFundamento,
  EVIDENCIAS,
  FUNDAMENTOS_PENDIENTES,
  PARAMETROS,
} from "../../lib/dominio/irpf/autonomos/registro"
import { REDUCCION_IRREGULARES } from "../../lib/dominio/irpf/autonomos/datos-reducciones"
import { SERIES_RENDIMIENTO } from "../../lib/dominio/irpf/autonomos/datos-rendimiento"
import type { SerieParametro } from "../../lib/dominio/irpf/autonomos/parametro"
import { PERFILES_ACTIVIDAD } from "../../lib/dominio/irpf/autonomos/perfiles-actividad"

const evidencia = (id: EvidenciaId) => {
  const fundamento = buscarFundamento(id)
  if (fundamento === undefined || fundamento.estado !== "verificado_boe") {
    throw new Error(`Lectura sin evidencia verificada: ${id}`)
  }
  return fundamento
}

const leer = (cifra: string): Decimal =>
  Option.getOrThrowWith(
    leerCifraEspanola(cifra),
    () => new Error(`Cifra ilegible: ${cifra}`)
  )

describe("registro de evidencias", () => {
  it("todas las evidencias y fundamentos pendientes cumplen su esquema", () => {
    for (const item of EVIDENCIAS) Schema.decodeUnknownSync(EvidenciaBoe)(item)
    for (const item of FUNDAMENTOS_PENDIENTES)
      Schema.decodeUnknownSync(FundamentoPendiente)(item)
  })

  it("los identificadores no se repiten", () => {
    const ids = [...EVIDENCIAS, ...FUNDAMENTOS_PENDIENTES].map(
      (item) => item.id
    )
    expect(new Set(ids).size).toBe(ids.length)
    const parametros = PARAMETROS.map((parametro) => parametro.id)
    expect(new Set(parametros).size).toBe(parametros.length)
  })

  it("cada evidencia apunta a una edición registrada", () => {
    const huellas = new Set(EDICIONES.map((edicion) => edicion.documentoSha256))
    for (const item of EVIDENCIAS)
      expect(huellas.has(item.documentoSha256), item.id).toBe(true)
  })

  it("una evidencia de fila de tabla tiene tantas celdas como su literal", () => {
    for (const item of EVIDENCIAS) {
      if (item.localizador.fila === null) continue
      expect(item.localizador.tabla, item.id).not.toBeNull()
      expect(
        item.literal.split(SEPARADOR_CELDAS).length,
        item.id
      ).toBeGreaterThan(1)
    }
  })
})

describe("parámetros frente a sus literales", () => {
  it("cada lectura sale de una evidencia verificada y su cifra está en el literal", () => {
    for (const parametro of PARAMETROS) {
      for (const lectura of parametro.lecturas) {
        const { literal } = evidencia(lectura.evidencia)
        if (lectura.celda === null) {
          expect(
            contieneCifra(literal, lectura.cifra),
            `${parametro.id}: «${lectura.cifra}»`
          ).toBe(true)
        } else {
          const celda = literal.split(SEPARADOR_CELDAS)[lectura.celda] ?? ""
          expect(
            contieneCifra(celda, lectura.cifra),
            `${parametro.id}: celda ${lectura.celda} «${celda}»`
          ).toBe(true)
        }
      }
    }
  })

  it("el valor coincide con la cifra leída (o con su suma)", () => {
    for (const parametro of PARAMETROS) {
      const leidas = parametro.lecturas.map((lectura) => leer(lectura.cifra))
      const valor = new Decimal(parametro.valor)
      if (parametro.operacion === "suma") {
        const total = leidas.reduce(
          (suma, cifra) => suma.plus(cifra),
          new Decimal(0)
        )
        expect(total.toString(), parametro.id).toBe(valor.toString())
      } else {
        for (const cifra of leidas)
          expect(cifra.toString(), parametro.id).toBe(valor.toString())
      }
      expect(parametro.desde <= parametro.hasta, parametro.id).toBe(true)
    }
  })

  it("los tramos de una serie no se solapan", () => {
    for (const serie of SERIES_RENDIMIENTO) {
      const ordenados = [...serie.tramos].sort((a, b) => a.desde - b.desde)
      for (let i = 1; i < ordenados.length; i++) {
        const anterior = ordenados[i - 1]
        const actual = ordenados[i]
        if (anterior === undefined || actual === undefined) continue
        expect(anterior.hasta < actual.desde, serie.id).toBe(true)
      }
    }
  })

  it("cada serie cubre sin huecos su vigencia, y la ausencia legal la precede sin solaparse", () => {
    const series: ReadonlyArray<SerieParametro> = [
      ...SERIES_RENDIMIENTO,
      REDUCCION_IRREGULARES.porcentaje,
      REDUCCION_IRREGULARES.limite,
    ]
    for (const serie of series) {
      const ordenados = [...serie.tramos].sort((a, b) => a.desde - b.desde)
      for (let i = 1; i < ordenados.length; i++) {
        const anterior = ordenados[i - 1]
        const actual = ordenados[i]
        if (anterior === undefined || actual === undefined) continue
        expect(anterior.hasta + 1, serie.id).toBe(actual.desde)
      }
      const ausencia = serie.ausenciaLegal
      if (ausencia === undefined) continue
      expect(ausencia.desde <= ausencia.hasta, serie.id).toBe(true)
      expect(ausencia.hasta + 1, serie.id).toBe(ordenados[0]?.desde)
      expect(ausencia.motivo.length, serie.id).toBeGreaterThan(20)
    }
  })

  it("los fundamentos pendientes explican por qué no están verificados", () => {
    for (const fundamento of FUNDAMENTOS_PENDIENTES) {
      expect(fundamento.estado).toBe("pendiente_verificacion")
      expect(fundamento.motivo.length, fundamento.id).toBeGreaterThan(20)
    }
  })
})

describe("tablas de tramos del RETA", () => {
  for (const cotizacion of Object.values(COTIZACION_INGRESOS_REALES)) {
    it(`${cotizacion.ejercicio}: extremos y bases salen de las celdas de cada fila`, () => {
      for (const tramo of cotizacion.tramos) {
        const celdas = evidencia(tramo.evidencia)
          .literal.split(SEPARADOR_CELDAS)
          .map((celda) => celda.trim())
        const [condicion, minima, maxima] = celdas.slice(-3)
        const extremos = Option.getOrThrowWith(
          leerExtremosTramo(condicion ?? ""),
          () => new Error(`Condición ilegible en ${tramo.evidencia}`)
        )
        const comoTexto = (
          extremo: {
            readonly valor: Decimal
            readonly incluido: boolean
          } | null
        ) =>
          extremo === null
            ? null
            : { valor: extremo.valor.toString(), incluido: extremo.incluido }
        const delDato = (
          extremo: { readonly valor: string; readonly incluido: boolean } | null
        ) =>
          extremo === null
            ? null
            : {
                valor: new Decimal(extremo.valor).toString(),
                incluido: extremo.incluido,
              }
        expect(delDato(tramo.desde), tramo.evidencia).toEqual(
          comoTexto(extremos.desde)
        )
        expect(delDato(tramo.hasta), tramo.evidencia).toEqual(
          comoTexto(extremos.hasta)
        )
        expect(new Decimal(tramo.baseMinima).toString(), tramo.evidencia).toBe(
          leer(minima ?? "").toString()
        )
        expect(new Decimal(tramo.baseMaxima).toString(), tramo.evidencia).toBe(
          leer(maxima ?? "").toString()
        )
      }
    })

    it(`${cotizacion.ejercicio}: los tramos cubren la recta sin huecos ni solapes`, () => {
      const tramos = cotizacion.tramos
      expect(tramos[0]?.desde).toBeNull()
      expect(tramos.at(-1)?.hasta).toBeNull()
      for (let i = 1; i < tramos.length; i++) {
        const hasta = tramos[i - 1]?.hasta
        const desde = tramos[i]?.desde
        expect(hasta?.valor, `${cotizacion.ejercicio} tramo ${i}`).toBe(
          desde?.valor
        )
        expect(hasta?.incluido, `${cotizacion.ejercicio} tramo ${i}`).toBe(
          !(desde?.incluido ?? true)
        )
      }
    })

    it(`${cotizacion.ejercicio}: la base máxima de cada tramo no supera la máxima del régimen`, () => {
      const maximaRegimen = new Decimal(cotizacion.tipos.baseMaxima.valor)
      for (const tramo of cotizacion.tramos) {
        expect(
          new Decimal(tramo.baseMaxima).lte(maximaRegimen),
          tramo.evidencia
        ).toBe(true)
      }
    })
  }
})

describe("catálogo de perfiles de actividad", () => {
  it("cada perfil cita fundamentos verificados y no repite identificador", () => {
    const ids = PERFILES_ACTIVIDAD.map((perfil) => perfil.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const perfil of PERFILES_ACTIVIDAD) {
      for (const id of perfil.fundamentos) evidencia(id)
    }
  })

  it("solo la fisioterapia lleva el IVA soportado al gasto", () => {
    expect(
      PERFILES_ACTIVIDAD.filter(
        (perfil) => perfil.regimenIva === "exenta-sin-deduccion"
      ).map((perfil) => perfil.id)
    ).toEqual(["fisioterapia"])
  })
})
