/**
 * Proyección del grafo de procedencia a las filas de la hoja.
 *
 * Cada fila lee su importe de un nodo del grafo o de una entrada de un nodo.
 * Las únicas filas que no salen del grafo son hechos declarados que la hoja
 * deja escribir (ingresos del alquiler, intereses…): su origen lo dice y su
 * lente explica en qué nodo entran.
 */
import type {
  EntradaNodo,
  GrafoProcedencia,
  IdNodoProcedencia,
  NodoProcedencia,
} from "@/lib/dominio/irpf/auditoria/grafo-procedencia"

import { type Campo, type Caso, leerCampo, tieneDespliegue } from "./caso"
import { NODO_DEDUCCION_TRABAJO } from "./deduccion-trabajo"

export type Operador = "+" | "−" | "="

export type OrigenFila =
  | { readonly _tag: "Nodo"; readonly nodo: IdNodoProcedencia }
  | {
      readonly _tag: "Entrada"
      readonly nodo: IdNodoProcedencia
      readonly clave: string
    }
  /** Hecho declarado en la hoja que el motor recibe agregado en `alimenta`. */
  | {
      readonly _tag: "Hecho"
      readonly campo: Campo
      readonly alimenta: IdNodoProcedencia
    }

export interface Fila {
  readonly clave: string
  readonly etiqueta: string
  /** Nombre de la fila dentro de una fórmula. */
  readonly simbolo: string
  readonly casilla: string | null
  readonly operador: Operador | null
  readonly centimos: bigint
  readonly unidad: "euros" | "personas"
  /** Grupo al que pertenece: la fila sólo se ve con el grupo abierto. */
  readonly grupo: string | null
  /** Grupo que abre y cierra esta fila. */
  readonly abre: string | null
  readonly fuerte: boolean
  readonly antes: "nada" | "aire" | "raya"
  readonly origen: OrigenFila
  readonly campo: Campo | null
}

/** La fila que liquida el año: se selecciona al empezar. */
export const FILA_CIERRE = "cierre.cuota_resultante_autoliquidacion"
export const FILA_RESULTADO = "cierre.resultado_declaracion"

/** Grupos abiertos de entrada. */
export const GRUPOS_ABIERTOS_INICIALES: ReadonlyArray<string> = ["trabajo"]

/** Nombre corto y símbolo de cada entrada de los gastos del trabajo que conoce la hoja. */
const ENTRADAS_GASTOS_TRABAJO: Readonly<
  Record<string, { etiqueta: string; simbolo: string; campo?: Campo }>
> = {
  "trabajo.gastos.cotizacionesSeguridadSocialCentimos": {
    etiqueta: "Cotizaciones",
    simbolo: "COTIZACIONES",
    campo: "cotizacion",
  },
  "trabajo.gastos.derechosPasivosCentimos": {
    etiqueta: "Derechos pasivos",
    simbolo: "DERECHOS_PASIVOS",
  },
  "trabajo.gastos.colegiosHuerfanosCentimos": {
    etiqueta: "Colegios de huérfanos",
    simbolo: "COLEGIOS_HUERFANOS",
  },
  "trabajo.gastos.cuotasSindicalesCentimos": {
    etiqueta: "Cuotas sindicales",
    simbolo: "CUOTAS_SINDICALES",
  },
  "trabajo.gastos.colegioProfesionalObligatorioCentimos": {
    etiqueta: "Colegio profesional",
    simbolo: "COLEGIO_PROFESIONAL",
  },
  "trabajo.gastos.defensaJuridicaCentimos": {
    etiqueta: "Defensa jurídica",
    simbolo: "DEFENSA_JURIDICA",
  },
  "trabajo.gastos.otrosGastosArt19_2f": {
    etiqueta: "Otros gastos deducibles",
    simbolo: "OTROS_GASTOS",
  },
  "trabajo.gastos.otrosGastosArt19_2fLimitados": {
    etiqueta: "Otros gastos deducibles",
    simbolo: "OTROS_GASTOS",
  },
  "trabajo.gastos.movilidadGeografica": {
    etiqueta: "Incremento por movilidad",
    simbolo: "MOVILIDAD",
  },
  "trabajo.gastos.discapacidadTrabajadorActivo": {
    etiqueta: "Incremento por discapacidad",
    simbolo: "DISCAPACIDAD",
  },
}

