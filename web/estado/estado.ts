/**
 * El estado de la página. Los hechos viven en una señal: cada cambio pide
 * una liquidación nueva y la hoja pinta siempre la última respuesta del
 * motor (`diferida`). Todo lo que se ve, incluidos los hechos editables, sale
 * de esa respuesta: la hoja puede ir un paso por detrás, nunca por delante.
 */
import { Effect, Exit } from "effect"
import {
  createContext,
  createEffect,
  createMemo,
  createSignal,
  createStore,
  isPending,
} from "solid-js"

import type { Residencia } from "@/lib/catalogo/esquema"
import type { IdNodoProcedencia } from "@/lib/dominio/irpf/auditoria/grafo-procedencia"
import type { MotorIrpf } from "@/lib/dominio/irpf/index"
import type { DeclaracionExterna } from "@/lib/dominio/irpf/auditoria/declaracion-externa"
import type { AnioFiscal } from "@/lib/dominio/normativa/anio-fiscal"

import {
  type Campo,
  type Caso,
  type Despliegue,
  type IdCaso,
  alternarDespliegue,
  conEjercicio,
  conResidencia,
  ejercicioDe,
  escribirCampo,
  residenciaDe,
} from "../modelo/caso"
import {
  type Auditoria,
  type Lectura,
  auditarLiquidacion,
  declaracionDeEjemplo,
} from "../modelo/auditoria"
import { casoInicial } from "../modelo/casos"
import { type Comparacion, type Referencia, comparar } from "../modelo/comparar"
import { derivadas } from "../modelo/derivadas"
import {
  type Fila,
  FILA_CIERRE,
  FILA_RESULTADO,
  GRUPOS_ABIERTOS_INICIALES,
  filasDeLaHoja,
  visible,
} from "../modelo/hoja"
import {
  filasDeFormula,
  formulaDeFila,
  formulaDeNodo,
  indices,
} from "../modelo/formula"
import {
  type Liquidado,
  type MotivoNoLiquidada,
  liquidarCaso,
  motivoDeFallo,
} from "../modelo/motor"
import {
  type EstadoUrl,
  type Externa,
  type Modo,
  type Tema,
  type Vista,
  cambiosDelCaso,
  casoDeUrl,
  escribirFragmento,
  leerFragmento,
  mismoCaso,
} from "../modelo/url"
import { diferida } from "./diferida"

export type Seleccion =
  | { readonly _tag: "Fila"; readonly fila: Fila }
  | { readonly _tag: "Nodo"; readonly nodo: IdNodoProcedencia }
  | { readonly _tag: "Derivada"; readonly id: "efectivo" | "marginal" | "neto" }

/**
 * Altura de la lente en un móvil, donde es una hoja que sube desde abajo:
 * plegada enseña solo la cifra elegida, media deja ver la hoja encima y
 * completa ocupa la pantalla. En un ordenador la lente siempre está entera.
 */
export type HojaMovil = "plegada" | "media" | "completa"

export interface Ui {
  sel: string | null
  abiertos: Array<string>
  cmp: Referencia | null
  tema: Tema
  vista: Vista
  modo: Modo
  /** Cita abierta en la hoja del BOE: `nodo|índice`. */
  boe: string | null
  /** Declaración que se contrasta en Auditar. */
  ext: Externa | null
}

/** La declaración de ejemplo se genera con el motor la primera vez que se pide. */
type Ejemplo =
  | { readonly _tag: "Lista"; readonly declaracion: DeclaracionExterna }
  | { readonly _tag: "Fallida"; readonly motivo: MotivoNoLiquidada }

/** Una liquidación con la carga de caso de la que sale. */
interface Respuesta {
  readonly carga: number
  readonly resultado: Liquidado
  /** Comparación hecha sobre el mismo caso: las dos columnas nunca mezclan peticiones. */
  readonly comparacion: Comparacion | null
}

interface Pedido {
  readonly caso: Caso
  readonly carga: number
  readonly referencia: Referencia | null
}

