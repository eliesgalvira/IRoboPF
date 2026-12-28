// Cálculo de deducciones autonómicas acreditadas a partir de hechos,
// territorio y vigencia normativa (sin importar esperados de contraste).
// Toda la aritmética monetaria opera en enteros exactos (`BigInt` de céntimos).
import type { Residencia } from "../../catalogo/esquema"
import type { AnioFiscal } from "../normativa/anio-fiscal"
import {
  CANARIAS_ALZA_PRECIOS_2022,
  CANARIAS_FAMILIA_NUMEROSA_2024,
  CANTABRIA_CUIDADO_FAMILIARES_2012_2013,
  CYL_FAMILIA_NUMEROSA_2025,
  EXTREMADURA_ELA_2025,
  EXTREMADURA_VIUDEDAD_2019,
  GALICIA_FAMILIA_NUMEROSA_2026,
  LA_RIOJA_CELIAQUIA_2026,
  MADRID_CUIDADO_ASCENDIENTES_2023_2026,
  type EvidenciaDeduccionAutonomica,
} from "../normativa/datos/deducciones-autonomicas-historicas"
import type {
  AscendienteMinimo,
  DescendienteMinimo,
  Exclusion,
} from "./minimos/minimo-personal-familiar"
import { contarDiasPeriodos } from "./cuota-general/anualidades-alimentos"
import { euros } from "./trabajo/traza-normativa"

/**
 * Hechos discriminantes opcionales para deducciones autonómicas que requieren
 * acreditación externa al mínimo familiar (título de familia numerosa,
 * viudedad, diagnóstico ELA o enfermedad celiaca). Cuando se omiten, ninguna
 * de estas deducciones se presume ni se aplica.
 */
export interface CircunstanciasAutonomicasCorte1 {
  /** Extremadura (DL 1/2018 art. 12): estado de viudedad al devengo. */
  readonly viudedad?: {
    readonly esViudo: boolean
    readonly sinCondenaViolenciaGenero: boolean
  }
  /** Título oficial de familia numerosa vigente al devengo. */
  readonly familiaNumerosa?: {
    readonly categoria: "ninguna" | "general" | "especial"
    readonly titularesConDerecho: number
    readonly algunMiembroDiscapacidad65?: boolean
  }
  /** Extremadura 2025 (DL 1/2018 art. 11 octies): diagnóstico de ELA. */
  readonly diagnosticoEla?: {
    readonly tieneDiagnosticoElegible: boolean
    readonly titularesConDerecho: number
  }
  /** La Rioja 2026 (Ley 10/2017 art. 32.20): enfermedad celiaca diagnosticada. */
  readonly enfermedadCeliaca?: {
    readonly personasDiagnosticadas: number
  }
}

export interface EntradaDeduccionesAutonomicas {
  readonly ejercicio: AnioFiscal
  readonly residencia: Residencia
  /** Suma de base imponible general y base imponible del ahorro, en céntimos. */
  readonly baseImponibleGeneralCentimos: number
  readonly baseImponibleAhorroCentimos: number
  readonly descendientes: ReadonlyArray<DescendienteMinimo>
  readonly ascendientes: ReadonlyArray<AscendienteMinimo>
  /** Exclusiones determinadas en la etapa de mínimos (arts. 58 y 59). */
  readonly exclusionesMinimos: ReadonlyArray<Exclusion>
  readonly cuotaIntegraAutonomicaCentimos: number
  /** Ejercicio provisional al corte del catálogo (p. ej. 2026). */
  readonly ejercicioProvisional: boolean
  /** Hechos autonómicos discriminantes opcionales. */
  readonly circunstanciasAutonomicas?: CircunstanciasAutonomicasCorte1
}

