/**
 * Grafo de procedencia fiscal (DAG) puro y apto para navegador.
 *
 * Invariante estructural: ninguna cifra fiscal expuesta aparece como un entero
 * desnudo desvinculado de la regla legal (BOE / `lib/procedencia/`) y de las
 * entradas/nodos que la producen. Toda la aritmética monetaria opera en `BigInt`
 * (céntimos exactos).
 */
import type Decimal from "decimal.js"
import { Option } from "effect"

import type { Residencia, Sha256 } from "../../../catalogo/esquema"
import {
  obtenerPasajeLegal,
  referenciaBoeConsolidada,
  type ReferenciaLegalBoe,
} from "../../../procedencia/consulta-pura"
import type { AnioFiscal } from "../../normativa/anio-fiscal"
import {
  EVIDENCIAS_RENDIMIENTO,
  LIMITE_DIFICIL_JUSTIFICACION,
  PORCENTAJE_DIFICIL_JUSTIFICACION,
  RIRPF_A30_2015,
} from "../autonomos/datos-rendimiento"
import type { FechaCivil } from "../autonomos/evidencia"
import { buscarParametro } from "../autonomos/parametro"
import {
  casillasModelo100CierreAnual,
  DEFINICIONES_CASILLAS,
  type IdCasilla,
} from "../cuota-diferencial/casillas-modelo-100"
import {
  correspondenciaAnualModelo100,
  type ConceptoModelo100,
  type EstadoModelo100,
} from "../cuotas/casilla-modelo-100"
import type { LiquidacionAnualUnificada } from "../liquidar-anual-unificada"
import { fechaCivilDevengo } from "../minimos/normativa-minimos"
import { euros, type ReferenciaNormativa } from "../trabajo/traza-normativa"

export type EtapaNodoProcedencia =
  | "trabajo"
  | "actividad"
  | "bases"
  | "minimos"
  | "cuota_general"
  | "cuota_ahorro"
  | "cuota_integra"
  | "deducciones"
  | "cuota_liquida"
  | "cierre_y_pagos"
  | "resultado"

export type IdNodoCore =
  | "trabajo.rendimiento_integro"
  | "trabajo.gastos_deducibles"
  | "trabajo.rendimiento_neto"
  | "trabajo.reduccion_art20"
  | "trabajo.rendimiento_neto_reducido"
  | "actividad.ingresos"
  | "actividad.gastos_deducibles"
  | "actividad.dificil_justificacion"
  | "actividad.rendimiento_neto"
  | "actividad.rendimiento_neto_reducido"
  | "bases.base_imponible_general"
  | "bases.base_imponible_ahorro"
  | "bases.reduccion_prevision_social"
  | "bases.base_liquidable_general"
  | "bases.base_liquidable_general_sometida_gravamen"
  | "bases.base_liquidable_ahorro"
  | "minimos.estatal"
  | "minimos.autonomico"
  | "minimos.en_base_general_estatal"
  | "minimos.en_base_general_autonomico"
  | "minimos.en_base_ahorro_estatal"
  | "minimos.en_base_ahorro_autonomico"
  | "cuota_general.escala_sobre_base_estatal"
  | "cuota_general.escala_sobre_minimo_estatal"
  | "cuota_general.estatal"
  | "cuota_general.escala_sobre_base_autonomica"
  | "cuota_general.escala_sobre_minimo_autonomica"
  | "cuota_general.autonomica"
  | "cuota_ahorro.estatal"
  | "cuota_ahorro.autonomica"
  | "cuota_integra.estatal"
  | "cuota_integra.autonomica"
  | "deducciones.estatal_total"
  | "deducciones.autonomica_total"
  | "cuota_liquida.estatal"
  | "cuota_liquida.autonomica"

export type IdNodoProcedencia = IdNodoCore | `cierre.${IdCasilla}`

export interface EntradaNodo {
  readonly clave: string
  readonly etiqueta: string
  readonly valor: string
  readonly centimos: bigint | null
  readonly origen: "hecho" | "nodo" | "catalogo"
  readonly nodoOrigen: IdNodoProcedencia | null
}

/**
 * Toda cifra fiscal expuesta va indisolublemente unida a su valor exacto en
 * céntimos (`BigInt`), su fórmula operativa, sus entradas y al menos una
 * referencia legal BOE verificable.
 */
export interface CifraFiscalConProcedencia {
  readonly centimos: bigint
  readonly euros: string
  readonly exactoPrevioRedondeo: string | null
  readonly empateMedioCentimo: boolean
  readonly formula: string
  readonly entradas: ReadonlyArray<EntradaNodo>
  readonly procedenciaLegal: readonly [
    ReferenciaLegalBoe,
    ...ReadonlyArray<ReferenciaLegalBoe>,
  ]
}

export type ReglaPropagacionNodo =
  | { readonly _tag: "Hoja" }
  | { readonly _tag: "Identidad"; readonly origen: IdNodoProcedencia }
  | {
      readonly _tag: "Lineal"
      readonly terminos: ReadonlyArray<{
        readonly nodo: IdNodoProcedencia
        readonly signo: 1n | -1n
      }>
      readonly sueloCero: boolean
    }
  | {
      readonly _tag: "MinimoEnBaseGeneral"
      readonly base: IdNodoProcedencia
      readonly minimo: IdNodoProcedencia
    }
  | {
      readonly _tag: "MinimoEnBaseAhorro"
      readonly baseAhorro: IdNodoProcedencia
      readonly minimoTotal: IdNodoProcedencia
      readonly minimoGeneral: IdNodoProcedencia
    }
  | {
      readonly _tag: "ReduccionTrabajoArt20"
      readonly rendimientoNeto: IdNodoProcedencia
    }
  | {
      readonly _tag: "EscalaGeneral"
      readonly gravamen: "estatal" | "autonomico"
      readonly objetivo: "base" | "minimo"
      readonly origen: IdNodoProcedencia
    }
  | {
      readonly _tag: "CuotaGeneralComplemento"
      readonly gravamen: "estatal"
      readonly escalaSobreBase: IdNodoProcedencia
      readonly escalaSobreMinimo: IdNodoProcedencia
    }
  | {
      readonly _tag: "EscalaAhorro"
      readonly gravamen: "estatal" | "autonomico"
      readonly baseAhorro: IdNodoProcedencia
      readonly minimoAhorro: IdNodoProcedencia
    }
  | { readonly _tag: "DerivadaNoLineal" }

export interface NodoProcedencia {
  readonly id: IdNodoProcedencia
  readonly etapa: EtapaNodoProcedencia
  readonly etiqueta: string
  readonly casillaModelo100: string | null
  readonly conceptoModelo100: ConceptoModelo100 | null
  readonly gravamen: "estatal" | "autonomico" | "conjunto"
  readonly cifra: CifraFiscalConProcedencia
  readonly dependencias: ReadonlyArray<IdNodoProcedencia>
  readonly dependientes: ReadonlyArray<IdNodoProcedencia>
  readonly propagacion: ReglaPropagacionNodo
  readonly ordenTopologico: number
}

export interface GrafoProcedencia {
  readonly ejercicio: AnioFiscal
  readonly residencia: Residencia
  readonly estadoModelo100: EstadoModelo100
  readonly catalogoIdentidad: Sha256
  readonly catalogoCorte: string
  /** Nodos ordenados topológicamente de las hojas al resultado final. */
  readonly nodos: ReadonlyArray<NodoProcedencia>
  readonly porId: Readonly<Partial<Record<IdNodoProcedencia, NodoProcedencia>>>
  /** Índice por número oficial de casilla del Modelo 100 del ejercicio. */
  readonly porCasilla: Readonly<Record<string, IdNodoProcedencia>>
  /** Índice por concepto unificado del Modelo 100. */
  readonly porConcepto: Readonly<
    Partial<Record<ConceptoModelo100, IdNodoProcedencia>>
  >
}

// ─── Aritmética exacta BigInt ────────────────────────────────────────────────

export const aBigIntCentimos = (centimos: number): bigint =>
  BigInt(Math.trunc(centimos))

export const decimalEurosACentimosBigInt = (valor: Decimal): bigint => {
  const texto = valor.toFixed(2)
  const negativo = texto.startsWith("-")
  const abs = negativo ? texto.slice(1) : texto
  const [enteros = "0", decimales = "00"] = abs.split(".")
  const magnitud =
    BigInt(enteros) * 100n + BigInt(decimales.padEnd(2, "0").slice(0, 2))
  return negativo ? -magnitud : magnitud
}

export const formatearCentimosBigInt = (centimos: bigint): string => {
  const negativo = centimos < 0n
  const abs = negativo ? -centimos : centimos
  const euros = abs / 100n
  const resto = abs % 100n
  return `${negativo ? "-" : ""}${euros.toString()}.${resto.toString().padStart(2, "0")}`
}

// ─── Referencias BOE ancladas a lib/procedencia/ ─────────────────────────────

const LIRPF_ID = "BOE-A-2006-20764"
const LIRPF_TITULO =
  "Ley 35/2006, de 28 de noviembre, del Impuesto sobre la Renta de las Personas Físicas"
const RIRPF_ID = "BOE-A-2007-6820"
const RIRPF_TITULO =
  "Real Decreto 439/2007, de 30 de marzo, Reglamento del Impuesto sobre la Renta de las Personas Físicas"

/**
 * El pasaje sellado, si su redacción es la que regía en la fecha del devengo
 * (el 31 de diciembre, o el día del fallecimiento); si no, la cita sin
 * sellar del precepto en ese ejercicio.
 *
 * Un pasaje de texto consolidado atestigua la redacción desde su entrada en
 * vigor (`desde`) hasta la fecha en que se selló (`vigenteEn`): fuera de ese
 * tramo la escala o el límite que cita puede ser otro, y la huella no
 * respalda la cifra. Las órdenes del Modelo 100 no llevan `vigenteEn` y se
 * citan como identificación de la casilla.
 *
 * La fecha no basta cuando otra norma desplaza al precepto en un ejercicio
 * (la escala de la DA 31.ª en 2015, el 7 % de la DA 56.ª en 2023): quien cita
 * comprueba además que el motor ha aplicado la regla del pasaje.
 */
export const pasajeSelladoO = (
  devengo: FechaCivil,
  idPasaje: string,
  respaldo: ReferenciaLegalBoe
): ReferenciaLegalBoe => {
  const pasaje = obtenerPasajeLegal(idPasaje)
  if (pasaje === null) return respaldo
  const { desde, hasta, vigenteEn } = pasaje.vigencia
  if (vigenteEn === null) return pasaje
  const rige =
    desde <= devengo &&
    devengo <= vigenteEn &&
    (hasta === null || devengo <= hasta)
  return rige ? pasaje : respaldo
}

/** Los pasajes sellados del art. 63.1 LIRPF y la norma que le dio la redacción que recogen. */
const PASAJES_ESCALA_GENERAL_ESTATAL = [
  { pasaje: "boe-a-2006-20764.a63.1", redaccion: "BOE-A-2014-12327" },
  { pasaje: "boe-a-2006-20764.a63.1.2021", redaccion: "BOE-A-2020-17339" },
] as const

const refLirpf = (
  bloque: string,
  precepto: string,
  ejercicio: AnioFiscal
): ReferenciaLegalBoe =>
  referenciaBoeConsolidada({
    idDocumentoBoe: LIRPF_ID,
    bloque,
    precepto,
    tituloNorma: LIRPF_TITULO,
    vigenteEn: `${ejercicio}-12-31`,
  })

const refRirpf = (
  bloque: string,
  precepto: string,
  ejercicio: AnioFiscal
): ReferenciaLegalBoe =>
  referenciaBoeConsolidada({
    idDocumentoBoe: RIRPF_ID,
    bloque,
    precepto,
    tituloNorma: RIRPF_TITULO,
    desde: "2007-04-01",
    vigenteEn: `${ejercicio}-12-31`,
  })