/** `trabajo.gastos.cuotasSindicalesCentimos` → `CUOTAS_SINDICALES`. */
export const simboloDeClave = (clave: string): string => {
  const ultima = clave.split(".").at(-1) ?? clave
  return ultima
    .replace(/Centimos$/, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[^A-Za-z0-9_]/g, "_")
    .toUpperCase()
}

const sinParentesis = (texto: string) => texto.replace(/\s*\(.*\)\s*$/, "")

const etiquetaDeEntrada = (entrada: EntradaNodo) =>
  ENTRADAS_GASTOS_TRABAJO[entrada.clave]?.etiqueta ??
  sinParentesis(entrada.etiqueta)

/** Las entradas de los gastos del trabajo: todas las que suman, y la cotización siempre. */
const entradasGastosTrabajo = (
  nodo: NodoProcedencia
): ReadonlyArray<EntradaNodo> =>
  nodo.cifra.entradas.filter(
    (e) =>
      e.centimos !== null &&
      (e.centimos !== 0n ||
        e.origen === "catalogo" ||
        e.clave === "trabajo.gastos.cotizacionesSeguridadSocialCentimos")
  )

interface Contexto {
  readonly grafo: GrafoProcedencia
  readonly caso: Caso
  readonly filas: Array<Fila>
}

const base = {
  casilla: null,
  operador: null,
  unidad: "euros",
  grupo: null,
  abre: null,
  fuerte: false,
  antes: "nada",
  campo: null,
} as const satisfies Partial<Fila>

const filaNodo = (
  ctx: Contexto,
  id: IdNodoProcedencia,
  datos: Partial<Omit<Fila, "origen" | "centimos" | "clave">> & {
    etiqueta: string
    simbolo: string
  }
): boolean => {
  const nodo = ctx.grafo.porId[id]
  if (nodo === undefined) return false
  ctx.filas.push({
    ...base,
    casilla: nodo.casillaModelo100,
    ...datos,
    clave: id,
    centimos: nodo.cifra.centimos,
    origen: { _tag: "Nodo", nodo: id },
  })
  return true
}

const filaHecho = (
  ctx: Contexto,
  campo: Campo,
  alimenta: IdNodoProcedencia,
  datos: Partial<Omit<Fila, "origen" | "centimos" | "clave">> & {
    etiqueta: string
    simbolo: string
  }
) => {
  const valor = leerCampo(ctx.caso, campo)
  if (valor === null || ctx.grafo.porId[alimenta] === undefined) return
  ctx.filas.push({
    ...base,
    campo,
    unidad: campo === "hijos" ? "personas" : "euros",
    ...datos,
    clave: `campo:${campo}`,
    centimos: valor,
    origen: { _tag: "Hecho", campo, alimenta },
  })
}

const editable = (ctx: Contexto, campo: Campo): Campo | null =>
  leerCampo(ctx.caso, campo) === null ? null : campo

