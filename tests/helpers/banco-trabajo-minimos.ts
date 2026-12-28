import { expect } from "@effect/vitest"

import banco from "../contraste/suites/banco-normativo-2026-11-29/casos.json"
import type { Residencia } from "../../lib/catalogo/esquema"
import {
  discapacidad33a64,
  discapacidad65OMas,
  sinDiscapacidad,
  type DiscapacidadFiscal,
} from "../../lib/dominio/irpf/caso-fiscal-anual"
import type { HechosMinimoPersonalFamiliar } from "../../lib/dominio/irpf/minimos/minimo-personal-familiar"
import {
  sinMovilidad,
  todoElTrabajo,
  type HechosRendimientoTrabajo,
} from "../../lib/dominio/irpf/trabajo/rendimiento-trabajo"
import {
  DEVENGO_ORDINARIO,
  diasDesdeInicioDelAnio,
  type ReferenciaNormativa,
} from "../../lib/dominio/irpf/trabajo/traza-normativa"
import type { AnioFiscal } from "../../lib/dominio/normativa/anio-fiscal"

// El banco ciego de 150 casos (corte del 29-11-2026) vive en la suite de
// contraste; aquí se leen sus hechos del trabajo y del mínimo personal y
// familiar y lo esperado para ellos, sin copiarlo.
export type CasoBanco = (typeof banco.casos)[number]

export const CASOS_BANCO: ReadonlyArray<CasoBanco> = banco.casos

export const RESIDENCIA_POR_NOMBRE: Readonly<Record<string, Residencia>> = {
  Andalucía: "andalucia",
  Aragón: "aragon",
  Asturias: "asturias",
  "Illes Balears": "illes-balears",
  Canarias: "canarias",
  Cantabria: "cantabria",
  "Castilla-La Mancha": "castilla-la-mancha",
  "Castilla y León": "castilla-y-leon",
  Cataluña: "catalunya",
  Extremadura: "extremadura",
  Galicia: "galicia",
  Madrid: "madrid",
  Murcia: "murcia",
  "Región de Murcia": "murcia",
  "La Rioja": "la-rioja",
  "Comunitat Valenciana": "comunitat-valenciana",
  Ceuta: "ceuta",
  Melilla: "melilla",
}

export const residencia = (nombre: string): Residencia => {
  const id = RESIDENCIA_POR_NOMBRE[nombre]
  if (id === undefined) throw new Error(`Territorio sin mapear: ${nombre}`)
  return id
}

export const discapacidadDelBanco = (
  discapacidad: { readonly grado: number; readonly asistencia: boolean } | null
): DiscapacidadFiscal => {
  if (discapacidad === null) return sinDiscapacidad
  if (discapacidad.grado >= 65) return discapacidad65OMas
  return discapacidad33a64({
    necesitaAyudaOMovilidadReducida: discapacidad.asistencia,
  })
}

const alquilerNeto = (
  alquiler: CasoBanco["hechos"]["alquilerLocal"]
): number => {
  if (alquiler === null) return 0
  return alquiler._tag === "Neto"
    ? (alquiler.neto ?? 0)
    : (alquiler.ingresos ?? 0) - (alquiler.gastos ?? 0)
}

/** Rendimientos generales del caso distintos del trabajo: el alquiler del local. */
export const otrosRendimientosGenerales = (caso: CasoBanco) =>
  alquilerNeto(caso.hechos.alquilerLocal)

export const hechosTrabajoDelBanco = (
  caso: CasoBanco
): HechosRendimientoTrabajo | null => {
  const trabajo = caso.hechos.trabajo
  if (trabajo === null) return null
  return {
    ejercicio: caso.ejercicio as AnioFiscal,
    devengo: DEVENGO_ORDINARIO,
    rendimientoIntegroCentimos: trabajo.integro,
    gastos: {
      cotizacionesSeguridadSocialCentimos: trabajo.cotizacionesTrabajador,
      derechosPasivosCentimos: 0,
      colegiosHuerfanosCentimos: 0,
      cuotasSindicalesCentimos: 0,
      colegioProfesionalObligatorioCentimos: 0,
      defensaJuridicaCentimos: trabajo.gastosDefensaJuridica,
    },
    movilidadGeografica: sinMovilidad,
    discapacidadTrabajadorActivo: discapacidadDelBanco(
      caso.hechos.discapacidadContribuyente
    ),
    atribucionIncrementos: todoElTrabajo,
    prolongacionActividadLaboral: trabajo.prolongacionLaboralTras65,
    rentasNoExentasDistintasDelTrabajoCentimos:
      caso.hechos.interesesCapitalMobiliario +
      alquilerNeto(caso.hechos.alquilerLocal),
  }
}