const refTrabajoABoe = (
  ref: ReferenciaNormativa,
  ejercicio: AnioFiscal
): ReferenciaLegalBoe => ({
  idPasaje: null,
  idDocumentoBoe: ref.norma,
  precepto: ref.cita,
  tituloNorma: ref.norma === RIRPF_ID ? RIRPF_TITULO : LIRPF_TITULO,
  urlOficial:
    ref.verificacion.estado === "verificado_boe"
      ? ref.verificacion.url
      : `https://www.boe.es/buscar/act.php?id=${ref.norma}#${ref.bloque}`,
  vigencia: {
    desde: ref.vigenteDesde,
    hasta: null,
    vigenteEn: `${ejercicio}-12-31`,
  },
  sha256Documento:
    ref.verificacion.estado === "verificado_boe"
      ? ref.verificacion.sha256
      : null,
  literal:
    ref.verificacion.estado === "verificado_boe"
      ? ref.verificacion.literal
      : null,
  facsimil: null,
  ficha: null,
})

const deduplicarReferencias = (
  lista: readonly [ReferenciaLegalBoe, ...ReadonlyArray<ReferenciaLegalBoe>]
): readonly [ReferenciaLegalBoe, ...ReadonlyArray<ReferenciaLegalBoe>] => {
  const vistos = new Set<string>()
  const resultado: Array<ReferenciaLegalBoe> = []
  for (const ref of lista) {
    const clave = `${ref.idPasaje ?? ""}|${ref.idDocumentoBoe}|${ref.precepto}|${ref.urlOficial}`
    if (!vistos.has(clave)) {
      vistos.add(clave)
      resultado.push(ref)
    }
  }
  return [resultado[0]!, ...resultado.slice(1)]
}

const entradaHecho = (
  clave: string,
  etiqueta: string,
  valor: string,
  centimos: bigint | null = null
): EntradaNodo => ({
  clave,
  etiqueta,
  valor,
  centimos,
  origen: "hecho",
  nodoOrigen: null,
})

const entradaCatalogo = (
  clave: string,
  etiqueta: string,
  valor: string,
  centimos: bigint | null = null
): EntradaNodo => ({
  clave,
  etiqueta,
  valor,
  centimos,
  origen: "catalogo",
  nodoOrigen: null,
})

const entradaDeNodo = (
  clave: string,
  nodo: NodoSinTopologia
): EntradaNodo => ({
  clave,
  etiqueta: nodo.etiqueta,
  valor: `${formatearCentimosBigInt(nodo.cifra.centimos)} EUR`,
  centimos: nodo.cifra.centimos,
  origen: "nodo",
  nodoOrigen: nodo.id,
})

interface NodoSinTopologia {
  readonly id: IdNodoProcedencia
  readonly etapa: EtapaNodoProcedencia
  readonly etiqueta: string
  readonly casillaModelo100: string | null
  readonly conceptoModelo100: ConceptoModelo100 | null
  readonly gravamen: "estatal" | "autonomico" | "conjunto"
  readonly cifra: CifraFiscalConProcedencia
  readonly dependencias: ReadonlyArray<IdNodoProcedencia>
  readonly propagacion: ReglaPropagacionNodo
}

const construirCifra = (datos: {
  readonly centimos: bigint
  readonly exactoPrevioRedondeo?: string | null
  readonly empateMedioCentimo?: boolean
  readonly formula: string
  readonly entradas: ReadonlyArray<EntradaNodo>
  readonly procedenciaLegal: readonly [
    ReferenciaLegalBoe,
    ...ReadonlyArray<ReferenciaLegalBoe>,
  ]
}): CifraFiscalConProcedencia => ({
  centimos: datos.centimos,
  euros: formatearCentimosBigInt(datos.centimos),
  exactoPrevioRedondeo: datos.exactoPrevioRedondeo ?? null,
  empateMedioCentimo: datos.empateMedioCentimo ?? false,
  formula: datos.formula,
  entradas: datos.entradas,
  procedenciaLegal: deduplicarReferencias(datos.procedenciaLegal),
})

/**
 * Construye el grafo de procedencia completo y acíclico de una liquidación
 * anual unificada, en orden topológico determinista.
 */
