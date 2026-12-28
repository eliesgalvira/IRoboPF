import { describe, expect, it } from "@effect/vitest"

import {
  CATALOGO_DEDUCCIONES_AUTONOMICAS_2025,
  DEDUCCIONES_AUTONOMICAS_2025_POR_COMUNIDAD,
  DEDUCCIONES_AUTONOMICAS_2025_IMPLEMENTADAS,
  DEDUCCIONES_AUTONOMICAS_2025_FALTANTES_SEGUN_GUIA,
} from "../lib/dominio/normativa/datos/deducciones-autonomicas-2025"
import { COMUNIDADES } from "../lib/dominio/irpf/deducciones-autonomicas-2025/evaluar"
import {
  EFICIENCIA_ENERGETICA_ESTATAL,
  INVERSION_VIVIENDA_ESTATAL,
} from "../lib/dominio/irpf/deducciones-autonomicas-2025/comunidad"
import { categoriaCatalogadaDesdeCodigo } from "../lib/dominio/normativa/datos/deducciones-autonomicas-2025/helpers"

describe("deducciones autonómicas 2025", () => {
  it("organiza las fichas normativas por comunidad autónoma", () => {
    expect(
      DEDUCCIONES_AUTONOMICAS_2025_POR_COMUNIDAD.madrid.map(
        (deduccion) => deduccion.codigo
      )
    ).toContain("madrid_nacimiento_adopcion_hijos")
    expect(
      DEDUCCIONES_AUTONOMICAS_2025_POR_COMUNIDAD.madrid.map(
        (deduccion) => deduccion.codigo
      )
    ).toContain("madrid_adopcion_internacional")
    expect(DEDUCCIONES_AUTONOMICAS_2025_POR_COMUNIDAD.ceuta).toEqual([])
    expect(DEDUCCIONES_AUTONOMICAS_2025_POR_COMUNIDAD.melilla).toEqual([])
    expect(CATALOGO_DEDUCCIONES_AUTONOMICAS_2025.valor.madrid.deducciones).toBe(
      DEDUCCIONES_AUTONOMICAS_2025_POR_COMUNIDAD.madrid
    )
  })

  it("cataloga las deducciones faltantes de la guía para mostrarlas en la interfaz", () => {
    const deduccionesCatalogadas = Object.values(
      CATALOGO_DEDUCCIONES_AUTONOMICAS_2025.valor
    ).flatMap((catalogo) => catalogo.deducciones)
    const codigosCatalogados = new Set(
      deduccionesCatalogadas.map((deduccion) => deduccion.codigo)
    )
    const codigosFaltantes = Object.values(
      DEDUCCIONES_AUTONOMICAS_2025_FALTANTES_SEGUN_GUIA
    ).flat()

    expect(codigosFaltantes).toHaveLength(0)
    expect(deduccionesCatalogadas).toHaveLength(351)
    expect(
      codigosFaltantes.every((codigo) => codigosCatalogados.has(codigo))
    ).toBe(true)
  })

  it("expone las 351 deducciones catalogadas de 2025 como implementadas", () => {
    expect(DEDUCCIONES_AUTONOMICAS_2025_IMPLEMENTADAS.valor).toHaveLength(351)
  })

  it("las reglas y las incompatibilidades solo citan fichas del catálogo o deducciones estatales", () => {
    const catalogadas = new Set<string>([
      INVERSION_VIVIENDA_ESTATAL,
      EFICIENCIA_ENERGETICA_ESTATAL,
      ...Object.values(DEDUCCIONES_AUTONOMICAS_2025_POR_COMUNIDAD)
        .flat()
        .map(({ codigo }) => codigo),
    ])
    const citadas = COMUNIDADES.flatMap(({ reglas, incompatibles = [] }) => [
      ...Object.keys(reglas),
      ...incompatibles.flatMap(({ fichas, con = [] }) => [...fichas, ...con]),
    ])
    expect(citadas.filter((codigo) => !catalogadas.has(codigo))).toEqual([])
  })

  it("clasifica códigos ASCII de adopción como circunstancias familiares", () => {
    expect(categoriaCatalogadaDesdeCodigo("balears_adopcion")).toBe(
      "circunstancias_personales_familiares"
    )
    expect(categoriaCatalogadaDesdeCodigo("cyl_gastos_adopcion")).toBe(
      "circunstancias_personales_familiares"
    )
    expect(
      categoriaCatalogadaDesdeCodigo("cyl_partos_adopciones_multiples")
    ).toBe("circunstancias_personales_familiares")
    expect(
      categoriaCatalogadaDesdeCodigo("madrid_adopcion_internacional")
    ).toBe("circunstancias_personales_familiares")
  })

  it("publica como implementadas todas y solo las fichas catalogadas con estado implementada", () => {
    const deduccionesCatalogadas = Object.values(
      CATALOGO_DEDUCCIONES_AUTONOMICAS_2025.valor
    ).flatMap((catalogo) => catalogo.deducciones)

    const codigosCatalogadosImplementados = deduccionesCatalogadas
      .filter((deduccion) => deduccion.estado === "implementada")
      .map((deduccion) => deduccion.codigo)
      .sort()

    const codigosPublicadosImplementados =
      DEDUCCIONES_AUTONOMICAS_2025_IMPLEMENTADAS.valor
        .map((deduccion) => deduccion.codigo)
        .sort()

    expect(codigosPublicadosImplementados).toEqual(
      codigosCatalogadosImplementados
    )
  })

  it("mantiene referencia de páginas del manual en todas las fichas implementadas", () => {
    expect(
      DEDUCCIONES_AUTONOMICAS_2025_IMPLEMENTADAS.valor.filter(
        (deduccion) => deduccion.fuenteManual.paginas.length === 0
      )
    ).toEqual([])
  })

  it("no marca como pendiente la normativa de las fichas implementadas con páginas verificadas", () => {
    const deduccionesPorCodigo = new Map(
      DEDUCCIONES_AUTONOMICAS_2025_IMPLEMENTADAS.valor.map((deduccion) => [
        deduccion.codigo,
        deduccion,
      ])
    )

    expect(
      deduccionesPorCodigo.get(
        "andalucia_familia_monoparental_ascendientes_mayores_75"
      )
    ).toMatchObject({
      normativa: "Ficha normalizada desde Manual Renta 2025 Parte 2",
      fuenteManual: { paginas: [44, 45] },
    })
    expect(
      deduccionesPorCodigo.get("madrid_nacimiento_adopcion_hijos")
    ).toMatchObject({
      normativa: "Ficha normalizada desde Manual Renta 2025 Parte 2",
      fuenteManual: { paginas: [403, 404] },
    })
    expect(
      deduccionesPorCodigo.get("cataluna_alquiler_victimas_violencia_machista")
    ).toMatchObject({
      normativa: "Ficha normalizada desde Manual Renta 2025 Parte 2",
      fuenteManual: { paginas: [325, 326] },
    })
    expect(
      deduccionesPorCodigo.get(
        "cataluna_inversion_cooperativas_agrarias_vivienda"
      )
    ).toMatchObject({
      normativa: "Ficha normalizada desde Manual Renta 2025 Parte 2",
      fuenteManual: { paginas: [326, 327, 328] },
    })
  })
})