const grupoTrabajo = (ctx: Contexto) => {
  const gastos = ctx.grafo.porId["trabajo.gastos_deducibles"]
  if (
    gastos === undefined ||
    ctx.grafo.porId["trabajo.rendimiento_neto_reducido"] === undefined
  )
    return
  const grupo = "trabajo"
  filaNodo(ctx, "trabajo.rendimiento_integro", {
    etiqueta: "Salario bruto",
    simbolo: "SALARIO",
    grupo,
    campo: editable(ctx, "salario"),
  })
  // La cotización a cero no llega como entrada: la hoja la deja escribir igual.
  if (
    !gastos.cifra.entradas.some(
      (e) => e.clave === "trabajo.gastos.cotizacionesSeguridadSocialCentimos"
    )
  ) {
    filaHecho(ctx, "cotizacion", gastos.id, {
      etiqueta: "Cotizaciones",
      simbolo: "COTIZACIONES",
      operador: "−",
      grupo,
    })
  }
  for (const entrada of entradasGastosTrabajo(gastos)) {
    const conocida = ENTRADAS_GASTOS_TRABAJO[entrada.clave]
    ctx.filas.push({
      ...base,
      clave:
        conocida?.campo === undefined
          ? `entrada:${entrada.clave}`
          : `campo:${conocida.campo}`,
      etiqueta: etiquetaDeEntrada(entrada),
      simbolo: conocida?.simbolo ?? simboloDeClave(entrada.clave),
      operador: "−",
      centimos: entrada.centimos ?? 0n,
      grupo,
      campo:
        conocida?.campo === undefined ? null : editable(ctx, conocida.campo),
      origen: {
        _tag: "Entrada",
        nodo: "trabajo.gastos_deducibles",
        clave: entrada.clave,
      },
    })
  }
  filaNodo(ctx, "trabajo.reduccion_art20", {
    etiqueta: "Reducción del trabajo",
    simbolo: "REDUCCION",
    operador: "−",
    grupo,
  })
  filaNodo(ctx, "trabajo.rendimiento_neto_reducido", {
    etiqueta: "Rendimiento del trabajo",
    simbolo: "RENDIMIENTO_TRABAJO",
    operador: "=",
    abre: grupo,
    fuerte: true,
  })
}

const grupoActividad = (ctx: Contexto) => {
  const gastos = ctx.grafo.porId["actividad.gastos_deducibles"]
  if (
    gastos === undefined ||
    ctx.grafo.porId["actividad.rendimiento_neto_reducido"] === undefined
  )
    return
  const grupo = "actividad"
  const actividad = ctx.caso.actividad
  filaNodo(ctx, "actividad.ingresos", {
    etiqueta: "Ingresos de la actividad",
    simbolo: "INGRESOS",
    grupo,
    campo: editable(ctx, "actividad.ingresos"),
  })
  // Los gastos de una actividad creada en la hoja son sus dos hechos, que el
  // motor suma en un único nodo («gastos más cuotas RETA», art. 28.1).
  if (
    actividad !== null &&
    actividad.gastosCentimos + actividad.cuotasRetaCentimos ===
      gastos.cifra.centimos
  ) {
    filaHecho(ctx, "actividad.gastos", "actividad.gastos_deducibles", {
      etiqueta: "Gastos de la actividad",
      simbolo: "GASTOS",
      operador: "−",
      grupo,
    })
    filaHecho(ctx, "actividad.reta", "actividad.gastos_deducibles", {
      etiqueta: "Cuotas de autónomo",
      simbolo: "CUOTAS_RETA",
      operador: "−",
      grupo,
    })
  } else {
    filaNodo(ctx, "actividad.gastos_deducibles", {
      etiqueta: "Gastos deducibles",
      simbolo: "GASTOS",
      operador: "−",
      grupo,
    })
  }
  filaNodo(ctx, "actividad.dificil_justificacion", {
    etiqueta: "Gastos de difícil justificación",
    simbolo: "DIFICIL_JUSTIFICACION",
    operador: "−",
    grupo,
  })
  filaNodo(ctx, "actividad.rendimiento_neto", {
    etiqueta: "Rendimiento neto",
    simbolo: "RENDIMIENTO_NETO",
    operador: "=",
    grupo,
  })
  filaNodo(ctx, "actividad.rendimiento_neto_reducido", {
    etiqueta: "Rendimiento de la actividad",
    simbolo: "RENDIMIENTO_ACTIVIDAD",
    operador: "=",
    abre: grupo,
    fuerte: true,
  })
}