export interface DeduccionAutonomicaCalculada {
  readonly id:
    | "cantabria-cuidado-familiares"
    | "canarias-alza-precios-2022"
    | "madrid-cuidado-ascendientes"
    | "extremadura-viudedad-2019"
    | "canarias-familia-numerosa-2024"
    | "cyl-familia-numerosa-2025"
    | "extremadura-ela-2025"
    | "galicia-familia-numerosa-2026"
    | "la-rioja-celiaquia-2026"
  readonly nombre: string
  readonly derechoCentimos: number
  readonly provisional: boolean
  readonly operacion: string
  readonly evidencia: EvidenciaDeduccionAutonomica
}

export interface ResultadoDeduccionesAutonomicas {
  readonly deducciones: ReadonlyArray<DeduccionAutonomicaCalculada>
  readonly derechoTotalCentimos: number
  /** Importe que cabe en la cuota íntegra autonómica (techo art. 77.2 LIRPF). */
  readonly aplicadoEnCuotaCentimos: number
  readonly noAplicadoCentimos: number
  readonly provisional: boolean
}

/** División entera mitad hacia arriba para céntimos positivos (`BigInt`). */
const dividirMitadArriba = (numerador: bigint, denominador: bigint): bigint =>
  (numerador * 2n + denominador) / (2n * denominador)

const cumpleRentaBrutaCantabria = (
  familiar: Pick<
    DescendienteMinimo,
    "rentasAnualesExcluidasExentasCentimos" | "rentasBrutasAnualesCentimos"
  >,
  limiteBrutoCentimos: bigint
): boolean => {
  // DL Cantabria 62/2008 art. 2.2.b: exige acreditar que las rentas brutas
  // anuales no superan 6.000 €. Una renta neta de 0 € no acredita renta bruta
  // <= 6.000 € (p. ej. 6.200 € brutos − 6.200 € gastos = 0 € netos): si falta
  // `rentasBrutasAnualesCentimos`, falla cerrado.
  if (familiar.rentasBrutasAnualesCentimos === undefined) {
    return false
  }
  return (
    Number.isSafeInteger(familiar.rentasBrutasAnualesCentimos) &&
    familiar.rentasBrutasAnualesCentimos >= 0 &&
    BigInt(familiar.rentasBrutasAnualesCentimos) <= limiteBrutoCentimos
  )
}

const diasConvivenciaDescendiente = (
  d: DescendienteMinimo
): number | undefined => {
  if (d.periodosConvivencia !== undefined) {
    const diasCalendario = contarDiasPeriodos(d.periodosConvivencia)
    // Si concurren calendario efectivo y diasConvivencia contradictorios, falla cerrado.
    if (d.diasConvivencia !== undefined && d.diasConvivencia !== diasCalendario) {
      return undefined
    }
    return diasCalendario
  }
  return d.diasConvivencia
}

const calcularCantabriaCuidadoFamiliares = (
  entrada: EntradaDeduccionesAutonomicas
): DeduccionAutonomicaCalculada | null => {
  const norma = CANTABRIA_CUIDADO_FAMILIARES_2012_2013
  if (
    entrada.residencia !== norma.territorio ||
    (entrada.ejercicio !== 2012 && entrada.ejercicio !== 2013)
  ) {
    return null
  }
  let elegibles = 0n
  const motivos: Array<string> = []

  for (const [i, d] of entrada.descendientes.entries()) {
    if (!cumpleRentaBrutaCantabria(d, norma.limiteRentasFamiliarCentimos)) {
      continue
    }
    const menor3 = d.edad < norma.edadMaximaDescendienteExclusiva
    const dias = diasConvivenciaDescendiente(d)
    // DL 62/2008 art. 2.2.a: > 183 días de convivencia; se exceptúan los menores de 3 años.
    const cumpleConvivenciaMayor3 =
      d.convive &&
      dias !== undefined &&
      dias > norma.diasMinimosConvivenciaExclusivos
    const disc65 =
      d.discapacidad._tag === "Discapacidad65OMas" &&
      (menor3 ? d.convive : cumpleConvivenciaMayor3)
    if (menor3 && d.convive) {
      elegibles += 1n
      motivos.push(`descendiente ${i} (${d.edad} años < 3)`)
    }
    if (disc65) {
      elegibles += 1n
      motivos.push(`descendiente ${i} (discapacidad ≥ 65 %)`)
    }
  }

  for (const [i, a] of entrada.ascendientes.entries()) {
    if (
      !cumpleRentaBrutaCantabria(a, norma.limiteRentasFamiliarCentimos) ||
      a.diasConvivencia <= norma.diasMinimosConvivenciaExclusivos
    ) {
      continue
    }
    if (a.edad > norma.edadMinimaAscendienteExclusiva) {
      elegibles += 1n
      motivos.push(`ascendiente ${i} (${a.edad} años > 70)`)
    }
    if (a.discapacidad._tag === "Discapacidad65OMas") {
      elegibles += 1n
      motivos.push(`ascendiente ${i} (discapacidad ≥ 65 %)`)
    }
  }

  if (elegibles === 0n) return null
  const derecho = elegibles * norma.importePorFamiliarCentimos
  return {
    id: norma.id,
    nombre: "Cantabria · Por cuidado de familiares",
    derechoCentimos: Number(derecho),
    provisional: entrada.ejercicioProvisional,
    operacion: `${elegibles} × ${euros(Number(norma.importePorFamiliarCentimos))} € (${motivos.join(", ")})`,
    evidencia: norma.evidenciaPorEjercicio[entrada.ejercicio],
  }
}