export const construirGrafoProcedencia = (
  liquidacion: LiquidacionAnualUnificada
): GrafoProcedencia => {
  const { ejercicio, residencia, corte1, corte2, cierre } = liquidacion
  const devengo = fechaCivilDevengo(ejercicio, corte1.hechos.devengo)
  const corr = correspondenciaAnualModelo100(ejercicio)
  const casillaDe = (concepto: ConceptoModelo100): string | null =>
    corr.casillas[concepto] ?? null

  const refOrdenModelo = (): ReferenciaLegalBoe | null =>
    corr.orden === null
      ? null
      : {
          idPasaje: null,
          idDocumentoBoe: corr.orden.idBoe,
          precepto: `${corr.orden.orden} · Modelo 100 (${ejercicio})`,
          tituloNorma: corr.orden.orden,
          urlOficial: `https://www.boe.es/buscar/doc.php?id=${corr.orden.idBoe}`,
          vigencia: {
            desde: `${ejercicio}-01-01`,
            hasta: `${ejercicio}-12-31`,
            vigenteEn: `${ejercicio}-12-31`,
          },
          sha256Documento: corr.sha256PdfBoe,
          literal: null,
          facsimil: null,
          ficha: null,
        }

  const conOrden = (
    principal: ReferenciaLegalBoe,
    ...adicionales: ReadonlyArray<ReferenciaLegalBoe>
  ): readonly [ReferenciaLegalBoe, ...ReadonlyArray<ReferenciaLegalBoe>] => {
    const orden = refOrdenModelo()
    return orden === null
      ? [principal, ...adicionales]
      : [principal, ...adicionales, orden]
  }

  const mapa = new Map<IdNodoProcedencia, NodoSinTopologia>()
  const registrar = (nodo: NodoSinTopologia): NodoSinTopologia => {
    mapa.set(nodo.id, nodo)
    return nodo
  }
  const obtener = (id: IdNodoProcedencia): NodoSinTopologia => {
    const n = mapa.get(id)
    if (n === undefined) {
      throw new RangeError(`Nodo de procedencia inexistente en construcción: ${id}`)
    }
    return n
  }

  // 1. Trabajo (si existe)
  const depsBaseGeneral: Array<{
    readonly nodo: IdNodoProcedencia
    readonly signo: 1n | -1n
  }> = []

  if (corte1.trabajo !== null && corte1.hechos.trabajo !== null) {
    const t = corte1.trabajo
    const ht = corte1.hechos.trabajo

    const nIntegro = registrar({
      id: "trabajo.rendimiento_integro",
      etapa: "trabajo",
      etiqueta: "Rendimiento íntegro del trabajo",
      casillaModelo100: null,
      conceptoModelo100: null,
      gravamen: "conjunto",
      dependencias: [],
      propagacion: { _tag: "Hoja" },
      cifra: construirCifra({
        centimos: aBigIntCentimos(t.integro.centimos),
        formula: "Rendimiento íntegro del trabajo declarado (art. 17 LIRPF)",
        entradas: [
          entradaHecho(
            "trabajo.rendimientoIntegroCentimos",
            "Rendimiento íntegro declarado",
            `${formatearCentimosBigInt(aBigIntCentimos(ht.rendimientoIntegroCentimos))} EUR`,
            aBigIntCentimos(ht.rendimientoIntegroCentimos)
          ),
        ],
        procedenciaLegal: [refLirpf("a17", "LIRPF, art. 17", ejercicio)],
      }),
    })

    const gastosCentimos =
      aBigIntCentimos(t.gastos.cotizacionesSeguridadSocial.centimos) +
      aBigIntCentimos(t.gastos.derechosPasivos.centimos) +
      aBigIntCentimos(t.gastos.colegiosHuerfanos.centimos) +
      aBigIntCentimos(t.gastos.cuotasSindicales.centimos) +
      aBigIntCentimos(t.gastos.colegioProfesional.centimos) +
      aBigIntCentimos(t.gastos.defensaJuridica.centimos) +
      aBigIntCentimos(t.gastos.otrosGastos.centimos)

    const entradasGastos: Array<EntradaNodo> = []
    const refsGastos: Array<ReferenciaLegalBoe> = []
    const agregarPartidaGasto = (
      clave: string,
      etiqueta: string,
      centimos: bigint,
      referencias: ReadonlyArray<ReferenciaNormativa>
    ) => {
      if (centimos <= 0n) return
      entradasGastos.push(
        entradaHecho(
          clave,
          etiqueta,
          `${formatearCentimosBigInt(centimos)} EUR`,
          centimos
        )
      )
      for (const r of referencias) {
        refsGastos.push(refTrabajoABoe(r, ejercicio))
      }
    }

    agregarPartidaGasto(
      "trabajo.gastos.cotizacionesSeguridadSocialCentimos",
      "Cotizaciones Seguridad Social (art. 19.2.a)",
      aBigIntCentimos(t.gastos.cotizacionesSeguridadSocial.centimos),
      t.gastos.cotizacionesSeguridadSocial.referencias
    )
    agregarPartidaGasto(
      "trabajo.gastos.derechosPasivosCentimos",
      "Detracciones por derechos pasivos (art. 19.2.b)",
      aBigIntCentimos(t.gastos.derechosPasivos.centimos),
      t.gastos.derechosPasivos.referencias
    )
    agregarPartidaGasto(
      "trabajo.gastos.colegiosHuerfanosCentimos",
      "Cotizaciones a colegios de huérfanos o similares (art. 19.2.c)",
      aBigIntCentimos(t.gastos.colegiosHuerfanos.centimos),
      t.gastos.colegiosHuerfanos.referencias
    )
    agregarPartidaGasto(
      "trabajo.gastos.cuotasSindicalesCentimos",
      "Cuotas sindicales (art. 19.2.d)",
      aBigIntCentimos(t.gastos.cuotasSindicales.centimos),
      t.gastos.cuotasSindicales.referencias
    )
    agregarPartidaGasto(
      "trabajo.gastos.colegioProfesionalObligatorioCentimos",
      "Cuotas de colegio profesional obligatorio (art. 19.2.d y art. 10 RIRPF)",
      aBigIntCentimos(t.gastos.colegioProfesional.centimos),
      t.gastos.colegioProfesional.referencias
    )
    agregarPartidaGasto(
      "trabajo.gastos.defensaJuridicaCentimos",
      "Gastos de defensa jurídica (art. 19.2.e)",
      aBigIntCentimos(t.gastos.defensaJuridica.centimos),
      t.gastos.defensaJuridica.referencias
    )

    const otrosTotal = aBigIntCentimos(t.gastos.otrosGastos.centimos)
    if (otrosTotal > 0n) {
      const { desglose } = t.gastos.otrosGastos
      switch (desglose._tag) {
        case "SinLetraF":
          break
        case "Desglosado": {
          const generalAplicado = aBigIntCentimos(desglose.generalCentimos)
          const movilidadAplicada = aBigIntCentimos(desglose.movilidadCentimos)
          const discapacidadAplicada = aBigIntCentimos(
            desglose.discapacidadCentimos
          )
          const { topes } = desglose
          if (generalAplicado > 0n) {
            const etiquetaGeneral =
              desglose.generalCentimos < topes.generalBrutoCentimos
                ? `Otros gastos deducibles generales limitados al rendimiento previo (art. 19.2.f, párrafo cuarto: mín(${euros(topes.generalBrutoCentimos)}, ${euros(topes.topeRendimientoPrevioCentimos)}))`
                : "Otros gastos deducibles generales (art. 19.2.f)"
            entradasGastos.push(
              entradaCatalogo(
                "trabajo.gastos.otrosGastosArt19_2f",
                etiquetaGeneral,
                `${formatearCentimosBigInt(generalAplicado)} EUR`,
                generalAplicado
              )
            )
          }
          if (movilidadAplicada > 0n) {
            const etiquetaMovilidad =
              topes.atribucionPorTrabajo !== null
                ? `Incremento por movilidad geográfica (art. 19.2.f, párrafo segundo; art. 11.2 RIRPF: mín(${euros(topes.movilidadBrutaCentimos)}, ${euros(topes.atribucionPorTrabajo.limiteMovilidadCentimos)}))`
                : "Incremento por movilidad geográfica (art. 19.2.f, párrafo segundo)"
            entradasGastos.push(
              entradaCatalogo(
                "trabajo.gastos.movilidadGeografica",
                etiquetaMovilidad,
                `${formatearCentimosBigInt(movilidadAplicada)} EUR`,
                movilidadAplicada
              )
            )
          }
          if (discapacidadAplicada > 0n) {
            const etiquetaDiscapacidad =
              topes.atribucionPorTrabajo !== null
                ? `Incremento por trabajador activo con discapacidad (art. 19.2.f, párrafo tercero; art. 11.2 RIRPF: mín(${euros(topes.discapacidadBrutaCentimos)}, ${euros(topes.atribucionPorTrabajo.limiteDiscapacidadCentimos)}))`
                : "Incremento por trabajador activo con discapacidad (art. 19.2.f, párrafo tercero)"
            entradasGastos.push(
              entradaCatalogo(
                "trabajo.gastos.discapacidadTrabajadorActivo",
                etiquetaDiscapacidad,
                `${formatearCentimosBigInt(discapacidadAplicada)} EUR`,
                discapacidadAplicada
              )
            )
          }
          break
        }
        case "GeneralEIncrementosConjuntos": {
          const generalAplicado = aBigIntCentimos(desglose.generalCentimos)
          const incrementosConjuntos = aBigIntCentimos(
            desglose.incrementosConjuntosCentimos
          )
          if (generalAplicado > 0n) {
            entradasGastos.push(
              entradaCatalogo(
                "trabajo.gastos.otrosGastosArt19_2f",
                "Otros gastos deducibles generales (art. 19.2.f)",
                `${formatearCentimosBigInt(generalAplicado)} EUR`,
                generalAplicado
              )
            )
          }
          if (incrementosConjuntos > 0n) {
            entradasGastos.push(
              entradaCatalogo(
                "trabajo.gastos.incrementosArt19_2fConjuntos",
                `Incrementos de movilidad y discapacidad limitados conjuntamente (art. 19.2.f y art. 11.2 RIRPF: ${desglose.operacionIncrementos})`,
                `${formatearCentimosBigInt(incrementosConjuntos)} EUR`,
                incrementosConjuntos
              )
            )
          }
          break
        }
        case "ConjuntoLimitadoPorRendimientoPrevio": {
          const totalLimitado = aBigIntCentimos(desglose.totalCentimos)
          if (totalLimitado > 0n) {
            entradasGastos.push(
              entradaCatalogo(
                "trabajo.gastos.otrosGastosArt19_2fLimitados",
                `Otros gastos deducibles e incrementos limitados al rendimiento previo (art. 19.2.f, párrafo cuarto: ${t.gastos.otrosGastos.operacion})`,
                `${formatearCentimosBigInt(totalLimitado)} EUR`,
                totalLimitado
              )
            )
          }
          break
        }
      }
      refsGastos.push(
        pasajeSelladoO(
          devengo,
          "boe-a-2006-20764.a19.2f",
          refLirpf("a19", "LIRPF, art. 19.2.f", ejercicio)
        )
      )
      for (const r of t.gastos.otrosGastos.referencias) {
        refsGastos.push(refTrabajoABoe(r, ejercicio))
      }
    }

    if (entradasGastos.length === 0) {
      entradasGastos.push(
        entradaHecho(
          "trabajo.gastos.sinGastos",
          "Sin gastos deducibles del trabajo",
          "0.00 EUR",
          0n
        )
      )
    }
    const procedenciaGastos: readonly [
      ReferenciaLegalBoe,
      ...ReadonlyArray<ReferenciaLegalBoe>,
    ] =
      refsGastos.length > 0
        ? [refsGastos[0]!, ...refsGastos.slice(1)]
        : [refLirpf("a19", "LIRPF, art. 19.2", ejercicio)]

    const nGastos = registrar({
      id: "trabajo.gastos_deducibles",
      etapa: "trabajo",
      etiqueta: "Gastos deducibles del trabajo (art. 19.2 LIRPF)",
      casillaModelo100: null,
      conceptoModelo100: null,
      gravamen: "conjunto",
      dependencias: [],
      propagacion: { _tag: "Hoja" },
      cifra: construirCifra({
        centimos: gastosCentimos,
        formula: `Suma de gastos deducibles del art. 19.2.a–f) LIRPF: ${entradasGastos.map((e) => `${e.etiqueta} (${e.valor})`).join(" + ")}`,
        entradas: entradasGastos,
        procedenciaLegal: procedenciaGastos,
      }),
    })

    const nNeto = registrar({
      id: "trabajo.rendimiento_neto",
      etapa: "trabajo",
      etiqueta: "Rendimiento neto del trabajo",
      casillaModelo100: null,
      conceptoModelo100: null,
      gravamen: "conjunto",
      dependencias: [nIntegro.id, nGastos.id],
      propagacion: {
        _tag: "Lineal",
        terminos: [
          { nodo: nIntegro.id, signo: 1n },
          { nodo: nGastos.id, signo: -1n },
        ],
        sueloCero: false,
      },
      cifra: construirCifra({
        centimos: aBigIntCentimos(t.rendimientoNeto.centimos),
        formula: t.rendimientoNeto.operacion,
        entradas: [
          entradaDeNodo("integro", nIntegro),
          entradaDeNodo("gastos", nGastos),
        ],
        procedenciaLegal: [
          pasajeSelladoO(
            devengo,
            "boe-a-2006-20764.a19.2f",
            refLirpf("a19", "LIRPF, art. 19", ejercicio)
          ),
        ],
      }),
    })

    const nReduccion = registrar({
      id: "trabajo.reduccion_art20",
      etapa: "trabajo",
      etiqueta: "Reducción por obtención de rendimientos del trabajo (art. 20 LIRPF)",
      casillaModelo100: null,
      conceptoModelo100: null,
      gravamen: "conjunto",
      dependencias: [nNeto.id],
      propagacion: {
        _tag: "ReduccionTrabajoArt20",
        rendimientoNeto: nNeto.id,
      },
      cifra: construirCifra({
        centimos: aBigIntCentimos(t.reduccion.aplicada.centimos),
        exactoPrevioRedondeo: t.reduccion.cuantia.exacto.toFixed(),
        empateMedioCentimo: t.reduccion.cuantia.empateMedioCentimo,
        formula: t.reduccion.aplicada.operacion,
        entradas: [
          entradaDeNodo("rendimientoNeto", nNeto),
          entradaCatalogo(
            "catalogo.trabajo",
            "Catálogo normativo K",
            `${corte1.catalogo.identidad.slice(0, 12)} (${corte1.catalogo.corte})`
          ),
        ],
        procedenciaLegal: [
          pasajeSelladoO(
            devengo,
            "boe-a-2006-20764.a20.umbral",
            refLirpf("a20", "LIRPF, art. 20", ejercicio)
          ),
        ],
      }),
    })

    const nNetoReducido = registrar({
      id: "trabajo.rendimiento_neto_reducido",
      etapa: "trabajo",
      etiqueta: "Rendimiento neto reducido del trabajo",
      casillaModelo100: null,
      conceptoModelo100: null,
      gravamen: "conjunto",
      dependencias: [nNeto.id, nReduccion.id],
      propagacion: {
        _tag: "Lineal",
        terminos: [
          { nodo: nNeto.id, signo: 1n },
          { nodo: nReduccion.id, signo: -1n },
        ],
        sueloCero: false,
      },
      cifra: construirCifra({
        centimos: aBigIntCentimos(t.rendimientoNetoReducido.centimos),
        formula: t.rendimientoNetoReducido.operacion,
        entradas: [
          entradaDeNodo("rendimientoNeto", nNeto),
          entradaDeNodo("reduccionArt20", nReduccion),
        ],
        procedenciaLegal: [
          pasajeSelladoO(
            devengo,
            "boe-a-2006-20764.a20.umbral",
            refLirpf("a20", "LIRPF, art. 20", ejercicio)
          ),
        ],
      }),
    })

    depsBaseGeneral.push({ nodo: nNetoReducido.id, signo: 1n })
  }

  // 2. Actividad económica (Corte 2, si existe)
  if (corte2 !== null) {
    const act = corte2.actividad
    const nIng = registrar({
      id: "actividad.ingresos",
      etapa: "actividad",
      etiqueta: "Ingresos íntegros de actividad económica",
      casillaModelo100: null,
      conceptoModelo100: null,
      gravamen: "conjunto",
      dependencias: [],
      propagacion: { _tag: "Hoja" },
      cifra: construirCifra({
        centimos: aBigIntCentimos(act.ingresosCentimos),
        formula: "Ingresos computables de la actividad económica (arts. 27 y 28 LIRPF)",
        entradas: [
          entradaHecho(
            "actividad.ingresosCentimos",
            "Ingresos declarados de la actividad",
            `${formatearCentimosBigInt(aBigIntCentimos(act.ingresosCentimos))} EUR`,
            aBigIntCentimos(act.ingresosCentimos)
          ),
        ],
        procedenciaLegal: [refLirpf("a28", "LIRPF, arts. 27 y 28", ejercicio)],
      }),
    })

    const nGast = registrar({
      id: "actividad.gastos_deducibles",
      etapa: "actividad",
      etiqueta: "Gastos deducibles de actividad económica (incl. RETA)",
      casillaModelo100: null,
      conceptoModelo100: null,
      gravamen: "conjunto",
      dependencias: [],
      propagacion: { _tag: "Hoja" },
      cifra: construirCifra({
        centimos: aBigIntCentimos(act.gastosDeduciblesCentimos),
        formula: "Gastos fiscalmente deducibles más cuotas RETA pagadas (art. 28.1 LIRPF)",
        entradas: [
          entradaHecho(
            "actividad.gastosDeduciblesCentimos",
            "Gastos deducibles actividad",
            `${formatearCentimosBigInt(aBigIntCentimos(act.gastosDeduciblesCentimos))} EUR`,
            aBigIntCentimos(act.gastosDeduciblesCentimos)
          ),
          entradaHecho(
            "actividad.cuotasRetaCentimos",
            "Cuotas RETA pagadas",
            `${formatearCentimosBigInt(aBigIntCentimos(act.cuotasRetaCentimos))} EUR`,
            aBigIntCentimos(act.cuotasRetaCentimos)
          ),
        ],
        procedenciaLegal: [refLirpf("a28", "LIRPF, art. 28.1", ejercicio)],
      }),
    })

    // El porcentaje y el límite son los del ejercicio. El pasaje sellado del
    // art. 30.2.ª RIRPF fija el 5 %: sólo acompaña a la cifra si el motor lo
    // ha leído de él (en 2023 es el 7 % de la disposición adicional 56.ª LIRPF).
    const porcentajeDificil = Option.getOrNull(
      buscarParametro(PORCENTAJE_DIFICIL_JUSTIFICACION, ejercicio)
    )
    const limiteDificil = Option.getOrNull(
      buscarParametro(LIMITE_DIFICIL_JUSTIFICACION, ejercicio)
    )
    const leidoDelArt30 =
      porcentajeDificil !== null &&
      porcentajeDificil.lecturas.every(
        (lectura) => lectura.evidencia === RIRPF_A30_2015.id
      )
    const refArt30 = refRirpf("a30", "RIRPF, art. 30.2.ª", ejercicio)
    // Lo que el porcentaje toma de la LIRPF se cita con su disposición.
    const refsLirpfDelPorcentaje = (porcentajeDificil?.lecturas ?? []).flatMap(
      (lectura) => {
        const evidencia = EVIDENCIAS_RENDIMIENTO.find(
          (e) => e.id === lectura.evidencia
        )
        return evidencia !== undefined &&
          evidencia.localizador.norma === LIRPF_ID
          ? [refLirpf(evidencia.localizador.bloque, evidencia.cita, ejercicio)]
          : []
      }
    )
    const refsDificilJustificacion = leidoDelArt30
      ? ([pasajeSelladoO(devengo, "boe-a-2007-6820.a30.2", refArt30)] as const)
      : ([refArt30, ...refsLirpfDelPorcentaje] as const)
    const formulaDificil = `${porcentajeDificil?.valor ?? "5"} % sobre rendimiento neto previo en directa simplificada${
      limiteDificil === null
        ? ""
        : ` (tope ${Number(limiteDificil.valor).toLocaleString("es-ES", { useGrouping: "always" })} €)`
    }`

    const nDif = registrar({
      id: "actividad.dificil_justificacion",
      etapa: "actividad",
      etiqueta: "Gastos de difícil justificación (art. 30.2.ª RIRPF)",
      casillaModelo100: null,
      conceptoModelo100: null,
      gravamen: "conjunto",
      dependencias: [nIng.id, nGast.id],
      propagacion: { _tag: "DerivadaNoLineal" },
      cifra: construirCifra({
        centimos: aBigIntCentimos(act.dificilJustificacionCentimos),
        formula: formulaDificil,
        entradas: [
          entradaDeNodo("ingresos", nIng),
          entradaDeNodo("gastosDeducibles", nGast),
        ],
        procedenciaLegal: refsDificilJustificacion,
      }),
    })

    const nRnAct = registrar({
      id: "actividad.rendimiento_neto",
      etapa: "actividad",
      etiqueta: "Rendimiento neto de actividad económica",
      casillaModelo100: null,
      conceptoModelo100: null,
      gravamen: "conjunto",
      dependencias: [nIng.id, nGast.id, nDif.id],
      propagacion: {
        _tag: "Lineal",
        terminos: [
          { nodo: nIng.id, signo: 1n },
          { nodo: nGast.id, signo: -1n },
          { nodo: nDif.id, signo: -1n },
        ],
        sueloCero: false,
      },
      cifra: construirCifra({
        centimos: aBigIntCentimos(act.rendimientoNetoCentimos),
        formula: "ingresos − gastos deducibles − gastos de difícil justificación",
        entradas: [
          entradaDeNodo("ingresos", nIng),
          entradaDeNodo("gastosDeducibles", nGast),
          entradaDeNodo("dificilJustificacion", nDif),
        ],
        procedenciaLegal: refsDificilJustificacion,
      }),
    })

    const nRnRedAct = registrar({
      id: "actividad.rendimiento_neto_reducido",
      etapa: "actividad",
      etiqueta: "Rendimiento neto reducido de actividad económica",
      casillaModelo100: null,
      conceptoModelo100: null,
      gravamen: "conjunto",
      dependencias: [nRnAct.id],
      propagacion: { _tag: "DerivadaNoLineal" },
      cifra: construirCifra({
        centimos: aBigIntCentimos(act.rendimientoNetoReducidoCentimos),
        formula: "Rendimiento neto de la actividad menos reducciones del art. 32 LIRPF",
        entradas: [
          entradaDeNodo("rendimientoNeto", nRnAct),
          entradaHecho(
            "actividad.reducciones",
            "Reducciones art. 32 aplicadas",
            `${formatearCentimosBigInt(
              aBigIntCentimos(
                act.reduccionesCentimos.irregulares +
                  act.reduccionesCentimos.dependiente +
                  act.reduccionesCentimos.rentasBajas +
                  act.reduccionesCentimos.inicioActividad
              )
            )} EUR`
          ),
        ],
        procedenciaLegal: [refLirpf("a32", "LIRPF, art. 32", ejercicio)],
      }),
    })

    depsBaseGeneral.push({ nodo: nRnRedAct.id, signo: 1n })
  }

  // 3. Bases imponibles y liquidables
  const bigCentimos = aBigIntCentimos(corte1.bases.baseImponibleGeneral)
  const sumaNodosBaseGeneral = depsBaseGeneral.reduce(
    (acc, t) => acc + t.signo * obtener(t.nodo).cifra.centimos,
    0n
  )
  const otrasRentasGeneralesCentimos = bigCentimos - sumaNodosBaseGeneral

  const nBig = registrar({
    id: "bases.base_imponible_general",
    etapa: "bases",
    etiqueta: "Base imponible general",
    casillaModelo100: casillaDe("base_imponible_general"),
    conceptoModelo100: "base_imponible_general",
    gravamen: "conjunto",
    dependencias: depsBaseGeneral.map((d) => d.nodo),
    propagacion:
      depsBaseGeneral.length > 0 && otrasRentasGeneralesCentimos === 0n
        ? { _tag: "Lineal", terminos: depsBaseGeneral, sueloCero: false }
        : depsBaseGeneral.length > 0
          ? { _tag: "Lineal", terminos: depsBaseGeneral, sueloCero: false }
          : { _tag: "Hoja" },
    cifra: construirCifra({
      centimos: bigCentimos,
      formula:
        "Integración y compensación de rendimientos e imputaciones de renta general (arts. 45 y 48 LIRPF)",
      entradas: [
        ...depsBaseGeneral.map((d) =>
          entradaDeNodo(d.nodo, obtener(d.nodo))
        ),
        ...(otrasRentasGeneralesCentimos !== 0n || depsBaseGeneral.length === 0
          ? [
              entradaHecho(
                "bases.otrasRentasGenerales",
                "Otras rentas e imputaciones en base general",
                `${formatearCentimosBigInt(otrasRentasGeneralesCentimos)} EUR`,
                otrasRentasGeneralesCentimos
              ),
            ]
          : []),
      ],
      procedenciaLegal: conOrden(
        refLirpf("a45", "LIRPF, arts. 45 y 48", ejercicio)
      ),
    }),
  })

  const biaCentimos = aBigIntCentimos(corte1.bases.baseImponibleAhorro)
  const nBia = registrar({
    id: "bases.base_imponible_ahorro",
    etapa: "bases",
    etiqueta: "Base imponible del ahorro",
    casillaModelo100: casillaDe("base_imponible_ahorro"),
    conceptoModelo100: "base_imponible_ahorro",
    gravamen: "conjunto",
    dependencias: [],
    propagacion: { _tag: "Hoja" },
    cifra: construirCifra({
      centimos: biaCentimos,
      formula:
        "Integración y compensación de rentas del ahorro (arts. 46 y 49 LIRPF)",
      entradas: [
        entradaHecho(
          "bases.rentasAhorro",
          "Rendimientos de capital mobiliario y transmisiones del ahorro",
          `${formatearCentimosBigInt(biaCentimos)} EUR`,
          biaCentimos
        ),
      ],
      procedenciaLegal: conOrden(
        refLirpf("a46", "LIRPF, arts. 46 y 49", ejercicio)
      ),
    }),
  })

  const blgCentimos = aBigIntCentimos(corte1.bases.baseLiquidableGeneral)
  const redPrevisionCentimos = bigCentimos - blgCentimos
  const nRedPrevision = registrar({
    id: "bases.reduccion_prevision_social",
    etapa: "bases",
    etiqueta: "Reducciones de la base imponible general (previsión social, art. 51-52 LIRPF)",
    casillaModelo100: null,
    conceptoModelo100: null,
    gravamen: "conjunto",
    dependencias: [nBig.id],
    propagacion: { _tag: "DerivadaNoLineal" },
    cifra: construirCifra({
      centimos: redPrevisionCentimos,
      formula:
        "Reducción aplicada por aportaciones a sistemas de previsión social (menor entre 30 % de rendimientos netos del trabajo/actividades y límite legal)",
      entradas: [
        entradaDeNodo("baseImponibleGeneral", nBig),
        entradaHecho(
          "hechos.aportacionesPrevisionSocialCentimos",
          "Aportaciones declaradas a previsión social",
          `${formatearCentimosBigInt(aBigIntCentimos(corte1.hechos.aportacionesPrevisionSocialCentimos))} EUR`,
          aBigIntCentimos(corte1.hechos.aportacionesPrevisionSocialCentimos)
        ),
      ],
      procedenciaLegal: [
        pasajeSelladoO(
          devengo,
          "boe-a-2006-20764.a52.1b",
          refLirpf("a52", "LIRPF, arts. 51 y 52", ejercicio)
        ),
      ],
    }),
  })

  const nBlg = registrar({
    id: "bases.base_liquidable_general",
    etapa: "bases",
    etiqueta: "Base liquidable general",
    casillaModelo100: casillaDe("base_liquidable_general"),
    conceptoModelo100: "base_liquidable_general",
    gravamen: "conjunto",
    dependencias: [nBig.id, nRedPrevision.id],
    propagacion: {
      _tag: "Lineal",
      terminos: [
        { nodo: nBig.id, signo: 1n },
        { nodo: nRedPrevision.id, signo: -1n },
      ],
      sueloCero: false,
    },
    cifra: construirCifra({
      centimos: blgCentimos,
      formula: "Base imponible general − reducciones de la base imponible (art. 50.1 LIRPF)",
      entradas: [
        entradaDeNodo("baseImponibleGeneral", nBig),
        entradaDeNodo("reduccionPrevisionSocial", nRedPrevision),
      ],
      procedenciaLegal: conOrden(
        pasajeSelladoO(
          devengo,
          "boe-a-2006-20764.a52.1b",
          refLirpf("a50", "LIRPF, art. 50", ejercicio)
        )
      ),
    }),
  })

  const blgSometidaCentimos = aBigIntCentimos(
    corte1.cuotaGeneral.baseLiquidableGeneral.centimos
  )
  const nBlgSometida = registrar({
    id: "bases.base_liquidable_general_sometida_gravamen",
    etapa: "bases",
    etiqueta: "Base liquidable general sometida a gravamen",
    casillaModelo100:
      corte1.cuotaGeneral.baseLiquidableGeneral.casilla ??
      casillaDe("base_liquidable_general_sometida_gravamen"),
    conceptoModelo100: "base_liquidable_general_sometida_gravamen",
    gravamen: "conjunto",
    dependencias: [nBlg.id],
    propagacion: { _tag: "Identidad", origen: nBlg.id },
    cifra: construirCifra({
      centimos: blgSometidaCentimos,
      formula:
        "Base liquidable general tras compensación de bases liquidables generales negativas pendientes (art. 50.3 LIRPF)",
      entradas: [entradaDeNodo("baseLiquidableGeneral", nBlg)],
      procedenciaLegal: conOrden(refLirpf("a50", "LIRPF, art. 50.3", ejercicio)),
    }),
  })

  const blaCentimos = aBigIntCentimos(
    corte1.cuotasAhorro.baseLiquidableAhorro.centimos
  )
  const nBla = registrar({
    id: "bases.base_liquidable_ahorro",
    etapa: "bases",
    etiqueta: "Base liquidable del ahorro",
    casillaModelo100:
      corte1.cuotasAhorro.baseLiquidableAhorro.casilla ??
      casillaDe("base_liquidable_ahorro"),
    conceptoModelo100: "base_liquidable_ahorro",
    gravamen: "conjunto",
    dependencias: [nBia.id],
    propagacion: { _tag: "Identidad", origen: nBia.id },
    cifra: construirCifra({
      centimos: blaCentimos,
      formula: "Base imponible del ahorro menos remanente de reducciones (art. 50.2 LIRPF)",
      entradas: [entradaDeNodo("baseImponibleAhorro", nBia)],
      procedenciaLegal: conOrden(refLirpf("a50", "LIRPF, art. 50.2", ejercicio)),
    }),
  })

  // 4. Mínimos personales y familiares
  const entradasMinimosComunes: ReadonlyArray<EntradaNodo> = [
    entradaHecho(
      "contribuyente.edad",
      "Edad del contribuyente",
      `${corte1.hechos.contribuyente.edad} años`
    ),
    entradaHecho(
      "contribuyente.discapacidad",
      "Discapacidad del contribuyente",
      corte1.hechos.contribuyente.discapacidad._tag
    ),
    entradaHecho(
      "familia.descendientes",
      "Descendientes declarados",
      `${corte1.hechos.descendientes.length}`
    ),
    entradaHecho(
      "familia.ascendientes",
      "Ascendientes declarados",
      `${corte1.hechos.ascendientes.length}`
    ),
  ]

  const nMinEst = registrar({
    id: "minimos.estatal",
    etapa: "minimos",
    etiqueta: "Mínimo personal y familiar estatal",
    casillaModelo100:
      corte1.cuotaGeneral.estatal.minimo.casilla ?? casillaDe("minimo_estatal"),
    conceptoModelo100: "minimo_estatal",
    gravamen: "estatal",
    dependencias: [],
    propagacion: { _tag: "Hoja" },
    cifra: construirCifra({
      centimos: aBigIntCentimos(corte1.minimos.estatal.total.centimos),
      exactoPrevioRedondeo: corte1.minimos.estatal.total.exacto.toFixed(),
      empateMedioCentimo: corte1.minimos.estatal.total.empateMedioCentimo,
      formula: corte1.minimos.estatal.total.operacion,
      entradas: [
        ...entradasMinimosComunes,
        entradaCatalogo(
          "minimos.estatal.aplicacion",
          "Cuantías estatales catálogo K",
          corte1.minimos.estatal.cuantias.aplicacion
        ),
      ],
      procedenciaLegal: conOrden(
        pasajeSelladoO(
          devengo,
          "boe-a-2006-20764.a57.1",
          refLirpf("a57", "LIRPF, arts. 56 a 61", ejercicio)
        )
      ),
    }),
  })

  const nMinAut = registrar({
    id: "minimos.autonomico",
    etapa: "minimos",
    etiqueta: "Mínimo personal y familiar autonómico",
    casillaModelo100:
      corte1.cuotaGeneral.autonomico.minimo.casilla ??
      casillaDe("minimo_autonomico"),
    conceptoModelo100: "minimo_autonomico",
    gravamen: "autonomico",
    dependencias: [],
    propagacion: { _tag: "Hoja" },
    cifra: construirCifra({
      centimos: aBigIntCentimos(corte1.minimos.autonomico.total.centimos),
      exactoPrevioRedondeo: corte1.minimos.autonomico.total.exacto.toFixed(),
      empateMedioCentimo: corte1.minimos.autonomico.total.empateMedioCentimo,
      formula: corte1.minimos.autonomico.total.operacion,
      entradas: [
        ...entradasMinimosComunes,
        entradaHecho("residencia", "Comunidad autónoma de residencia", residencia),
        entradaCatalogo(
          "minimos.autonomico.aplicacion",
          "Cuantías autonómicas catálogo K",
          corte1.minimos.autonomico.cuantias.aplicacion
        ),
      ],
      procedenciaLegal: conOrden(
        pasajeSelladoO(
          devengo,
          "boe-a-2006-20764.a57.1",
          refLirpf("a56", "LIRPF, arts. 56 a 61 y normativa autonómica", ejercicio)
        )
      ),
    }),
  })

  const nMinGenEst = registrar({
    id: "minimos.en_base_general_estatal",
    etapa: "minimos",
    etiqueta: "Mínimo personal y familiar en base general (estatal)",
    casillaModelo100:
      corte1.cuotaGeneral.estatal.minimoEnBaseGeneral.casilla ??
      casillaDe("minimo_en_base_general_estatal"),
    conceptoModelo100: "minimo_en_base_general_estatal",
    gravamen: "estatal",
    dependencias: [nBlgSometida.id, nMinEst.id],
    propagacion: {
      _tag: "MinimoEnBaseGeneral",
      base: nBlgSometida.id,
      minimo: nMinEst.id,
    },
    cifra: construirCifra({
      centimos: aBigIntCentimos(
        corte1.cuotaGeneral.estatal.minimoEnBaseGeneral.centimos
      ),
      formula: "min(máx(0, base liquidable general sometida a gravamen), mínimo estatal) (art. 56.2 LIRPF)",
      entradas: [
        entradaDeNodo("baseLiquidableGeneral", nBlgSometida),
        entradaDeNodo("minimoEstatal", nMinEst),
      ],
      procedenciaLegal: conOrden(refLirpf("a56", "LIRPF, art. 56.2", ejercicio)),
    }),
  })

  const nMinGenAut = registrar({
    id: "minimos.en_base_general_autonomico",
    etapa: "minimos",
    etiqueta: "Mínimo personal y familiar en base general (autonómico)",
    casillaModelo100:
      corte1.cuotaGeneral.autonomico.minimoEnBaseGeneral.casilla ??
      casillaDe("minimo_en_base_general_autonomico"),
    conceptoModelo100: "minimo_en_base_general_autonomico",
    gravamen: "autonomico",
    dependencias: [nBlgSometida.id, nMinAut.id],
    propagacion: {
      _tag: "MinimoEnBaseGeneral",
      base: nBlgSometida.id,
      minimo: nMinAut.id,
    },
    cifra: construirCifra({
      centimos: aBigIntCentimos(
        corte1.cuotaGeneral.autonomico.minimoEnBaseGeneral.centimos
      ),
      formula: "min(máx(0, base liquidable general sometida a gravamen), mínimo autonómico) (art. 56.2 LIRPF)",
      entradas: [
        entradaDeNodo("baseLiquidableGeneral", nBlgSometida),
        entradaDeNodo("minimoAutonomico", nMinAut),
      ],
      procedenciaLegal: conOrden(refLirpf("a56", "LIRPF, art. 56.2", ejercicio)),
    }),
  })

  const nMinAhoEst = registrar({
    id: "minimos.en_base_ahorro_estatal",
    etapa: "minimos",
    etiqueta: "Mínimo personal y familiar en base del ahorro (estatal)",
    casillaModelo100:
      corte1.cuotasAhorro.estatal.minimoAhorro.casilla ??
      casillaDe("minimo_en_base_ahorro_estatal"),
    conceptoModelo100: "minimo_en_base_ahorro_estatal",
    gravamen: "estatal",
    dependencias: [nBla.id, nMinEst.id, nMinGenEst.id],
    propagacion: {
      _tag: "MinimoEnBaseAhorro",
      baseAhorro: nBla.id,
      minimoTotal: nMinEst.id,
      minimoGeneral: nMinGenEst.id,
    },
    cifra: construirCifra({
      centimos: aBigIntCentimos(corte1.cuotasAhorro.estatal.minimoAhorro.centimos),
      formula: "min(base liquidable del ahorro, remanente no absorbido del mínimo estatal) (art. 56.2 LIRPF)",
      entradas: [
        entradaDeNodo("baseLiquidableAhorro", nBla),
        entradaDeNodo("minimoEstatal", nMinEst),
        entradaDeNodo("minimoEnBaseGeneralEstatal", nMinGenEst),
      ],
      procedenciaLegal: conOrden(refLirpf("a56", "LIRPF, art. 56.2", ejercicio)),
    }),
  })

  const nMinAhoAut = registrar({
    id: "minimos.en_base_ahorro_autonomico",
    etapa: "minimos",
    etiqueta: "Mínimo personal y familiar en base del ahorro (autonómico)",
    casillaModelo100:
      corte1.cuotasAhorro.autonomico.minimoAhorro.casilla ??
      casillaDe("minimo_en_base_ahorro_autonomico"),
    conceptoModelo100: "minimo_en_base_ahorro_autonomico",
    gravamen: "autonomico",
    dependencias: [nBla.id, nMinAut.id, nMinGenAut.id],
    propagacion: {
      _tag: "MinimoEnBaseAhorro",
      baseAhorro: nBla.id,
      minimoTotal: nMinAut.id,
      minimoGeneral: nMinGenAut.id,
    },
    cifra: construirCifra({
      centimos: aBigIntCentimos(
        corte1.cuotasAhorro.autonomico.minimoAhorro.centimos
      ),
      formula: "min(base liquidable del ahorro, remanente no absorbido del mínimo autonómico) (art. 56.2 LIRPF)",
      entradas: [
        entradaDeNodo("baseLiquidableAhorro", nBla),
        entradaDeNodo("minimoAutonomico", nMinAut),
        entradaDeNodo("minimoEnBaseGeneralAutonomico", nMinGenAut),
      ],
      procedenciaLegal: conOrden(refLirpf("a56", "LIRPF, art. 56.2", ejercicio)),
    }),
  })

  // 5. Cuotas generales y del ahorro
  // La escala que el motor ha aplicado dice su precepto y su redacción
  // (`escala:<norma>:<bloque>:<redacción>:<tabla>`). El pasaje sellado del
  // art. 63.1 sólo la acompaña si es esa misma redacción: en 2015 rige la
  // escala de la disposición adicional 31.ª, que el artículo no recoge.
  const reglaEscalaEstatal =
    corte1.cuotaGeneral.estatal.escalaSobreBase.escala.regla.id
  const [, , bloqueEscalaEstatal = "a63"] = reglaEscalaEstatal.split(":")
  const respaldoEscalaEstatal = refLirpf(
    bloqueEscalaEstatal,
    bloqueEscalaEstatal === "a63"
      ? "LIRPF, art. 63.1.1.º"
      : "LIRPF, disposición adicional 31.ª",
    ejercicio
  )
  const pasajeEscalaEstatal = PASAJES_ESCALA_GENERAL_ESTATAL.find(
    ({ redaccion }) =>
      reglaEscalaEstatal.includes(`:a63:${redaccion}:`)
  )
  const refEscalaGeneralEstatal =
    pasajeEscalaEstatal === undefined
      ? respaldoEscalaEstatal
      : pasajeSelladoO(devengo, pasajeEscalaEstatal.pasaje, respaldoEscalaEstatal)
  const refCasilla0528 = pasajeSelladoO(
    devengo,
    "boe-a-2019-3563.c0528",
    refLirpf("a63", "LIRPF, art. 63.1.1.º", ejercicio)
  )
  const refCasilla0530 = pasajeSelladoO(
    devengo,
    "boe-a-2019-3563.c0530",
    refLirpf("a63", "LIRPF, art. 63.1.2.º", ejercicio)
  )
  const refCasilla0532 = pasajeSelladoO(
    devengo,
    "boe-a-2019-3563.c0532",
    refLirpf("a63", "LIRPF, art. 63", ejercicio)
  )
  const refEscalaGeneralAutonomica = refLirpf(
    "a74",
    `LIRPF, art. 74 y escala autonómica (${residencia})`,
    ejercicio
  )

  const cgEst = corte1.cuotaGeneral.estatal
  const cgAut = corte1.cuotaGeneral.autonomico

  const nEscBaseEst = registrar({
    id: "cuota_general.escala_sobre_base_estatal",
    etapa: "cuota_general",
    etiqueta: "Aplicación de la escala general estatal a la base liquidable general",
    casillaModelo100: cgEst.escalaSobreBase.casilla,
    conceptoModelo100: null,
    gravamen: "estatal",
    dependencias: [nBlgSometida.id],
    propagacion: {
      _tag: "EscalaGeneral",
      gravamen: "estatal",
      objetivo: "base",
      origen: nBlgSometida.id,
    },
    cifra: construirCifra({
      centimos: aBigIntCentimos(cgEst.escalaSobreBase.centimos),
      exactoPrevioRedondeo: cgEst.escalaSobreBase.exacto.toFixed(),
      empateMedioCentimo: cgEst.escalaSobreBase.empateMedioCentimo,
      formula: `Escala estatal ${cgEst.escalaSobreBase.escala.regla.id} sobre base liquidable general`,
      entradas: [
        entradaDeNodo("baseLiquidableGeneral", nBlgSometida),
        entradaCatalogo(
          "escala.general.estatal",
          "Aplicación catálogo K",
          cgEst.escalaSobreBase.escala.aplicacion.id
        ),
      ],
      procedenciaLegal: conOrden(refEscalaGeneralEstatal, refCasilla0528),
    }),
  })

  const nEscMinEst = registrar({
    id: "cuota_general.escala_sobre_minimo_estatal",
    etapa: "cuota_general",
    etiqueta: "Aplicación de la escala general estatal al mínimo personal y familiar",
    casillaModelo100: cgEst.escalaSobreMinimo.casilla,
    conceptoModelo100: null,
    gravamen: "estatal",
    dependencias:
      corte1.anualidades !== null
        ? [nMinGenEst.id, nBlgSometida.id, nMinEst.id]
        : [nMinGenEst.id],
    propagacion: {
      _tag: "EscalaGeneral",
      gravamen: "estatal",
      objetivo: "minimo",
      origen: nMinGenEst.id,
    },
    cifra: construirCifra({
      centimos: aBigIntCentimos(cgEst.escalaSobreMinimo.centimos),
      exactoPrevioRedondeo: cgEst.escalaSobreMinimo.exacto.toFixed(),
      empateMedioCentimo: cgEst.escalaSobreMinimo.empateMedioCentimo,
      formula: `Escala estatal ${cgEst.escalaSobreMinimo.escala.regla.id} sobre mínimo en base general`,
      entradas: [
        entradaDeNodo("minimoEnBaseGeneralEstatal", nMinGenEst),
        entradaCatalogo(
          "escala.general.estatal",
          "Aplicación catálogo K",
          cgEst.escalaSobreMinimo.escala.aplicacion.id
        ),
      ],
      procedenciaLegal: conOrden(refEscalaGeneralEstatal, refCasilla0530),
    }),
  })

  const nCuotaGenEst = registrar({
    id: "cuota_general.estatal",
    etapa: "cuota_general",
    etiqueta: "Cuota correspondiente a la base liquidable general (estatal)",
    casillaModelo100: cgEst.cuota.casilla ?? casillaDe("cuota_general_estatal"),
    conceptoModelo100: "cuota_general_estatal",
    gravamen: "estatal",
    dependencias:
      cgEst.complemento === null
        ? [nEscBaseEst.id, nEscMinEst.id]
        : [nEscBaseEst.id, nEscMinEst.id, nBlgSometida.id, nMinEst.id],
    propagacion:
      cgEst.complemento === null
        ? {
            _tag: "Lineal",
            terminos: [
              { nodo: nEscBaseEst.id, signo: 1n },
              { nodo: nEscMinEst.id, signo: -1n },
            ],
            sueloCero: true,
          }
        : {
            _tag: "CuotaGeneralComplemento",
            gravamen: "estatal",
            escalaSobreBase: nEscBaseEst.id,
            escalaSobreMinimo: nEscMinEst.id,
          },
    cifra: construirCifra({
      centimos: aBigIntCentimos(cgEst.cuota.centimos),
      empateMedioCentimo:
        cgEst.escalaSobreBase.empateMedioCentimo ||
        cgEst.escalaSobreMinimo.empateMedioCentimo,
      formula: "escala estatal sobre base − escala estatal sobre mínimo (art. 63 LIRPF)",
      entradas: [
        entradaDeNodo("escalaSobreBaseEstatal", nEscBaseEst),
        entradaDeNodo("escalaSobreMinimoEstatal", nEscMinEst),
      ],
      procedenciaLegal: conOrden(refEscalaGeneralEstatal, refCasilla0532),
    }),
  })

  const nEscBaseAut = registrar({
    id: "cuota_general.escala_sobre_base_autonomica",
    etapa: "cuota_general",
    etiqueta: "Aplicación de la escala general autonómica a la base liquidable general",
    casillaModelo100: cgAut.escalaSobreBase.casilla,
    conceptoModelo100: null,
    gravamen: "autonomico",
    dependencias: [nBlgSometida.id],
    propagacion: {
      _tag: "EscalaGeneral",
      gravamen: "autonomico",
      objetivo: "base",
      origen: nBlgSometida.id,
    },
    cifra: construirCifra({
      centimos: aBigIntCentimos(cgAut.escalaSobreBase.centimos),
      exactoPrevioRedondeo: cgAut.escalaSobreBase.exacto.toFixed(),
      empateMedioCentimo: cgAut.escalaSobreBase.empateMedioCentimo,
      formula: `Escala autonómica ${cgAut.escalaSobreBase.escala.regla.id} (${residencia}) sobre base liquidable general`,
      entradas: [
        entradaDeNodo("baseLiquidableGeneral", nBlgSometida),
        entradaCatalogo(
          "escala.general.autonomica",
          "Aplicación catálogo K",
          cgAut.escalaSobreBase.escala.aplicacion.id
        ),
      ],
      procedenciaLegal: conOrden(refEscalaGeneralAutonomica),
    }),
  })

  const nEscMinAut = registrar({
    id: "cuota_general.escala_sobre_minimo_autonomica",
    etapa: "cuota_general",
    etiqueta: "Aplicación de la escala general autonómica al mínimo personal y familiar",
    casillaModelo100: cgAut.escalaSobreMinimo.casilla,
    conceptoModelo100: null,
    gravamen: "autonomico",
    dependencias:
      corte1.anualidades !== null
        ? [nMinGenAut.id, nBlgSometida.id, nMinAut.id]
        : [nMinGenAut.id],
    propagacion: {
      _tag: "EscalaGeneral",
      gravamen: "autonomico",
      objetivo: "minimo",
      origen: nMinGenAut.id,
    },
    cifra: construirCifra({
      centimos: aBigIntCentimos(cgAut.escalaSobreMinimo.centimos),
      exactoPrevioRedondeo: cgAut.escalaSobreMinimo.exacto.toFixed(),
      empateMedioCentimo: cgAut.escalaSobreMinimo.empateMedioCentimo,
      formula: `Escala autonómica ${cgAut.escalaSobreMinimo.escala.regla.id} (${residencia}) sobre mínimo en base general`,
      entradas: [
        entradaDeNodo("minimoEnBaseGeneralAutonomico", nMinGenAut),
        entradaCatalogo(
          "escala.general.autonomica",
          "Aplicación catálogo K",
          cgAut.escalaSobreMinimo.escala.aplicacion.id
        ),
      ],
      procedenciaLegal: conOrden(refEscalaGeneralAutonomica),
    }),
  })

  const nCuotaGenAut = registrar({
    id: "cuota_general.autonomica",
    etapa: "cuota_general",
    etiqueta: "Cuota correspondiente a la base liquidable general (autonómica)",
    casillaModelo100:
      cgAut.cuota.casilla ?? casillaDe("cuota_general_autonomica"),
    conceptoModelo100: "cuota_general_autonomica",
    gravamen: "autonomico",
    dependencias: [nEscBaseAut.id, nEscMinAut.id],
    propagacion: {
      _tag: "Lineal",
      terminos: [
        { nodo: nEscBaseAut.id, signo: 1n },
        { nodo: nEscMinAut.id, signo: -1n },
      ],
      sueloCero: true,
    },
    cifra: construirCifra({
      centimos: aBigIntCentimos(cgAut.cuota.centimos),
      empateMedioCentimo:
        cgAut.escalaSobreBase.empateMedioCentimo ||
        cgAut.escalaSobreMinimo.empateMedioCentimo,
      formula: `escala autonómica (${residencia}) sobre base − escala autonómica sobre mínimo (art. 74 LIRPF)`,
      entradas: [
        entradaDeNodo("escalaSobreBaseAutonomica", nEscBaseAut),
        entradaDeNodo("escalaSobreMinimoAutonomica", nEscMinAut),
      ],
      procedenciaLegal: conOrden(refEscalaGeneralAutonomica),
    }),
  })

  const refAhorroEstatal = pasajeSelladoO(
    devengo,
    "boe-a-2006-20764.a66.1",
    refLirpf("a66", "LIRPF, art. 66", ejercicio)
  )
  const nCuotaAhoEst = registrar({
    id: "cuota_ahorro.estatal",
    etapa: "cuota_ahorro",
    etiqueta: "Cuota correspondiente a la base liquidable del ahorro (estatal)",
    casillaModelo100:
      corte1.cuotasAhorro.estatal.cuota.casilla ??
      casillaDe("cuota_ahorro_estatal"),
    conceptoModelo100: "cuota_ahorro_estatal",
    gravamen: "estatal",
    dependencias: [nBla.id, nMinAhoEst.id],
    propagacion: {
      _tag: "EscalaAhorro",
      gravamen: "estatal",
      baseAhorro: nBla.id,
      minimoAhorro: nMinAhoEst.id,
    },
    cifra: construirCifra({
      centimos: aBigIntCentimos(corte1.cuotasAhorro.estatal.cuota.centimos),
      empateMedioCentimo:
        corte1.cuotasAhorro.estatal.sumandos.some((s) => s.empateMedioCentimo) ||
        (corte1.cuotasAhorro.estatal.minoracion?.empateMedioCentimo ?? false),
      formula: "Escala del ahorro estatal sobre base liquidable del ahorro y remanente del mínimo (art. 66 LIRPF)",
      entradas: [
        entradaDeNodo("baseLiquidableAhorro", nBla),
        entradaDeNodo("minimoEnBaseAhorroEstatal", nMinAhoEst),
      ],
      procedenciaLegal: conOrden(refAhorroEstatal),
    }),
  })

  const nCuotaAhoAut = registrar({
    id: "cuota_ahorro.autonomica",
    etapa: "cuota_ahorro",
    etiqueta: "Cuota correspondiente a la base liquidable del ahorro (autonómica)",
    casillaModelo100:
      corte1.cuotasAhorro.autonomico.cuota.casilla ??
      casillaDe("cuota_ahorro_autonomica"),
    conceptoModelo100: "cuota_ahorro_autonomica",
    gravamen: "autonomico",
    dependencias: [nBla.id, nMinAhoAut.id],
    propagacion: {
      _tag: "EscalaAhorro",
      gravamen: "autonomico",
      baseAhorro: nBla.id,
      minimoAhorro: nMinAhoAut.id,
    },
    cifra: construirCifra({
      centimos: aBigIntCentimos(corte1.cuotasAhorro.autonomico.cuota.centimos),
      empateMedioCentimo:
        corte1.cuotasAhorro.autonomico.sumandos.some(
          (s) => s.empateMedioCentimo
        ) ||
        (corte1.cuotasAhorro.autonomico.minoracion?.empateMedioCentimo ?? false),
      formula: "Escala del ahorro autonómica sobre base liquidable del ahorro y remanente del mínimo (art. 76 LIRPF)",
      entradas: [
        entradaDeNodo("baseLiquidableAhorro", nBla),
        entradaDeNodo("minimoEnBaseAhorroAutonomico", nMinAhoAut),
      ],
      procedenciaLegal: conOrden(refLirpf("a76", "LIRPF, art. 76", ejercicio)),
    }),
  })

  // 6. Cuotas íntegras
  const nCuotaIntEst = registrar({
    id: "cuota_integra.estatal",
    etapa: "cuota_integra",
    etiqueta: "Cuota íntegra estatal",
    casillaModelo100:
      corte1.cuotaIntegra.estatal.casilla ?? casillaDe("cuota_integra_estatal"),
    conceptoModelo100: "cuota_integra_estatal",
    gravamen: "estatal",
    dependencias: [nCuotaGenEst.id, nCuotaAhoEst.id],
    propagacion: {
      _tag: "Lineal",
      terminos: [
        { nodo: nCuotaGenEst.id, signo: 1n },
        { nodo: nCuotaAhoEst.id, signo: 1n },
      ],
      sueloCero: false,
    },
    cifra: construirCifra({
      centimos: aBigIntCentimos(corte1.cuotaIntegra.estatal.centimos),
      formula: "cuota general estatal + cuota del ahorro estatal (art. 62 LIRPF)",
      entradas: [
        entradaDeNodo("cuotaGeneralEstatal", nCuotaGenEst),
        entradaDeNodo("cuotaAhorroEstatal", nCuotaAhoEst),
      ],
      procedenciaLegal: conOrden(
        pasajeSelladoO(
          devengo,
          "boe-a-2019-3563.c0545",
          refLirpf("a62", "LIRPF, art. 62", ejercicio)
        ),
        refLirpf("a62", "LIRPF, art. 62", ejercicio)
      ),
    }),
  })

  const nCuotaIntAut = registrar({
    id: "cuota_integra.autonomica",
    etapa: "cuota_integra",
    etiqueta: "Cuota íntegra autonómica",
    casillaModelo100:
      corte1.cuotaIntegra.autonomico.casilla ??
      casillaDe("cuota_integra_autonomica"),
    conceptoModelo100: "cuota_integra_autonomica",
    gravamen: "autonomico",
    dependencias: [nCuotaGenAut.id, nCuotaAhoAut.id],
    propagacion: {
      _tag: "Lineal",
      terminos: [
        { nodo: nCuotaGenAut.id, signo: 1n },
        { nodo: nCuotaAhoAut.id, signo: 1n },
      ],
      sueloCero: false,
    },
    cifra: construirCifra({
      centimos: aBigIntCentimos(corte1.cuotaIntegra.autonomico.centimos),
      formula: "cuota general autonómica + cuota del ahorro autonómica (art. 73 LIRPF)",
      entradas: [
        entradaDeNodo("cuotaGeneralAutonomica", nCuotaGenAut),
        entradaDeNodo("cuotaAhorroAutonomica", nCuotaAhoAut),
      ],
      procedenciaLegal: conOrden(refLirpf("a73", "LIRPF, art. 73", ejercicio)),
    }),
  })

  // 7. Deducciones y cuotas líquidas
  const dedEstCentimos = aBigIntCentimos(
    corte1.deduccionesEstatales.estatal.tramos.reduce(
      (acc, t) => acc + t.deducibleCentimos,
      0
    )
  )
  const dedAutCentimos = aBigIntCentimos(
    corte1.deduccionesEstatales.autonomica.tramos.reduce(
      (acc, t) => acc + t.deducibleCentimos,
      0
    )
  )

  const nDedEst = registrar({
    id: "deducciones.estatal_total",
    etapa: "deducciones",
    etiqueta: "Total deducciones sobre cuota íntegra estatal",
    casillaModelo100: null,
    conceptoModelo100: null,
    gravamen: "estatal",
    dependencias: [nCuotaIntEst.id],
    propagacion: { _tag: "DerivadaNoLineal" },
    cifra: construirCifra({
      centimos: dedEstCentimos,
      formula: "Derecho a deducciones estatales y parte estatal art. 68.4 (arts. 67 y 68 LIRPF); lo que pase de la cuota íntegra no se aplica",
      entradas: [
        entradaDeNodo("cuotaIntegraEstatal", nCuotaIntEst),
        entradaHecho(
          "deducciones.ceutaMelilla",
          "Deducción Ceuta y Melilla (parte estatal)",
          `${formatearCentimosBigInt(aBigIntCentimos(corte1.deduccionCeutaMelilla?.parte.estatal.centimos ?? 0))} EUR`,
          aBigIntCentimos(corte1.deduccionCeutaMelilla?.parte.estatal.centimos ?? 0)
        ),
      ],
      procedenciaLegal: [
        pasajeSelladoO(
          devengo,
          "boe-a-2006-20764.a68.4a",
          refLirpf("a68", "LIRPF, arts. 67 y 68", ejercicio)
        ),
        refLirpf("a67", "LIRPF, art. 67", ejercicio),
      ],
    }),
  })

  const autonomicasAjenas = aBigIntCentimos(
    corte1.hechos.deduccionesEstatales?.ajenas?.autonomicasCentimos ?? 0
  )
  const nDedAut = registrar({
    id: "deducciones.autonomica_total",
    etapa: "deducciones",
    etiqueta: "Total deducciones sobre cuota íntegra autonómica",
    casillaModelo100: null,
    conceptoModelo100: null,
    gravamen: "autonomico",
    dependencias: [nCuotaIntAut.id],
    propagacion: { _tag: "DerivadaNoLineal" },
    cifra: construirCifra({
      centimos: dedAutCentimos,
      formula: `Derecho a deducciones autonómicas (${residencia}) y parte autonómica estatal (arts. 77 y 78 LIRPF); lo que pase de la cuota íntegra no se aplica (art. 77.2)`,
      entradas: [
        entradaDeNodo("cuotaIntegraAutonomica", nCuotaIntAut),
        entradaHecho(
          "deducciones.autonomicasPorHechos",
          "Deducciones autonómicas por hechos",
          `${formatearCentimosBigInt(aBigIntCentimos(corte1.deduccionesAutonomicas.derechoTotalCentimos))} EUR`,
          aBigIntCentimos(corte1.deduccionesAutonomicas.derechoTotalCentimos)
        ),
        // En texto, no en céntimos: la lente enseña así el porqué y que es el derecho, no lo aplicado.
        ...corte1.deduccionesAutonomicas2025.map((d) =>
          entradaHecho(
            `deducciones.autonomicas2025.${d.codigo}`,
            d.nombre,
            d.modo === "acreditacion_manual_trazada"
              ? `derecho: ${formatearCentimosBigInt(d.derechoCentimos)} EUR, importe declarado sin calcular`
              : `derecho: ${d.operacion}`
          )
        ),
        ...(autonomicasAjenas > 0n
          ? [
              entradaHecho(
                "deducciones.autonomicasAjenas",
                "Deducciones autonómicas declaradas en un solo importe",
                `${formatearCentimosBigInt(autonomicasAjenas)} EUR`,
                autonomicasAjenas
              ),
            ]
          : []),
      ],
      procedenciaLegal: [
        refLirpf("a77", `LIRPF, arts. 77 y 78 y normativa autonómica (${residencia})`, ejercicio),
      ],
    }),
  })

  const nCuotaLiqEst = registrar({
    id: "cuota_liquida.estatal",
    etapa: "cuota_liquida",
    etiqueta: "Cuota líquida estatal",
    casillaModelo100: casillaDe("cuota_liquida_estatal"),
    conceptoModelo100: "cuota_liquida_estatal",
    gravamen: "estatal",
    dependencias: [nCuotaIntEst.id, nDedEst.id],
    propagacion: {
      _tag: "Lineal",
      terminos: [
        { nodo: nCuotaIntEst.id, signo: 1n },
        { nodo: nDedEst.id, signo: -1n },
      ],
      sueloCero: true,
    },
    cifra: construirCifra({
      centimos: aBigIntCentimos(corte1.cuotaLiquida.estatal.centimos),
      formula: "máx(0, cuota íntegra estatal − deducciones estatales) (art. 67 LIRPF)",
      entradas: [
        entradaDeNodo("cuotaIntegraEstatal", nCuotaIntEst),
        entradaDeNodo("deduccionesEstatales", nDedEst),
      ],
      procedenciaLegal: conOrden(refLirpf("a67", "LIRPF, art. 67", ejercicio)),
    }),
  })

  const nCuotaLiqAut = registrar({
    id: "cuota_liquida.autonomica",
    etapa: "cuota_liquida",
    etiqueta: "Cuota líquida autonómica",
    casillaModelo100: casillaDe("cuota_liquida_autonomica"),
    conceptoModelo100: "cuota_liquida_autonomica",
    gravamen: "autonomico",
    dependencias: [nCuotaIntAut.id, nDedAut.id],
    propagacion: {
      _tag: "Lineal",
      terminos: [
        { nodo: nCuotaIntAut.id, signo: 1n },
        { nodo: nDedAut.id, signo: -1n },
      ],
      sueloCero: true,
    },
    cifra: construirCifra({
      centimos: aBigIntCentimos(corte1.cuotaLiquida.autonomico.centimos),
      formula: "máx(0, cuota íntegra autonómica − deducciones autonómicas) (art. 77 LIRPF)",
      entradas: [
        entradaDeNodo("cuotaIntegraAutonomica", nCuotaIntAut),
        entradaDeNodo("deduccionesAutonomicas", nDedAut),
      ],
      procedenciaLegal: conOrden(refLirpf("a77", "LIRPF, art. 77", ejercicio)),
    }),
  })

  // 8. Cierre de cuota diferencial, pagos a cuenta y resultado (desde cierre.casillas)
  const refArt79 = pasajeSelladoO(
    devengo,
    "boe-a-2006-20764.a79.cuota",
    refLirpf("a79", "LIRPF, art. 79", ejercicio)
  )
  const refArt81 = pasajeSelladoO(
    devengo,
    "boe-a-2006-20764.a81.1",
    refLirpf("a81", "LIRPF, art. 81", ejercicio)
  )
  const refArt110 = pasajeSelladoO(
    devengo,
    "boe-a-2007-6820.a110.1a",
    refRirpf("a110", "RIRPF, art. 110.1.a)", ejercicio)
  )

  const DEDUCCIONES_CUOTA_LIQUIDA_IDS: ReadonlySet<IdCasilla> = new Set([
    "deduccion_doble_imposicion_internacional",
    "deduccion_rendimientos_trabajo_actividades_art_80_bis",
    "deduccion_obtencion_rendimientos_trabajo_da_61",
    "deduccion_transparencia_fiscal_internacional",
    "deduccion_derechos_imagen",
    "compensacion_fiscal_capital_mobiliario",
    "retenciones_rendimientos_bonificados",
  ])

  const PAGOS_INDIVIDUALES_IDS: ReadonlySet<IdCasilla> = new Set([
    "pagos_rendimientos_trabajo",
    "pagos_capital_mobiliario",
    "pagos_arrendamientos_inmuebles_urbanos",
    "pagos_actividades_economicas",
    "pagos_atribucion_rentas",
    "pagos_atribucion_capital_mobiliario",
    "pagos_atribucion_capital_inmobiliario",
    "pagos_atribucion_actividades_economicas",
    "pagos_atribucion_ganancias_patrimoniales",
    "pagos_imputacion_aie_ute",
    "pagos_ingresos_a_cuenta_art_92_8",
    "pagos_ganancias_patrimoniales_y_premios",
    "pagos_fraccionados_actividades",
    "pagos_cuotas_irnr_cambio_residencia",
    "pagos_retenciones_directiva_2003_48",
  ])

  const RESTAN_EN_RESULTADO: ReadonlySet<IdCasilla> = new Set([
    "deduccion_maternidad",
    "incremento_maternidad_gastos_custodia",
    "atrasos_maternidad_2020_2021",
    "deduccion_descendientes_discapacidad",
    "deduccion_ascendientes_discapacidad",
    "deduccion_conyuge_discapacidad",
    "deduccion_familia_numerosa",
    "deduccion_ascendiente_separado_dos_hijos",
  ])

  const SUMAN_EN_RESULTADO: ReadonlySet<IdCasilla> = new Set([
    "abono_anticipado_maternidad",
    "abono_anticipado_descendientes_discapacidad",
    "abono_anticipado_ascendientes_discapacidad",
    "abono_anticipado_conyuge_discapacidad",
    "abono_anticipado_familia_numerosa",
    "abono_anticipado_ascendiente_separado_dos_hijos",
    "regularizacion_abono_descendientes_sin_minimo",
    "regularizacion_abono_ascendientes_sin_minimo",
    "discrepancia_criterio",
  ])

  const nodosDeduccionesCierre: Array<IdNodoProcedencia> = []
  const nodosPagosIndividuales: Array<IdNodoProcedencia> = []
  const terminosResultadoExtra: Array<{
    readonly nodo: IdNodoProcedencia
    readonly signo: 1n | -1n
  }> = []

  for (const casillaCierre of cierre.casillas) {
    const idNodo: IdNodoProcedencia = `cierre.${casillaCierre.id}`
    const centimos = decimalEurosACentimosBigInt(casillaCierre.liquidado)
    const numeroCasilla = Option.getOrNull(casillaCierre.numero)

    const refsCierre: Array<ReferenciaLegalBoe> = casillaCierre.procedencia.referencias.map(
      (r) =>
        referenciaBoeConsolidada({
          idDocumentoBoe: r.idBoe,
          bloque: r.bloque,
          precepto: r.precepto,
          tituloNorma: r.norma,
          desde: r.efectosDesde,
          vigenteEn: `${ejercicio}-12-31`,
        })
    )

    let dependencias: ReadonlyArray<IdNodoProcedencia> = []
    let propagacion: ReglaPropagacionNodo = { _tag: "Hoja" }
    let entradas: ReadonlyArray<EntradaNodo> = [
      entradaHecho(
        `cierre.${casillaCierre.id}`,
        casillaCierre.descripcion,
        `${formatearCentimosBigInt(centimos)} EUR`,
        centimos
      ),
    ]
    let principalRef: ReferenciaLegalBoe = refArt79
    let gravamen: "estatal" | "autonomico" | "conjunto" = "conjunto"

    if (casillaCierre.id === "cuota_liquida_estatal_incrementada") {
      gravamen = "estatal"
      dependencias = [nCuotaLiqEst.id]
      propagacion = { _tag: "Identidad", origen: nCuotaLiqEst.id }
      entradas = [entradaDeNodo("cuotaLiquidaEstatal", nCuotaLiqEst)]
    } else if (casillaCierre.id === "cuota_liquida_autonomica_incrementada") {
      gravamen = "autonomico"
      dependencias = [nCuotaLiqAut.id]
      propagacion = { _tag: "Identidad", origen: nCuotaLiqAut.id }
      entradas = [entradaDeNodo("cuotaLiquidaAutonomica", nCuotaLiqAut)]
    } else if (casillaCierre.id === "cuota_liquida_incrementada_total") {
      const estId: IdNodoProcedencia =
        "cierre.cuota_liquida_estatal_incrementada"
      const autId: IdNodoProcedencia =
        "cierre.cuota_liquida_autonomica_incrementada"
      dependencias = [estId, autId]
      propagacion = {
        _tag: "Lineal",
        terminos: [
          { nodo: estId, signo: 1n },
          { nodo: autId, signo: 1n },
        ],
        sueloCero: false,
      }
      entradas = [
        entradaDeNodo("estatalIncrementada", obtener(estId)),
        entradaDeNodo("autonomicaIncrementada", obtener(autId)),
      ]
    } else if (DEDUCCIONES_CUOTA_LIQUIDA_IDS.has(casillaCierre.id)) {
      nodosDeduccionesCierre.push(idNodo)
    } else if (casillaCierre.id === "cuota_resultante_autoliquidacion") {
      const totalId: IdNodoProcedencia = "cierre.cuota_liquida_incrementada_total"
      dependencias = [totalId, ...nodosDeduccionesCierre]
      propagacion = {
        _tag: "Lineal",
        terminos: [
          { nodo: totalId, signo: 1n },
          ...nodosDeduccionesCierre.map((n) => ({ nodo: n, signo: -1n as const })),
        ],
        sueloCero: true,
      }
      entradas = dependencias.map((depId) =>
        entradaDeNodo(depId, obtener(depId))
      )
    } else if (PAGOS_INDIVIDUALES_IDS.has(casillaCierre.id)) {
      nodosPagosIndividuales.push(idNodo)
      if (casillaCierre.id === "pagos_fraccionados_actividades") {
        principalRef = refArt110
      }
    } else if (casillaCierre.id === "total_pagos_a_cuenta") {
      // Garantiza que las casillas estándar de pagos a cuenta / retenciones del
      // ejercicio existan en el grafo con 0,00 € aunque no hubiera pagos declarados,
      // para poder auditar y aislar retenciones omitidas en declaraciones externas.
      const casillasCierreAnual = casillasModelo100CierreAnual(ejercicio)
      const pagosEstandarIds: ReadonlyArray<IdCasilla> =
        Object.keys(casillasCierreAnual).length > 0
          ? [...PAGOS_INDIVIDUALES_IDS].filter(
              (idPago) => casillasCierreAnual[idPago] !== undefined
            )
          : [...PAGOS_INDIVIDUALES_IDS].filter(
              (idPago) => idPago !== "pagos_atribucion_rentas"
            )

      for (const idPago of pagosEstandarIds) {
        const nodoPagoId: IdNodoProcedencia = `cierre.${idPago}`
        if (mapa.has(nodoPagoId)) continue
        const defPago = DEFINICIONES_CASILLAS[idPago]
        const numCasillaPago = casillasCierreAnual[idPago] ?? null
        const refPago =
          idPago === "pagos_fraccionados_actividades" ? refArt110 : refArt79
        registrar({
          id: nodoPagoId,
          etapa: "cierre_y_pagos",
          etiqueta: defPago.descripcion,
          casillaModelo100: numCasillaPago,
          conceptoModelo100: idPago,
          gravamen: "conjunto",
          dependencias: [],
          propagacion: { _tag: "Hoja" },
          cifra: construirCifra({
            centimos: 0n,
            exactoPrevioRedondeo: "0",
            empateMedioCentimo: false,
            formula: "Sin importe declarado en pagos a cuenta (0,00 €)",
            entradas: [
              entradaHecho(nodoPagoId, defPago.descripcion, "0.00 EUR", 0n),
            ],
            procedenciaLegal: conOrden(refPago),
          }),
        })
        nodosPagosIndividuales.push(nodoPagoId)
      }

      dependencias = [...nodosPagosIndividuales]
      propagacion =
        nodosPagosIndividuales.length > 0
          ? {
              _tag: "Lineal",
              terminos: nodosPagosIndividuales.map((n) => ({
                nodo: n,
                signo: 1n as const,
              })),
              sueloCero: false,
            }
          : { _tag: "Hoja" }
      entradas =
        nodosPagosIndividuales.length > 0
          ? nodosPagosIndividuales.map((depId) =>
              entradaDeNodo(depId, obtener(depId))
            )
          : [
              entradaHecho(
                "cierre.total_pagos_a_cuenta",
                "Sin pagos a cuenta declarados",
                "0.00 EUR",
                0n
              ),
            ]
    } else if (casillaCierre.id === "cuota_diferencial") {
      const resId: IdNodoProcedencia = "cierre.cuota_resultante_autoliquidacion"
      const pagId: IdNodoProcedencia = "cierre.total_pagos_a_cuenta"
      dependencias = [resId, pagId]
      propagacion = {
        _tag: "Lineal",
        terminos: [
          { nodo: resId, signo: 1n },
          { nodo: pagId, signo: -1n },
        ],
        sueloCero: false,
      }
      entradas = [
        entradaDeNodo("cuotaResultanteAutoliquidacion", obtener(resId)),
        entradaDeNodo("totalPagosACuenta", obtener(pagId)),
      ]
    } else if (RESTAN_EN_RESULTADO.has(casillaCierre.id)) {
      terminosResultadoExtra.push({ nodo: idNodo, signo: -1n })
      if (
        casillaCierre.id === "deduccion_maternidad" ||
        casillaCierre.id === "incremento_maternidad_gastos_custodia" ||
        casillaCierre.id === "atrasos_maternidad_2020_2021"
      ) {
        principalRef = refArt81
      }
    } else if (SUMAN_EN_RESULTADO.has(casillaCierre.id)) {
      terminosResultadoExtra.push({ nodo: idNodo, signo: 1n })
      if (casillaCierre.id === "abono_anticipado_maternidad") {
        principalRef = refArt81
      }
    } else if (casillaCierre.id === "resultado_declaracion") {
      const difId: IdNodoProcedencia = "cierre.cuota_diferencial"
      dependencias = [difId, ...terminosResultadoExtra.map((t) => t.nodo)]
      propagacion = {
        _tag: "Lineal",
        terminos: [{ nodo: difId, signo: 1n }, ...terminosResultadoExtra],
        sueloCero: false,
      }
      entradas = dependencias.map((depId) =>
        entradaDeNodo(depId, obtener(depId))
      )
      if (terminosResultadoExtra.length > 0) {
        refsCierre.unshift(refArt81)
      }
    }

    registrar({
      id: idNodo,
      etapa:
        casillaCierre.id === "resultado_declaracion"
          ? "resultado"
          : "cierre_y_pagos",
      etiqueta: casillaCierre.descripcion,
      casillaModelo100: numeroCasilla,
      conceptoModelo100: casillaCierre.id,
      gravamen,
      dependencias,
      propagacion,
      cifra: construirCifra({
        centimos,
        exactoPrevioRedondeo: casillaCierre.exacto.toString(),
        empateMedioCentimo: casillaCierre.empateMedioCentimo,
        formula: casillaCierre.formula,
        entradas,
        procedenciaLegal: conOrden(principalRef, ...refsCierre),
      }),
    })
  }

  // Orden topológico determinista (Kahn) + cálculo de dependientes inversos
  const dependientesMapa = new Map<IdNodoProcedencia, Array<IdNodoProcedencia>>()
  const gradoEntrada = new Map<IdNodoProcedencia, number>()
  const ordenInsercion = [...mapa.keys()]

  for (const id of ordenInsercion) {
    dependientesMapa.set(id, [])
    gradoEntrada.set(id, 0)
  }
  for (const nodo of mapa.values()) {
    for (const dep of nodo.dependencias) {
      dependientesMapa.get(dep)?.push(nodo.id)
      gradoEntrada.set(nodo.id, (gradoEntrada.get(nodo.id) ?? 0) + 1)
    }
  }

  const cola: Array<IdNodoProcedencia> = ordenInsercion.filter(
    (id) => gradoEntrada.get(id) === 0
  )
  const ordenados: Array<NodoProcedencia> = []
  let cursor = 0

  while (cursor < cola.length) {
    const id = cola[cursor++]!
    const base = mapa.get(id)!
    const depsInversos = dependientesMapa.get(id) ?? []
    ordenados.push({
      ...base,
      dependientes: depsInversos,
      ordenTopologico: ordenados.length,
    })
    for (const siguiente of depsInversos) {
      const nuevo = (gradoEntrada.get(siguiente) ?? 1) - 1
      gradoEntrada.set(siguiente, nuevo)
      if (nuevo === 0) cola.push(siguiente)
    }
  }

  if (ordenados.length !== mapa.size) {
    throw new RangeError("Ciclo detectado en el grafo de procedencia fiscal.")
  }

  const porId: Partial<Record<IdNodoProcedencia, NodoProcedencia>> = {}
  const porCasilla: Record<string, IdNodoProcedencia> = {}
  const porConcepto: Partial<Record<ConceptoModelo100, IdNodoProcedencia>> = {}

  for (const nodo of ordenados) {
    porId[nodo.id] = nodo
    if (nodo.casillaModelo100 !== null) {
      porCasilla[nodo.casillaModelo100] = nodo.id
    }
    if (nodo.conceptoModelo100 !== null) {
      porConcepto[nodo.conceptoModelo100] = nodo.id
    }
  }

  return {
    ejercicio,
    residencia,
    estadoModelo100: liquidacion.estadoModelo100,
    catalogoIdentidad: corte1.catalogo.identidad,
    catalogoCorte: corte1.catalogo.corte,
    nodos: ordenados,
    porId,
    porCasilla,
    porConcepto,
  }
}