const grupoOtrasRentas = (ctx: Contexto) => {
  const nodo = ctx.grafo.porId["bases.base_imponible_general"]
  const entrada = nodo?.cifra.entradas.find(
    (e) => e.clave === "bases.otrasRentasGenerales"
  )
  const conAlquiler = tieneDespliegue(ctx.caso, "alquiler")
  if (
    nodo === undefined ||
    entrada === undefined ||
    (entrada.centimos === 0n && !conAlquiler)
  )
    return
  const grupo = "otras-rentas"
  if (conAlquiler) {
    filaHecho(ctx, "alquiler.ingresos", nodo.id, {
      etiqueta: "Ingresos del alquiler",
      simbolo: "INGRESOS_ALQUILER",
      grupo,
    })
    filaHecho(ctx, "alquiler.gastos", nodo.id, {
      etiqueta: "Gastos del alquiler",
      simbolo: "GASTOS_ALQUILER",
      grupo,
    })
  }
  ctx.filas.push({
    ...base,
    clave: "entrada:bases.otrasRentasGenerales",
    etiqueta:
      conAlquiler && soloAlquiler(ctx)
        ? "Rendimiento del alquiler"
        : "Otras rentas generales",
    simbolo: "OTRAS_RENTAS",
    operador: "=",
    centimos: entrada.centimos ?? 0n,
    abre: conAlquiler ? grupo : null,
    fuerte: true,
    origen: { _tag: "Entrada", nodo: nodo.id, clave: entrada.clave },
  })
}

/** El alquiler es la única renta general distinta del trabajo y la actividad. */
const soloAlquiler = (ctx: Contexto) => {
  const h = ctx.caso.entrada.declaracion.hechos
  return (
    h.capitalInmobiliario.length === 1 &&
    h.gananciasNoTransmision.length === 0 &&
    h.transmisiones.length === 0
  )
}

const bases = (ctx: Contexto) => {
  filaNodo(ctx, "bases.base_imponible_general", {
    etiqueta: "Base imponible general",
    simbolo: "BASE_IMPONIBLE",
    operador: "=",
    antes: "aire",
    fuerte: true,
  })
  const reduccion = ctx.grafo.porId["bases.reduccion_prevision_social"]
  const conPlan = tieneDespliegue(ctx.caso, "plan")
  if (reduccion !== undefined && (reduccion.cifra.centimos !== 0n || conPlan)) {
    filaHecho(ctx, "plan", reduccion.id, {
      etiqueta: "Aportaciones al plan",
      simbolo: "APORTACIONES",
      grupo: "plan",
    })
    filaNodo(ctx, reduccion.id, {
      etiqueta: "Reducción por plan de pensiones",
      simbolo: "REDUCCION_PLAN",
      operador: "−",
      abre: conPlan ? "plan" : null,
    })
  }
  filaNodo(ctx, "bases.base_liquidable_general", {
    etiqueta: "Base liquidable general",
    simbolo: "BASE_LIQUIDABLE",
    operador: "=",
    fuerte: true,
  })
  const ahorro = ctx.grafo.porId["bases.base_liquidable_ahorro"]
  const conAhorro = tieneDespliegue(ctx.caso, "ahorro")
  if (ahorro !== undefined && (ahorro.cifra.centimos !== 0n || conAhorro)) {
    const grupo = "ahorro"
    if (conAhorro) {
      filaHecho(ctx, "ahorro.intereses", "bases.base_imponible_ahorro", {
        etiqueta: "Intereses",
        simbolo: "INTERESES",
        grupo,
      })
      filaHecho(ctx, "ahorro.dividendos", "bases.base_imponible_ahorro", {
        etiqueta: "Dividendos",
        simbolo: "DIVIDENDOS",
        grupo,
      })
    }
    filaNodo(ctx, ahorro.id, {
      etiqueta: "Base liquidable del ahorro",
      simbolo: "BASE_AHORRO",
      operador: "=",
      abre: conAhorro ? grupo : null,
      fuerte: true,
    })
  }
}