/**
 * Canarias 2022 (DL 1/2009, DA 4.ª, apartado Dieciséis): la única deducción
 * de esta lista que no pide más hechos que las bases. La liquidación legacy
 * de las gráficas la aplica con esta misma función.
 */
export const calcularCanariasAlzaPrecios = (
  entrada: Pick<
    EntradaDeduccionesAutonomicas,
    | "ejercicio"
    | "residencia"
    | "baseImponibleGeneralCentimos"
    | "baseImponibleAhorroCentimos"
    | "ejercicioProvisional"
  >
): DeduccionAutonomicaCalculada | null => {
  const norma = CANARIAS_ALZA_PRECIOS_2022
  if (
    entrada.residencia !== norma.territorio ||
    entrada.ejercicio !== norma.ejercicio
  ) {
    return null
  }
  const sumaBases =
    BigInt(entrada.baseImponibleGeneralCentimos) +
    BigInt(entrada.baseImponibleAhorroCentimos)
  const tramo = norma.tramosIndividual.find(
    (t) => sumaBases < t.rentaInferiorACentimos
  )
  if (tramo === undefined) return null
  return {
    id: norma.id,
    nombre: "Canarias · Deducción por alza de precios (2022)",
    derechoCentimos: Number(tramo.importeCentimos),
    provisional: entrada.ejercicioProvisional,
    operacion: `BI general + ahorro = ${euros(Number(sumaBases))} € < ${euros(Number(tramo.rentaInferiorACentimos))} € → ${euros(Number(tramo.importeCentimos))} €`,
    evidencia: norma.evidencia,
  }
}

const calcularMadridCuidadoAscendientes = (
  entrada: EntradaDeduccionesAutonomicas
): DeduccionAutonomicaCalculada | null => {
  const norma = MADRID_CUIDADO_ASCENDIENTES_2023_2026
  if (
    entrada.residencia !== norma.territorio ||
    entrada.ejercicio < norma.desdeEjercicio ||
    entrada.ejercicio > norma.hastaEjercicio
  ) {
    return null
  }
  const ascendientesExcluidos = new Set(
    entrada.exclusionesMinimos.flatMap((e) =>
      e.familiar === "ascendiente" ? [e.indice] : []
    )
  )
  let totalDerecho = 0n
  const detalle: Array<string> = []
  for (const [i, a] of entrada.ascendientes.entries()) {
    if (ascendientesExcluidos.has(i)) continue
    const cumpleEdadODiscapacidad =
      a.edad >= norma.edadMinimaAscendiente ||
      a.discapacidad._tag !== "SinDiscapacidad"
    if (!cumpleEdadODiscapacidad) continue
    const titulares = BigInt(a.titulares)
    const parte = dividirMitadArriba(
      norma.importePorAscendienteCentimos,
      titulares
    )
    totalDerecho += parte
    detalle.push(
      titulares === 1n
        ? `ascendiente ${i}: ${euros(Number(parte))} €`
        : `ascendiente ${i}: ${euros(Number(norma.importePorAscendienteCentimos))} € / ${titulares} = ${euros(Number(parte))} €`
    )
  }
  if (totalDerecho === 0n) return null
  return {
    id: norma.id,
    nombre: "Comunidad de Madrid · Por cuidado de ascendientes",
    derechoCentimos: Number(totalDerecho),
    provisional: entrada.ejercicioProvisional,
    operacion: detalle.join(" + "),
    evidencia: norma.evidencia,
  }
}

