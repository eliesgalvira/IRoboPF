import { describe, expect, it } from "@effect/vitest"

import {
  construirContratoUrlAuditoriaNormativaV1,
  construirContratoUrlAuditoriaNormativaV2,
  escenarioAuditoriaPorDefecto,
  escenarioPermiteReferenciaTecnica2026,
  leerEscenarioAuditoriaNormativaDesdeUrl,
  leerRangoSalarialAuditoriaDesdeUrl,
  leerSeleccionGraficoAuditoriaDesdeUrl,
  normalizarEscenarioAuditoriaNormativa,
  rangoSalarialAuditoriaPorDefecto,
  seleccionGraficoAuditoriaPorDefecto,
  serializarEscenarioAuditoriaNormativa,
  serializarRangoSalarialAuditoriaUrl,
} from "../lib/dominio/auditoria/auditoria-normativa-historica"

describe("auditoría normativa histórica", () => {
  it.each([
    [
      "v1 retirado y bloqueado",
      "v=1&perfil=perfil_retirado&periodo=2024-2026&anioReferencia=2026&estrategiaSalario=coste_laboral_real_constante&magnitud=coste_laboral&comunidad=madrid",
      {
        perfil: "soltero_sin_hijos",
        comunidadAutonoma: "madrid",
        comunidadesAutonomas: ["madrid"],
        anioReferencia: 2025,
        anioComparado: 2024,
        estrategiaProyeccionSalarial: "salario_bruto_real_constante",
        magnitudAuditada: "irpf_final",
      },
    ],
    [
      "v2 limpio",
      "v=2&perfil=pareja_con_hijos&periodo=2024-2025&comunidad=catalunya",
      {
        perfil: "pareja_con_hijos",
        comunidadAutonoma: "catalunya",
        comunidadesAutonomas: ["catalunya"],
        anioReferencia: 2025,
        anioComparado: 2024,
        estrategiaProyeccionSalarial: "salario_bruto_real_constante",
        magnitudAuditada: "irpf_final",
      },
    ],
    [
      "parámetros inválidos degradan al defecto",
      "v=1&perfil=inventado&periodo=abcd-2026&anioReferencia=2030&estrategiaSalario=inventada&magnitud=inventada&comunidad=ninguna",
      escenarioAuditoriaPorDefecto,
    ],
    [
      "varias comunidades normalizan a selección singular",
      "v=1&comunidad=madrid&comunidades=catalunya,madrid,ninguna&periodo=2019-2025",
      {
        ...escenarioAuditoriaPorDefecto,
        comunidadAutonoma: "madrid",
        comunidadesAutonomas: ["madrid"],
      },
    ],
  ] as const)("parsea contrato URL: %s", (_nombre, query, esperado) => {
    expect(
      leerEscenarioAuditoriaNormativaDesdeUrl(new URLSearchParams(query))
    ).toEqual(esperado)
  })

  it("parsea y valida el rango salarial del contrato URL v2", () => {
    expect(
      leerRangoSalarialAuditoriaDesdeUrl(
        new URLSearchParams("v=2&rango=20000-45000")
      )
    ).toEqual({
      minimoCentimos: 2_000_000,
      maximoCentimos: 4_500_000,
    })

    for (const rangoInvalido of [
      "",
      "abc",
      "20000",
      "0-20000",
      "20000-110000",
      "45000-20000",
      "20000.5-45000",
    ]) {
      expect(
        leerRangoSalarialAuditoriaDesdeUrl(
          new URLSearchParams(`v=2&rango=${rangoInvalido}`)
        )
      ).toEqual(rangoSalarialAuditoriaPorDefecto)
    }
  })

  it.each([
    [
      "v=2&grafica=tipo-irpf&anios=2018-2024-2025",
      { grafica: "tipo-irpf", anios: [2018, 2024, 2025], modo: "porcentaje" },
    ],
    [
      "v=2&grafica=tipo-irpf&anios=2019-2025&modo=euros-reales",
      { grafica: "tipo-irpf", anios: [2019, 2025], modo: "euros-reales" },
    ],
    [
      "v=2&grafica=diferencia-irpf&anios=2024-2025&modo=euros-reales",
      { grafica: "diferencia-irpf", anios: [2024, 2025], modo: "euros-reales" },
    ],
    [
      "v=2&grafica=tipo-marginal&anio=2023",
      { grafica: "tipo-marginal", anio: 2023 },
    ],
    [
      "v=2&grafica=cuna-fiscal&anios=2019-2025&modo=euros-reales",
      { grafica: "cuna-fiscal", anio: 2025, modo: "euros-reales" },
    ],
    [
      "v=2&grafica=inventada&anios=2024-2025",
      seleccionGraficoAuditoriaPorDefecto,
    ],
    [
      "v=2&grafica=diferencia-irpf&anios=2025&modo=mal",
      { grafica: "diferencia-irpf", anios: [2019, 2025], modo: "porcentaje" },
    ],
  ] as const)("parsea selección de gráfica URL: %s", (query, esperado) => {
    expect(
      leerSeleccionGraficoAuditoriaDesdeUrl(new URLSearchParams(query))
    ).toEqual(esperado)
  })

  it("reserva 2026 a perfiles con retención técnica y comunidad simulada estatal", () => {
    expect(
      escenarioPermiteReferenciaTecnica2026(escenarioAuditoriaPorDefecto)
    ).toBe(true)
    expect(
      escenarioPermiteReferenciaTecnica2026({
        ...escenarioAuditoriaPorDefecto,
        comunidadAutonoma: "madrid",
        comunidadesAutonomas: ["madrid"],
      })
    ).toBe(false)
    expect(
      normalizarEscenarioAuditoriaNormativa({
        ...escenarioAuditoriaPorDefecto,
        perfil: "pareja_con_hijos",
        anioReferencia: 2026,
      })
    ).toMatchObject({
      perfil: "pareja_con_hijos",
      anioReferencia: 2026,
    })
  })

  it("serializa el escenario y rangos al contrato URL versionado", () => {
    const parametros = serializarEscenarioAuditoriaNormativa(
      {
        ...escenarioAuditoriaPorDefecto,
        perfil: "pareja_con_hijos",
        anioComparado: 2024,
        comunidadAutonoma: "catalunya",
        comunidadesAutonomas: ["catalunya", "madrid"],
        magnitudAuditada: "salario_neto_anual",
      },
      { minimoCentimos: 2_000_000, maximoCentimos: 4_500_000 },
      {
        grafica: "diferencia-irpf",
        anios: [2024, 2025],
        modo: "euros-reales",
      }
    )

    expect(parametros.toString()).toBe(
      "v=2&perfil=pareja_con_hijos&periodo=2024-2025&comunidad=catalunya&rango=20000-45000&grafica=diferencia-irpf&anios=2024-2025&modo=euros-reales"
    )
    expect(parametros.get("comunidades")).toBeNull()
    expect(
      construirContratoUrlAuditoriaNormativaV1({
        ...escenarioAuditoriaPorDefecto,
        anioComparado: 2024,
      })
    ).toMatchObject({ v: 1, periodo: "2024-2025" })
    expect(
      construirContratoUrlAuditoriaNormativaV2({
        ...escenarioAuditoriaPorDefecto,
        anioComparado: 2024,
      })
    ).toEqual({
      v: 2,
      perfil: "soltero_sin_hijos",
      periodo: "2024-2025",
      comunidad: "simulada-estatal",
      rango: "15000-100000",
      grafica: "tipo-irpf",
      anios: "2019-2025",
    })
    expect(
      serializarRangoSalarialAuditoriaUrl({
        minimoCentimos: 6_000_000,
        maximoCentimos: 2_000_000,
      })
    ).toBe("20000-60000")
    expect(
      serializarRangoSalarialAuditoriaUrl({
        minimoCentimos: 0,
        maximoCentimos: 20_000_000,
      })
    ).toBe("15000-100000")
  })
})