const diasDelAnio = (anio: number) =>
  diasDesdeInicioDelAnio({ anio, mes: 12, dia: 31 })

export const hechosMinimoDelBanco = (
  caso: CasoBanco
): HechosMinimoPersonalFamiliar => {
  const ejercicio = caso.ejercicio as AnioFiscal
  const { hechos } = caso
  return {
    ejercicio,
    residencia: residencia(caso.territorio),
    devengo: DEVENGO_ORDINARIO,
    contribuyente: {
      edad: hechos.edad,
      discapacidad: discapacidadDelBanco(hechos.discapacidadContribuyente),
    },
    // Convención del banco: descendientes solteros, sin rentas ni
    // declaración, que conviven con los titulares.
    descendientes: hechos.descendientes.map((d) => ({
      edad: d.edad,
      discapacidad: sinDiscapacidad,
      rentasAnualesExcluidasExentasCentimos: 0,
      presentaDeclaracionConRentasSuperioresA1800: false,
      titulares: hechos.titularesMinimoDescendientes,
      convive: true,
      fallecidoEnElEjercicio: d.fallecimiento !== null,
      adopcionOAcogimiento: d.adopcion,
      fechaNacimiento: null,
    })),
    ascendientes: hechos.ascendientes.map((a) => ({
      edad: a.edad,
      discapacidad: discapacidadDelBanco(a.discapacidad),
      rentasAnualesExcluidasExentasCentimos: 0,
      presentaDeclaracionConRentasSuperioresA1800: false,
      titulares: 1,
      diasConvivencia: Math.round(
        (a.mesesConvivencia * diasDelAnio(ejercicio)) / 12
      ),
      fallecimiento: null,
    })),
    basesLiquidables: {
      generalCentimos: caso.esperado.base_liquidable_general,
      ahorroCentimos: caso.esperado.base_liquidable_ahorro,
    },
  }
}

/**
 * Una referencia es trazable si su verificación es explícita: o bien el
 * literal, la URL de boe.es y la huella SHA-256, o bien el motivo de que esté
 * pendiente.
 */
export const expectReferenciaTrazable = (referencia: ReferenciaNormativa) => {
  expect(referencia.norma).toMatch(
    /^(BOE|BOC|BOCM|BOCT|BOCL)-[A-Za-z]-\d{4}-\d+$/
  )
  expect(referencia.cita.length).toBeGreaterThan(0)
  expect(referencia.vigenteDesde).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  expect(referencia.ejercicios.desde).toBeLessThanOrEqual(
    referencia.ejercicios.hasta
  )
  const { verificacion } = referencia
  switch (verificacion.estado) {
    case "verificado_boe":
      expect(verificacion.url).toMatch(/^https:\/\/www\.boe\.es\//)
      expect(verificacion.sha256).toMatch(/^[0-9a-f]{64}$/)
      expect(verificacion.literal.length).toBeGreaterThan(20)
      expect(verificacion.literal).not.toMatch(/\[…\]|\.\.\./)
      break
    case "pendiente_verificacion":
      expect(verificacion.motivo.length).toBeGreaterThan(40)
      break
  }
}

/** La referencia rige en el ejercicio en que se aplica. */
export const expectReferenciaVigente = (
  referencia: ReferenciaNormativa,
  ejercicio: number
) => {
  expect(referencia.ejercicios.desde).toBeLessThanOrEqual(ejercicio)
  expect(referencia.ejercicios.hasta).toBeGreaterThanOrEqual(ejercicio)
}