const minimos = (ctx: Contexto) => {
  const grupo = "minimo"
  if (tieneDespliegue(ctx.caso, "hijos")) {
    filaHecho(ctx, "hijos", "minimos.estatal", {
      etiqueta: "Hijos",
      simbolo: "HIJOS",
      grupo,
    })
  }
  filaNodo(ctx, "minimos.autonomico", {
    etiqueta: "Mínimo autonómico",
    simbolo: "MINIMO_AUTONOMICO",
    grupo,
  })
  filaNodo(ctx, "minimos.en_base_general_estatal", {
    etiqueta: "Mínimo en la base estatal",
    simbolo: "MINIMO_EN_BASE",
    grupo,
  })
  filaNodo(ctx, "minimos.en_base_general_autonomico", {
    etiqueta: "Mínimo en la base autonómica",
    simbolo: "MINIMO_EN_BASE_AUTONOMICA",
    grupo,
  })
  filaNodo(ctx, "minimos.estatal", {
    etiqueta: "Mínimo personal y familiar",
    simbolo: "MINIMO",
    abre: grupo,
    antes: "aire",
    fuerte: true,
  })
}

const cuotaIntegra = (ctx: Contexto, gravamen: "estatal" | "autonomica") => {
  const estatal = gravamen === "estatal"
  const grupo = `cuota-${gravamen}`
  const sufijo = estatal ? "" : "_AUTONOMICA"
  // Los sumandos van encima de su total: con las dos cuotas abiertas, los de la autonómica
  // quedan justo debajo del total estatal, y sin su apellido se leen como su desglose.
  const escala = estatal ? "Escala estatal" : "Escala autonómica"
  filaNodo(
    ctx,
    estatal
      ? "cuota_general.escala_sobre_base_estatal"
      : "cuota_general.escala_sobre_base_autonomica",
    {
      etiqueta: `${escala} sobre la base`,
      simbolo: `GRAVAMEN_BASE${sufijo}`,
      grupo,
    }
  )
  filaNodo(ctx, estatal ? "cuota_ahorro.estatal" : "cuota_ahorro.autonomica", {
    etiqueta: `${escala} del ahorro`,
    simbolo: `GRAVAMEN_AHORRO${sufijo}`,
    operador: "+",
    grupo,
  })
  filaNodo(
    ctx,
    estatal
      ? "cuota_general.escala_sobre_minimo_estatal"
      : "cuota_general.escala_sobre_minimo_autonomica",
    {
      etiqueta: `${escala} sobre el mínimo`,
      simbolo: `GRAVAMEN_MINIMO${sufijo}`,
      operador: "−",
      grupo,
    }
  )
  filaNodo(
    ctx,
    estatal ? "cuota_integra.estatal" : "cuota_integra.autonomica",
    {
      etiqueta: estatal ? "Cuota íntegra estatal" : "Cuota íntegra autonómica",
      simbolo: estatal ? "CUOTA_ESTATAL" : "CUOTA_AUTONOMICA",
      operador: estatal ? null : "+",
      abre: grupo,
      antes: estatal ? "aire" : "nada",
      fuerte: true,
    }
  )
}

const deducciones = (ctx: Contexto) => {
  filaNodo(ctx, "deducciones.estatal_total", {
    etiqueta: "Deducciones estatales",
    simbolo: "DEDUCCIONES_ESTATALES",
    operador: "−",
  })
  filaNodo(ctx, "deducciones.autonomica_total", {
    etiqueta: "Deducciones autonómicas",
    simbolo: "DEDUCCIONES_AUTONOMICAS",
    operador: "−",
  })
}

/** Nombre corto de las deducciones de la cuota líquida total que la hoja conoce. */
const DEDUCCIONES_CUOTA_TOTAL: Readonly<
  Partial<Record<IdNodoProcedencia, { etiqueta: string; simbolo: string }>>