const calcularExtremaduraViudedad = (
  entrada: EntradaDeduccionesAutonomicas
): DeduccionAutonomicaCalculada | null => {
  const norma = EXTREMADURA_VIUDEDAD_2019
  const v = entrada.circunstanciasAutonomicas?.viudedad
  if (
    entrada.residencia !== norma.territorio ||
    entrada.ejercicio !== norma.ejercicio ||
    v === undefined ||
    !v.esViudo ||
    !v.sinCondenaViolenciaGenero
  ) {
    return null
  }
  const sumaBases =
    BigInt(entrada.baseImponibleGeneralCentimos) +
    BigInt(entrada.baseImponibleAhorroCentimos)
  if (sumaBases > norma.limiteBiIndividualCentimos) return null
  const descendientesExcluidos = new Set(
    entrada.exclusionesMinimos.flatMap((e) =>
      e.familiar === "descendiente" ? [e.indice] : []
    )
  )
  const conDescendientes = entrada.descendientes.some(
    (_, i) => !descendientesExcluidos.has(i)
  )
  const derecho = conDescendientes
    ? norma.importeConDescendientesCentimos
    : norma.importeGeneralCentimos
  return {
    id: norma.id,
    nombre: "Extremadura · Por estado de viudedad (2019)",
    derechoCentimos: Number(derecho),
    provisional: entrada.ejercicioProvisional,
    operacion: `viudedad acreditada (BI ${euros(Number(sumaBases))} € ≤ 19.000,00 €) → ${euros(Number(derecho))} €`,
    evidencia: norma.evidencia,
  }
}

const calcularCanariasFamiliaNumerosa = (
  entrada: EntradaDeduccionesAutonomicas
): DeduccionAutonomicaCalculada | null => {
  const norma = CANARIAS_FAMILIA_NUMEROSA_2024
  const fn = entrada.circunstanciasAutonomicas?.familiaNumerosa
  if (
    entrada.residencia !== norma.territorio ||
    entrada.ejercicio !== norma.ejercicio ||
    fn === undefined ||
    fn.categoria === "ninguna" ||
    fn.titularesConDerecho <= 0
  ) {
    return null
  }
  const excluidos = new Set(
    entrada.exclusionesMinimos.flatMap((e) =>
      e.familiar === "descendiente" ? [e.indice] : []
    )
  )
  const tieneDisc65 =
    fn.algunMiembroDiscapacidad65 === true ||
    entrada.descendientes.some(
      (d, i) => !excluidos.has(i) && d.discapacidad._tag === "Discapacidad65OMas"
    )
  const base =
    fn.categoria === "especial"
      ? tieneDisc65
        ? norma.especialDiscapacidad65Centimos
        : norma.especialCentimos
      : tieneDisc65
        ? norma.generalDiscapacidad65Centimos
        : norma.generalCentimos
  const titulares = BigInt(fn.titularesConDerecho)
  const derecho = dividirMitadArriba(base, titulares)
  return {
    id: norma.id,
    nombre: "Canarias · Por familia numerosa (2024)",
    derechoCentimos: Number(derecho),
    provisional: entrada.ejercicioProvisional,
    operacion: `categoría ${fn.categoria}${tieneDisc65 ? " (disc ≥ 65 %)" : ""} (${euros(Number(base))} €) / ${titulares} = ${euros(Number(derecho))} €`,
    evidencia: norma.evidencia,
  }
}