/** Liquida el caso y, si hay referencia, lo compara. Nunca falla: un error del motor es un estado. */
const fotograma = Effect.fn("hoja.fotograma")(function* (pedido: Pedido) {
  const salida = yield* Effect.exit(liquidarCaso(pedido.caso))
  const resultado: Liquidado = Exit.isSuccess(salida)
    ? salida.value
    : {
        _tag: "NoLiquidada",
        caso: pedido.caso,
        motivo: motivoDeFallo(salida.cause),
      }
  if (resultado._tag !== "Liquidada" || pedido.referencia === null) {
    return {
      carga: pedido.carga,
      resultado,
      comparacion: null,
    } satisfies Respuesta
  }
  const referencia = pedido.referencia
  const otra = yield* Effect.exit(
    comparar(pedido.caso, referencia, resultado.precargas.retencion)
  )
  const comparacion: Comparacion = Exit.isSuccess(otra)
    ? otra.value
    : { _tag: "NoLiquidada", referencia, motivo: motivoDeFallo(otra.cause) }
  return { carga: pedido.carga, resultado, comparacion } satisfies Respuesta
})

/**
 * La referencia que admite el caso: un ejercicio anterior al suyo u otra
 * comunidad. Un enlace, el historial o un caso nuevo pueden traer otra.
 */
const referenciaPara = (
  caso: Caso,
  cmp: Referencia | null
): Referencia | null =>
  cmp === null ||
  (cmp._tag === "Ejercicio"
    ? cmp.anio < ejercicioDe(caso)
    : cmp.residencia !== residenciaDe(caso))
    ? cmp
    : null

const temaDelSistema = (): Tema =>
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "oscuro"
    : "claro"