> = {
  [NODO_DEDUCCION_TRABAJO]: {
    etiqueta: "Deducción por rendimientos del trabajo",
    simbolo: "DEDUCCION_TRABAJO",
  },
}

/** Las deducciones que la cuota resultante resta de la cuota líquida total, si no son cero. */
const deduccionesCuotaTotal = (ctx: Contexto) => {
  const cierre = ctx.grafo.porId[FILA_CIERRE]
  if (cierre === undefined || cierre.propagacion._tag !== "Lineal") return
  for (const termino of cierre.propagacion.terminos) {
    const nodo = ctx.grafo.porId[termino.nodo]
    if (termino.signo !== -1n || nodo === undefined) continue
    if (nodo.cifra.centimos === 0n) continue
    const conocida = DEDUCCIONES_CUOTA_TOTAL[termino.nodo]
    filaNodo(ctx, termino.nodo, {
      etiqueta: conocida?.etiqueta ?? sinParentesis(nodo.etiqueta),
      simbolo: conocida?.simbolo ?? simboloDeClave(termino.nodo),
      operador: "−",
    })
  }
}

const pagos = (ctx: Contexto) => {
  const total = ctx.grafo.porId["cierre.total_pagos_a_cuenta"]
  if (total === undefined || total.propagacion._tag !== "Lineal") return
  const grupo = "pagos"
  for (const termino of total.propagacion.terminos) {
    const nodo = ctx.grafo.porId[termino.nodo]
    if (nodo === undefined) continue
    const trabajo = termino.nodo === "cierre.pagos_rendimientos_trabajo"
    if (!trabajo && nodo.cifra.centimos === 0n) continue
    if (
      trabajo &&
      nodo.cifra.centimos === 0n &&
      leerCampo(ctx.caso, "retenciones") === null
    )
      continue
    filaNodo(ctx, termino.nodo, {
      etiqueta: trabajo
        ? "Retenciones del trabajo"
        : sinParentesis(nodo.etiqueta),
      simbolo: trabajo ? "RETENCIONES" : simboloDeClave(termino.nodo),
      grupo,
      campo: trabajo ? editable(ctx, "retenciones") : null,
    })
  }
  filaNodo(ctx, total.id, {
    etiqueta: "Retenciones y pagos a cuenta",
    simbolo: "PAGOS_A_CUENTA",
    operador: "−",
    abre: grupo,
    fuerte: true,
  })
}

/** Filas de la hoja en orden de lectura: los sumandos encima de su total. */
export const filasDeLaHoja = (
  grafo: GrafoProcedencia,
  caso: Caso
): ReadonlyArray<Fila> => {
  const ctx: Contexto = { grafo, caso, filas: [] }
  grupoTrabajo(ctx)
  grupoActividad(ctx)
  grupoOtrasRentas(ctx)
  bases(ctx)
  minimos(ctx)
  cuotaIntegra(ctx, "estatal")
  cuotaIntegra(ctx, "autonomica")
  deducciones(ctx)
  deduccionesCuotaTotal(ctx)
  filaNodo(ctx, FILA_CIERRE, {
    etiqueta: "Cuota resultante",
    simbolo: "CUOTA_RESULTANTE",
    operador: "=",
    antes: "raya",
    fuerte: true,
  })
  pagos(ctx)
  const resultado = grafo.porId[FILA_RESULTADO]
  filaNodo(ctx, FILA_RESULTADO, {
    etiqueta: etiquetaResultado(resultado?.cifra.centimos ?? 0n),
    simbolo: "RESULTADO",
    operador: "=",
    fuerte: true,
  })
  return ctx.filas
}

export const etiquetaResultado = (centimos: bigint) =>
  centimos < 0n ? "A devolver" : centimos > 0n ? "A ingresar" : "Resultado"

export const visible = (fila: Fila, abiertos: ReadonlySet<string>) =>
  fila.grupo === null || abiertos.has(fila.grupo)