const calcularCylFamiliaNumerosa = (
  entrada: EntradaDeduccionesAutonomicas
): DeduccionAutonomicaCalculada | null => {
  const norma = CYL_FAMILIA_NUMEROSA_2025
  const fn = entrada.circunstanciasAutonomicas?.familiaNumerosa
  if (
    entrada.residencia !== norma.territorio ||
    entrada.ejercicio !== norma.ejercicio ||
    fn === undefined ||
    fn.categoria === "ninguna" ||
    fn.titularesConDerecho <= 0
  ) {
    return null
  }
  const excluidos = new Set(
    entrada.exclusionesMinimos.flatMap((e) =>
      e.familiar === "descendiente" ? [e.indice] : []
    )
  )
  const hijosElegibles = entrada.descendientes.filter(
    (_, i) => !excluidos.has(i)
  )
  const n = hijosElegibles.length
  let base: bigint
  if (n >= 6) {
    base =
      norma.cincoDescendientesCentimos +
      BigInt(n - 5) * norma.incrementoSextoYSucesivosCentimos
  } else if (n === 5) {
    base = norma.cincoDescendientesCentimos
  } else if (n === 4) {
    base = norma.cuatroDescendientesCentimos
  } else {
    base = norma.generalHasta3Centimos
  }
  const tieneDisc65 =
    fn.algunMiembroDiscapacidad65 === true ||
    hijosElegibles.some((d) => d.discapacidad._tag === "Discapacidad65OMas")
  if (tieneDisc65) {
    base += norma.incrementoDiscapacidad65Centimos
  }
  const titulares = BigInt(fn.titularesConDerecho)
  const derecho = dividirMitadArriba(base, titulares)
  return {
    id: norma.id,
    nombre: "Castilla y León · Por familia numerosa (2025)",
    derechoCentimos: Number(derecho),
    provisional: entrada.ejercicioProvisional,
    operacion: `${n} descendientes (${euros(Number(base))} €) / ${titulares} = ${euros(Number(derecho))} €`,
    evidencia: norma.evidencia,
  }
}

const calcularExtremaduraEla = (
  entrada: EntradaDeduccionesAutonomicas
): DeduccionAutonomicaCalculada | null => {
  const norma = EXTREMADURA_ELA_2025
  const ela = entrada.circunstanciasAutonomicas?.diagnosticoEla
  if (
    entrada.residencia !== norma.territorio ||
    entrada.ejercicio !== norma.ejercicio ||
    ela === undefined ||
    !ela.tieneDiagnosticoElegible ||
    ela.titularesConDerecho <= 0
  ) {
    return null
  }
  const titulares = BigInt(ela.titularesConDerecho)
  const derecho = dividirMitadArriba(norma.importeCentimos, titulares)
  return {
    id: norma.id,
    nombre: "Extremadura · Por diagnóstico de ELA (2025)",
    derechoCentimos: Number(derecho),
    provisional: entrada.ejercicioProvisional,
    operacion: `ELA acreditada (${euros(Number(norma.importeCentimos))} €) / ${titulares} = ${euros(Number(derecho))} €`,
    evidencia: norma.evidencia,
  }
}