export const crearEstado = (motor: MotorIrpf) => {
  const url = leerFragmento(window.location.hash)
  const inicial = casoDeUrl(url)
  const cmpInicial = referenciaPara(inicial, url.cmp)
  const [caso, setCaso] = createSignal<Caso>(inicial)
  // Cada caso cargado del menú o de un JSON abre una carga nueva: una
  // liquidación fallida sólo conserva en pantalla la anterior de su carga.
  const [carga, setCarga] = createSignal(0)
  const [ui, setUi] = createStore<Ui>({
    sel: url.sel,
    abiertos: [...(url.abre ?? GRUPOS_ABIERTOS_INICIALES)],
    cmp: cmpInicial,
    tema: url.tema ?? temaDelSistema(),
    vista: url.vista,
    modo: url.modo,
    boe: url.boe,
    ext: url.ext,
  })
  const [temaElegido, setTemaElegido] = createSignal(url.tema !== null)
  const [hojaMovil, setHojaMovil] = createSignal<HojaMovil>(
    url.modo === "auditar" && url.ext !== null ? "media" : "plegada"
  )

  const respuesta = diferida(
    (): Pedido => ({ caso: caso(), carga: carga(), referencia: ui.cmp }),
    (pedido) => motor.runtime.runPromise(fotograma(pedido))
  )

  /** El último fotograma con liquidación correcta de esta carga. */
  const ultima = createMemo<{
    readonly carga: number
    readonly l: Liquidado & { _tag: "Liquidada" }
    readonly comparacion: Comparacion | null
  } | null>((previa) => {
    const { carga: n, resultado, comparacion } = respuesta()
    if (resultado._tag === "Liquidada")
      return { carga: n, l: resultado, comparacion }
    return previa !== undefined && previa !== null && previa.carga === n
      ? previa
      : null
  })
  const vigente = () => ultima()?.l ?? null
  const comparacion = () => ultima()?.comparacion ?? null

  const fallo = createMemo(() => {
    const { resultado } = respuesta()
    return resultado._tag === "NoLiquidada" ? resultado.motivo : null
  })
  const recalculando = () => isPending(() => respuesta())

  const filas = createMemo(() => {
    const l = vigente()
    return l === null ? [] : filasDeLaHoja(l.grafo, l.casoEfectivo)
  })
  const ix = createMemo(() => {
    const l = vigente()
    return l === null ? null : indices(l.grafo, filas(), l.deduccionTrabajo)
  })
  const abiertos = createMemo(() => new Set(ui.abiertos))
  const filasVisibles = createMemo(() =>
    filas().filter((f) => visible(f, abiertos()))
  )

  const seleccion = createMemo((): Seleccion | null => {
    const l = vigente()
    if (l === null) return null
    const sel = ui.sel
    if (sel?.startsWith("derivada:") === true) {
      const id = sel.slice("derivada:".length)
      if (id === "efectivo" || id === "marginal" || id === "neto")
        return { _tag: "Derivada", id }
    }
    if (sel?.startsWith("nodo:") === true) {
      const id = sel.slice("nodo:".length) as IdNodoProcedencia
      const porFila = filas().find(
        (f) => f.origen._tag === "Nodo" && f.origen.nodo === id
      )
      if (porFila !== undefined) return { _tag: "Fila", fila: porFila }
      if (l.grafo.porId[id] !== undefined) return { _tag: "Nodo", nodo: id }
    }
    const fila =
      filas().find((f) => f.clave === sel) ??
      filas().find((f) => f.clave === FILA_CIERRE)
    return fila === undefined ? null : { _tag: "Fila", fila }
  })

  const formula = createMemo(() => {
    const s = seleccion()
    const indice = ix()
    const l = vigente()
    if (s === null || indice === null || l === null) return null
    if (s._tag === "Fila") return formulaDeFila(s.fila, indice)
    if (s._tag === "Nodo") {
      const nodo = l.grafo.porId[s.nodo]
      return nodo === undefined ? null : formulaDeNodo(nodo, indice)
    }
    return null
  })

  const cifrasDerivadas = createMemo(() => {
    const l = vigente()
    return l === null ? null : derivadas(l.grafo, l.casoEfectivo, l.marginal)
  })

  /**
   * Color de cada fila que entra en la cifra elegida, en orden de aparición:
   * el mismo para su chip en la fórmula, su carril y su importe en la hoja.
   */
  const colores = createMemo(() => {
    const mapa = new Map<string, string>()
    const s = seleccion()
    const claves: Array<string> = []
    if (s?._tag === "Derivada") {
      const d = cifrasDerivadas()?.[s.id]
      if (d?._tag === "Calculada") {
        for (const parte of [...d.ingresos, ...d.gastos, d.cuota])
          if (parte.fila !== null) claves.push(parte.fila)
      }
    } else {
      const f = formula()
      if (f !== null)
        for (const fila of filasDeFormula(f)) claves.push(fila.clave)
    }
    for (const clave of claves)
      if (!mapa.has(clave)) mapa.set(clave, `v${(mapa.size % 6) + 1}`)
    return mapa
  })

  // ─── Auditar ─────────────────────────────────────────────────────────────

  const [ejemplo, setEjemplo] = createSignal<Ejemplo | null>(null)
  /** Una declaración propia: sólo en memoria, nunca en la URL ni fuera del navegador. */
  const [propia, setPropia] = createSignal<{
    readonly declaracion: unknown
    /** Llegó con sus hechos: sólo se contrasta con el caso en JSON que trajo. */
    readonly conCaso: boolean
  } | null>(null)
  /**
   * El caso en JSON de esta pestaña tal como quedó al salir de él: la URL no
   * lo lleva, y Atrás y Adelante lo reponen de aquí.
   */
  let jsonEnMemoria: Caso | null = null
  const salirDelCaso = () => {
    const actual = caso()
    if (actual.id === "json") jsonEnMemoria = actual
  }
  let generandoEjemplo = false
  createEffect(
    () => ui.ext === "ejemplo" && ejemplo() === null,
    (falta) => {
      if (!falta || generandoEjemplo) return
      generandoEjemplo = true
      void motor.runtime
        .runPromiseExit(declaracionDeEjemplo())
        .then((salida) =>
          setEjemplo(
            Exit.isSuccess(salida)
              ? { _tag: "Lista", declaracion: salida.value }
              : { _tag: "Fallida", motivo: motivoDeFallo(salida.cause) }
          )
        )
    }
  )

  /** Lo que hay que contrastar ahora mismo, si hay algo. */
  const externa = createMemo(
    ():
      | { readonly _tag: "Declaracion"; readonly declaracion: unknown }
      | { readonly _tag: "Preparando" }
      | { readonly _tag: "Fallida"; readonly motivo: MotivoNoLiquidada }
      | null => {
      if (ui.ext === "propia") {
        const p = propia()
        if (p === null || (p.conCaso && caso().id !== "json")) return null
        return { _tag: "Declaracion", declaracion: p.declaracion }
      }
      if (ui.ext !== "ejemplo") return null
      const e = ejemplo()
      if (e === null) return { _tag: "Preparando" }
      return e._tag === "Lista"
        ? { _tag: "Declaracion", declaracion: e.declaracion }
        : e
    }
  )

  /**
   * La auditoría de la liquidación que pinta la hoja: misma liquidación y
   * mismo grafo, así que la columna de la ley y el veredicto nunca se
   * desfasan.
   */
  const auditoria = createMemo((): Auditoria | null => {
    if (ui.modo !== "auditar") return null
    // Mientras llega la liquidación de un caso recién cargado, la que hay en
    // pantalla es la del anterior: contrastarla con la declaración nueva
    // daría un veredicto, y una casilla elegida, que no son de este caso.
    const u = ultima()
    const e = externa()
    if (u === null || u.carga !== carga() || e?._tag !== "Declaracion")
      return null
    return auditarLiquidacion(u.l.liquidacion, u.l.grafo, e.declaracion)
  })

  // Al traer una declaración, o al abrir un enlace de Auditar sin casilla
  // elegida, la lente se abre en la primera casilla que se aparta de la ley
  // (o en el resultado, si coincide).
  let elegirRaiz =
    url.modo === "auditar" && url.ext !== null && url.sel === null
  createEffect(
    () => [auditoria(), filas()] as const,
    ([a, enLaHoja]) => {
      if (!elegirRaiz || a === null) return
      elegirRaiz = false
      if (a._tag !== "Auditada") return
      const raiz = a.resultado.divergenciasRaiz[0]?.nodo.id
      const destino = raiz ?? FILA_RESULTADO
      const fila = enLaHoja.find(
        (f) => f.origen._tag === "Nodo" && f.origen.nodo === destino
      )
      setUi((u) => {
        u.sel = fila?.clave ?? `nodo:${destino}`
        if (fila?.grupo != null && !u.abiertos.includes(fila.grupo))
          u.abiertos.push(fila.grupo)
      })
    }
  )

  // ─── Acciones ────────────────────────────────────────────────────────────

  const nuevaCarga = (nuevo: Caso) => {
    salirDelCaso()
    // Una declaración que vino con sus hechos no se contrasta con los de otro caso.
    const sinSusHechos = propia()?.conCaso === true && nuevo.id !== "json"
    setCaso(nuevo)
    setCarga((n) => n + 1)
    setUi((u) => {
      if (sinSusHechos && u.ext === "propia") u.ext = null
      u.sel = null
      u.abiertos = [...GRUPOS_ABIERTOS_INICIALES]
      u.boe = null
      u.cmp = referenciaPara(nuevo, u.cmp)
    })
  }

  const acciones = {
    cargarCaso: (id: Exclude<IdCaso, "json">) => nuevaCarga(casoInicial(id)),
    cargarJson: (nuevo: Caso) => {
      // Otros hechos en JSON: la declaración que vino con los anteriores ya no tiene con qué contrastarse.
      if (propia()?.conCaso === true) {
        setPropia(null)
        setUi((u) => void (u.ext = u.ext === "propia" ? null : u.ext))
      }
      nuevaCarga(nuevo)
    },
    cambiarCampo: (campo: Campo, valor: bigint) =>
      setCaso((c) => escribirCampo(c, campo, valor)),
    alternarDespliegue: (despliegue: Despliegue, grupo: string | null) => {
      setCaso((c) => alternarDespliegue(c, despliegue))
      if (grupo !== null)
        setUi(
          (u) => void (u.abiertos.includes(grupo) || u.abiertos.push(grupo))
        )
    },
    cambiarResidencia: (residencia: Residencia) => {
      const nuevo = conResidencia(caso(), residencia)
      setCaso(nuevo)
      setUi((u) => void (u.cmp = referenciaPara(nuevo, u.cmp)))
    },
    cambiarEjercicio: (ejercicio: AnioFiscal) => {
      const nuevo = conEjercicio(caso(), ejercicio)
      setCaso(nuevo)
      setUi((u) => void (u.cmp = referenciaPara(nuevo, u.cmp)))
    },
    seleccionar: (clave: string, grupo: string | null = null) =>
      setUi((u) => {
        u.sel = clave
        if (grupo !== null && !u.abiertos.includes(grupo))
          u.abiertos.push(grupo)
      }),
    /** Sube la lente si estaba plegada: tocar una cifra enseña su procedencia. */
    mostrarLente: () => setHojaMovil((h) => (h === "plegada" ? "media" : h)),
    cambiarLente: (h: HojaMovil) => setHojaMovil(h),
    alternarGrupo: (grupo: string) =>
      setUi((u) => {
        u.abiertos = u.abiertos.includes(grupo)
          ? u.abiertos.filter((g) => g !== grupo)
          : [...u.abiertos, grupo]
      }),
    comparar: (referencia: Referencia | null) =>
      setUi((u) => void (u.cmp = referencia)),
    alternarTema: () => {
      setTemaElegido(true)
      setUi((u) => void (u.tema = u.tema === "oscuro" ? "claro" : "oscuro"))
    },
    cambiarVista: (vista: Vista) => setUi((u) => void (u.vista = vista)),
    cambiarModo: (modo: Modo) => setUi((u) => void (u.modo = modo)),
    abrirBoe: (nodo: string, indice: number) =>
      setUi((u) => void (u.boe = `${nodo}|${indice}`)),
    /**
     * Cerrar la hoja del BOE deshace la entrada del historial que abrió: es
     * lo mismo que pulsar Atrás. Abierta desde un enlace, se cierra en sitio.
     */
    cerrarBoe: () => {
      if (ui.boe === null) return
      if (esEntradaDelBoe(window.history.state)) window.history.back()
      else setUi((u) => void (u.boe = null))
    },
    usarEjemplo: () => {
      nuevaCarga(casoInicial("plan"))
      elegirRaiz = true
      setHojaMovil("media")
      setUi((u) => {
        u.modo = "auditar"
        u.ext = "ejemplo"
      })
    },
    /** Una declaración leída en este navegador, con o sin sus hechos. */
    traerDeclaracion: (lectura: Exclude<Lectura, { _tag: "NoLeida" }>) => {
      if (lectura._tag === "ConCaso") nuevaCarga(lectura.caso)
      setPropia({
        declaracion: lectura.declaracion,
        conCaso: lectura._tag === "ConCaso",
      })
      elegirRaiz = true
      setHojaMovil("media")
      setUi((u) => {
        u.modo = "auditar"
        u.ext = "propia"
      })
    },
    quitarDeclaracion: () => {
      setPropia(null)
      setUi((u) => void (u.ext = null))
    },
    restaurar: (hash: string) => {
      const estado = leerFragmento(hash)
      let vigente = caso()
      if (!mismoCaso(hash, ultimoFragmento)) {
        salirDelCaso()
        vigente =
          estado.caso === "json" && jsonEnMemoria !== null
            ? jsonEnMemoria
            : casoDeUrl(estado)
        setCaso(vigente)
        setCarga((n) => n + 1)
      }
      ultimoFragmento = hash
      if (
        estado.modo === "auditar" &&
        estado.ext !== null &&
        estado.sel === null
      )
        elegirRaiz = true
      const cmp = referenciaPara(vigente, estado.cmp)
      // Una referencia inválida se limpia en la misma entrada: Adelante sigue donde estaba.
      if (JSON.stringify(cmp) !== JSON.stringify(estado.cmp))
        anterior = { ...estado, cmp }
      setUi((u) => {
        u.sel = estado.sel
        u.abiertos = [...(estado.abre ?? GRUPOS_ABIERTOS_INICIALES)]
        u.cmp = cmp
        u.vista = estado.vista
        u.modo = estado.modo
        u.boe = estado.boe
        u.ext = estado.ext
        if (estado.tema !== null) u.tema = estado.tema
      })
      if (estado.tema !== null) setTemaElegido(true)
    },
  }

  // ─── Tema y fragmento de la URL ──────────────────────────────────────────

  createEffect(
    () => ui.tema,
    (tema) => {
      document.documentElement.dataset.tema = tema
    }
  )

  const fragmento = createMemo((): EstadoUrl => {
    const c = caso()
    return {
      caso: c.id,
      ...cambiosDelCaso(c),
      sel: ui.sel,
      abre:
        ui.abiertos.length === GRUPOS_ABIERTOS_INICIALES.length &&
        GRUPOS_ABIERTOS_INICIALES.every((g) => ui.abiertos.includes(g))
          ? null
          : [...ui.abiertos].sort(),
      // Una copia de la tienda: el efecto que escribe la URL compara y lee
      // valores, no la tienda fuera de su seguimiento.
      cmp: ui.cmp === null ? null : { ...ui.cmp },
      tema: temaElegido() ? ui.tema : null,
      vista: ui.vista,
      modo: ui.modo,
      boe: ui.boe,
      ext: ui.ext,
    }
  })
  // Una referencia inválida de la URL se limpia sin crear otra entrada en el historial.
  let anterior: EstadoUrl = { ...url, cmp: cmpInicial }
  /** El fragmento que refleja el estado: el último escrito o restaurado. */
  let ultimoFragmento = window.location.hash
  createEffect(
    () => fragmento(),
    (estado) => {
      const texto = escribirFragmento(estado)
      if (
        texto === window.location.hash ||
        (texto === "" && window.location.hash === "")
      ) {
        anterior = estado
        ultimoFragmento = window.location.hash
        return
      }
      // Navegar entre casos, vistas, comparaciones o declaraciones crea una
      // entrada en el historial, y también abrir la hoja del BOE: Atrás la
      // cierra. Cambiar de cita dentro de la hoja, cerrarla, seleccionar o
      // editar no.
      const abreBoe = anterior.boe === null && estado.boe !== null
      const navega =
        estado.caso !== anterior.caso ||
        estado.modo !== anterior.modo ||
        estado.vista !== anterior.vista ||
        estado.ext !== anterior.ext ||
        abreBoe ||
        JSON.stringify(estado.cmp) !== JSON.stringify(anterior.cmp)
      const destino = `${window.location.pathname}${window.location.search}${texto}`
      if (navega)
        window.history.pushState(abreBoe ? ENTRADA_BOE : null, "", destino)
      else window.history.replaceState(window.history.state, "", destino)
      anterior = estado
      ultimoFragmento = texto
    }
  )

  return {
    motor,
    caso,
    /** Cuenta las cargas de un caso nuevo: editar una cifra no la cambia. */
    carga,
    ui,
    hojaMovil,
    acciones,
    respuesta,
    vigente,
    fallo,
    recalculando,
    filas,
    filasVisibles,
    abiertos,
    seleccion,
    formula,
    colores,
    derivadas: cifrasDerivadas,
    comparacion,
    indices: ix,
    externa,
    auditoria,
  }
}

/** Marca de la entrada del historial que abre la hoja del BOE. */
const ENTRADA_BOE = { irobopf: "boe" } as const
const esEntradaDelBoe = (estado: unknown) =>
  typeof estado === "object" &&
  estado !== null &&
  (estado as { irobopf?: unknown }).irobopf === "boe"

export type Estado = ReturnType<typeof crearEstado>

export const ContextoEstado = createContext<Estado>()