const calcularGaliciaFamiliaNumerosa = (
  entrada: EntradaDeduccionesAutonomicas
): DeduccionAutonomicaCalculada | null => {
  const norma = GALICIA_FAMILIA_NUMEROSA_2026
  const fn = entrada.circunstanciasAutonomicas?.familiaNumerosa
  if (
    entrada.residencia !== norma.territorio ||
    entrada.ejercicio !== norma.ejercicio ||
    fn === undefined ||
    fn.categoria === "ninguna" ||
    fn.titularesConDerecho <= 0
  ) {
    return null
  }
  const excluidos = new Set(
    entrada.exclusionesMinimos.flatMap((e) =>
      e.familiar === "descendiente" ? [e.indice] : []
    )
  )
  const hijosElegibles = entrada.descendientes.filter(
    (_, i) => !excluidos.has(i)
  )
  const n = hijosElegibles.length
  const baseHasta2 =
    fn.categoria === "especial"
      ? norma.baseEspecialHasta2Centimos
      : norma.baseGeneralHasta2Centimos
  const extra =
    n > 2 ? BigInt(n - 2) * norma.incrementoPorHijoDesde3Centimos : 0n
  let total = baseHasta2 + extra
  const tieneDisc65 =
    fn.algunMiembroDiscapacidad65 === true ||
    hijosElegibles.some((d) => d.discapacidad._tag === "Discapacidad65OMas")
  if (tieneDisc65) {
    total *= 2n
  }
  const titulares = BigInt(fn.titularesConDerecho)
  const derecho = dividirMitadArriba(total, titulares)
  return {
    id: norma.id,
    nombre: "Galicia · Por familia numerosa (2026)",
    derechoCentimos: Number(derecho),
    provisional: entrada.ejercicioProvisional,
    operacion: `categoría ${fn.categoria}, ${n} hijos (${euros(Number(total))} €) / ${titulares} = ${euros(Number(derecho))} €`,
    evidencia: norma.evidencia,
  }
}

const calcularLaRiojaCeliaquia = (
  entrada: EntradaDeduccionesAutonomicas
): DeduccionAutonomicaCalculada | null => {
  const norma = LA_RIOJA_CELIAQUIA_2026
  const cel = entrada.circunstanciasAutonomicas?.enfermedadCeliaca
  if (
    entrada.residencia !== norma.territorio ||
    entrada.ejercicio !== norma.ejercicio ||
    cel === undefined ||
    cel.personasDiagnosticadas <= 0
  ) {
    return null
  }
  const personas = BigInt(cel.personasDiagnosticadas)
  const derecho = personas * norma.importePorPersonaCentimos
  return {
    id: norma.id,
    nombre: "La Rioja · Por enfermedad celiaca (2026)",
    derechoCentimos: Number(derecho),
    provisional: entrada.ejercicioProvisional,
    operacion: `${personas} × ${euros(Number(norma.importePorPersonaCentimos))} € = ${euros(Number(derecho))} €`,
    evidencia: norma.evidencia,
  }
}

export const calcularDeduccionesAutonomicasPorHechos = (
  entrada: EntradaDeduccionesAutonomicas
): ResultadoDeduccionesAutonomicas => {
  const candidatas = [
    calcularCantabriaCuidadoFamiliares(entrada),
    calcularCanariasAlzaPrecios(entrada),
    calcularMadridCuidadoAscendientes(entrada),
    calcularExtremaduraViudedad(entrada),
    calcularCanariasFamiliaNumerosa(entrada),
    calcularCylFamiliaNumerosa(entrada),
    calcularExtremaduraEla(entrada),
    calcularGaliciaFamiliaNumerosa(entrada),
    calcularLaRiojaCeliaquia(entrada),
  ].filter((d): d is DeduccionAutonomicaCalculada => d !== null)

  let derechoTotal = 0n
  for (const d of candidatas) {
    derechoTotal += BigInt(d.derechoCentimos)
  }
  const cuotaIntegra = BigInt(Math.max(0, entrada.cuotaIntegraAutonomicaCentimos))
  const aplicado = derechoTotal < cuotaIntegra ? derechoTotal : cuotaIntegra
  const noAplicado = derechoTotal - aplicado

  return {
    deducciones: candidatas,
    derechoTotalCentimos: Number(derechoTotal),
    aplicadoEnCuotaCentimos: Number(aplicado),
    noAplicadoCentimos: Number(noAplicado),
    provisional: candidatas.some((d) => d.provisional),
  }
}
