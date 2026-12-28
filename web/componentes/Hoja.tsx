/**
 * La hoja: una fila por casilla en el orden del cálculo, con su operador y su
 * importe. Es un `treegrid` de las APG: las flechas arriba y abajo mueven la
 * selección, derecha y izquierda abren y cierran grupos, Intro entra en el
 * hecho editable de la fila o abre su primera cita.
 */
import type { JSX } from "@solidjs/web"
import {
  For,
  Show,
  createEffect,
  createMemo,
  createSignal,
  onSettled,
  useContext,
} from "solid-js"

import type { Residencia } from "@/lib/catalogo/esquema"
import { aniosFiscalesLegacy } from "@/lib/dominio/normativa/anio-fiscal"

import {
  DESPLIEGUES,
  type Despliegue,
  despliegueEditable,
  conSupuestoDeCiudad,
  ejercicioDe,
  residenciaDe,
  tieneDespliegue,
} from "../modelo/caso"
import type { CasillaContrastada } from "../modelo/auditoria"
import {
  type Referencia,
  celda,
  celdaAuditada,
  fraseDelResultado,
  lecturaDelResultado,
  mismaReferencia,
} from "../modelo/comparar"
import type { Derivada, IdDerivada } from "../modelo/derivadas"
import { conEuro, formatearEuros, formatearPorcentaje } from "../modelo/dinero"
import { type Fila, FILA_RESULTADO } from "../modelo/hoja"
import type { MotivoNoLiquidada } from "../modelo/motor"
import {
  COMUNIDADES,
  DESCRIPCIONES_DERIVADAS,
  SUPUESTO_RESIDENCIA,
  textoDelMotor,
  tituloMotivo,
} from "../modelo/textos"
import { ContextoEstado } from "../estado/estado"
import { aria } from "./aria"
import { Cifra } from "./Cifra"
import { Termino } from "./Glosario"
import { IconoAbajo, IconoPlegar } from "./iconos"
import { type ElementoMenu, MenuBoton } from "./Menu"
import { Pista, crearPista } from "./Pista"

const RESIDENCIAS = Object.keys(COMUNIDADES) as ReadonlyArray<Residencia>

/** Grupo que abre cada despliegue al añadirlo. */
const GRUPO_DESPLIEGUE: Readonly<Record<Despliegue, string>> = {
  hijos: "minimo",
  alquiler: "otras-rentas",
  actividad: "actividad",
  ahorro: "ahorro",
  plan: "plan",
}

const PALETA: Readonly<
  Record<Despliegue, { readonly texto: string; readonly detalle: string }>
> = {
  hijos: { texto: "Hijos", detalle: "Mínimo por descendientes" },
  alquiler: {
    texto: "Alquiler",
    detalle: "Un inmueble que no es vivienda, con sus ingresos y gastos",
  },
  actividad: {
    texto: "Actividad económica",
    detalle: "Estimación directa simplificada, con cuota de autónomo",
  },
  ahorro: {
    texto: "Intereses y dividendos",
    detalle: "Base del ahorro, con su propia escala",
  },
  plan: {
    texto: "Plan de pensiones",
    detalle: "Reduce la base general hasta su límite",
  },
}

export const nombreReferencia = (referencia: Referencia) =>
  referencia._tag === "Ejercicio"
    ? String(referencia.anio)
    : COMUNIDADES[referencia.residencia]

/** Lo que el motor dice de un error, sin sus claves internas. */
export const DetalleMotivo = (props: {
  readonly motivo: MotivoNoLiquidada
}) => (
  <For each={props.motivo.campos}>
    {(campo) => <span>{textoDelMotor(campo.valor)}</span>}
  </For>
)

const textoDerivada = (d: Derivada) =>
  d._tag === "NoDisponible"
    ? "–"
    : d.valor._tag === "Porcentaje"
      ? formatearPorcentaje(d.valor.exacto)
      : conEuro(formatearEuros(d.valor.centimos))

/**
 * Ancho en píxeles de un importe en Public Sans con cifras tabulares, medido
 * en Chromium: cada cifra ocupa 0,701 em, el punto y la coma 0,3 em y el
 * signo 0,555 em. Las columnas se ajustan al importe más largo, nunca lo cortan.
 */
const anchoImporte = (texto: string, px: number) => {
  let em = 0
  for (const c of texto)
    em += /\d/.test(c) ? 0.701 : c === "." || c === "," ? 0.3 : 0.555
  return em * px
}
/**
 * Relleno y borde del importe y aire de la celda: 10 + 10 + 3 + 4 en la
 * cifra propia, que se recuadra al elegirla, y 6 + 6 + 3 + 4 en las demás.
 */
const AIRE = { c1: 27, c2: 19, c3: 19 } as const
/**
 * Mínimos de cada columna: el campo de edición (118 px) en la primera,
 * 99.999,99 en la de referencia y ±9.999,99 en la diferencia. Por debajo de
 * esos importes el ancho no cambia mientras se edita: la hoja no se mueve.
 */
const MINIMOS = { c1: 122, c2: 96, c3: 89 } as const
/** El texto de un menú con su flecha pegada a la última palabra: la flecha nunca queda sola en una línea. */
const ConFlecha = (props: { readonly texto: string }) => {
  const partes = () => {
    const i = props.texto.lastIndexOf(" ")
    return i < 0
      ? { inicio: "", ultima: props.texto }
      : {
          inicio: props.texto.slice(0, i + 1),
          ultima: props.texto.slice(i + 1),
        }
  }
  return (
    <>
      {partes().inicio}
      <span class="sin-corte">
        {partes().ultima}
        <IconoAbajo />
      </span>
    </>
  )
}

/** Relleno derecho de la cabecera de una columna (`.col-cab`). */
const AIRE_CABECERA = 14
/** Holgura de redondeo del rótulo más largo: sin ella parte línea por un píxel. */
const HOLGURA_ROTULO = 2
/** Carril, operador y relleno derecho de la hoja: lo que no es rótulo ni cifra. */
const FIJO_FILA = 38 + 22 + 22

type Columna = "c1" | "c2" | "c3"

/**
 * La cabecera de una columna de cifras. Su texto mide lo que ocupa en una
 * línea, hasta un tope (`.col-txt`); la hoja ensancha la columna a esa
 * medida para que el rótulo no se parta. Un nombre más largo que el tope,
 * como el de quien declara, sí pasa a dos líneas.
 */
const ColCab = (props: {
  readonly columna: Columna
  readonly medir: (columna: Columna, ancho: number) => void
  readonly children: JSX.Element
}) => {
  let texto: HTMLDivElement | undefined
  // Lo que mide en una línea, con una copia invisible: el texto que se ve
  // puede estar partido porque la columna aún no se ha ensanchado.
  const natural = (el: HTMLElement) => {
    const copia = el.cloneNode(true) as HTMLElement
    copia.classList.add("col-txt--medida")
    copia.removeAttribute("id")
    el.after(copia)
    const ancho = copia.getBoundingClientRect().width
    copia.remove()
    return ancho
  }
  onSettled(() => {
    if (texto === undefined) return
    const el = texto
    // Mide de nuevo cuando cambia el texto o la columna, y cuando llega la
    // letra: un texto ya partido no cambia de caja al cargarse la fuente.
    const medir = () => props.medir(props.columna, natural(el))
    const observador = new ResizeObserver(medir)
    observador.observe(el)
    document.fonts.addEventListener("loadingdone", medir)
    return () => {
      document.fonts.removeEventListener("loadingdone", medir)
      observador.disconnect()
      props.medir(props.columna, 0)
    }
  })
  return (
    <div class="col-cab">
      <div class="col-txt" ref={(el) => (texto = el)}>
        {props.children}
      </div>
    </div>
  )
}

export const Hoja = () => {
  const estado = useContext(ContextoEstado)
  const filas = new Map<string, HTMLDivElement>()
  let cuerpo: HTMLDivElement | undefined
  let carril: SVGSVGElement | undefined
  let trazado = ""

  const ejercicio = () => {
    const l = estado.vigente()
    return l === null ? ejercicioDe(estado.caso()) : ejercicioDe(l.caso)
  }
  const residencia = () => {
    const l = estado.vigente()
    return l === null ? residenciaDe(estado.caso()) : residenciaDe(l.caso)
  }
  const enAuditoria = () => estado.ui.modo === "auditar"
  const comparada = createMemo(() => {
    const c = estado.comparacion()
    return c?._tag === "Comparada" && !enAuditoria() ? c : null
  })
  const auditada = createMemo(() => {
    const a = estado.auditoria()
    return a?._tag === "Auditada" ? a : null
  })
  const contrastada = (fila: Fila): CasillaContrastada | null =>
    fila.origen._tag === "Nodo"
      ? (auditada()?.porNodo.get(fila.origen.nodo) ?? null)
      : null
  const dosColumnas = () => comparada() !== null || auditada() !== null
  const selClave = createMemo(() => {
    const s = estado.seleccion()
    return s?._tag === "Fila" ? s.fila.clave : null
  })
  const enfocable = createMemo(
    () => selClave() ?? estado.filasVisibles()[0]?.clave ?? null
  )
  /** Las tres cifras de una fila: la suya, la de referencia y la diferencia. */
  const valoresDe = (f: Fila) => {
    if (auditada() !== null)
      return celdaAuditada(f, contrastada(f)?.externo ?? null)
    const ref = comparada()?.porFila.get(f.clave)
    return celda(f, ref === undefined ? null : ref.centimos)
  }
  /** La diferencia del resultado dicha en palabras, con aquello frente a lo que se lee. */
  const lecturaDe = (f: Fila): string | null => {
    if (f.clave !== FILA_RESULTADO) return null
    const a = auditada()
    const c = comparada()
    const externo = contrastada(f)?.externo
    const referencia = c?.porFila.get(f.clave)?.centimos
    const [lectura, frente] =
      a !== null && externo !== undefined
        ? [lecturaDelResultado(externo, f.centimos), "que según la ley"]
        : c !== null && referencia !== undefined
          ? [
              lecturaDelResultado(f.centimos, referencia),
              c.referencia._tag === "Ejercicio"
                ? `que con las reglas de ${c.referencia.anio}`
                : `que en ${COMUNIDADES[c.referencia.residencia]}`,
            ]
          : [null, ""]
    return lectura === null
      ? null
      : `${fraseDelResultado(lectura, conEuro(formatearEuros(lectura.centimos)))} ${frente}`
  }
  const formatoDe = (f: Fila, centimos: bigint) =>
    f.unidad === "personas" ? centimos.toString() : formatearEuros(centimos)
  /** Ancho de cada columna de cifras, del importe más largo que enseña. */
  const [cabeceras, setCabeceras] = createSignal<Record<Columna, number>>({
    c1: 0,
    c2: 0,
    c3: 0,
  })
  const medirCabecera = (columna: Columna, ancho: number) =>
    setCabeceras((c) =>
      c[columna] === ancho ? c : { ...c, [columna]: Math.ceil(ancho) }
    )
  const [anchoHoja, setAnchoHoja] = createSignal(0)
  /**
   * Lo que mide en una línea el rótulo más largo de las filas visibles. Las
   * cabeceras solo se ensanchan con lo que sobra después: una cabecera que
   * no cabe parte línea, un rótulo de fila no.
   */
  const [rotuloMaximo, setRotuloMaximo] = createSignal(0)
  let rotuloMedido = 0
  const medirRotulos = () => {
    // Todas las copias a la vez: una sola maquetación para medirlas.
    const copias: Array<HTMLElement> = []
    for (const fila of filas.values()) {
      const rot = fila.querySelector<HTMLElement>(".rot")
      if (rot === null || !rot.isConnected) continue
      const copia = rot.cloneNode(true) as HTMLElement
      copia.classList.add("rot--medida")
      rot.after(copia)
      copias.push(copia)
    }
    const medidas = copias.map((c) => c.getBoundingClientRect().width)
    for (const c of copias) c.remove()
    const medido = Math.ceil(Math.max(0, ...medidas))
    if (medido !== rotuloMedido) setRotuloMaximo((rotuloMedido = medido))
  }
  const anchos = createMemo(() => {
    const a: { c1: number; c2: number; c3: number } = { ...MINIMOS }
    for (const f of estado.filasVisibles()) {
      const v = valoresDe(f)
      a.c1 = Math.max(
        a.c1,
        anchoImporte(formatoDe(f, v.principal), 15) + AIRE.c1
      )
      if (v.referencia !== null)
        a.c2 = Math.max(
          a.c2,
          anchoImporte(formatoDe(f, v.referencia), 14) + AIRE.c2
        )
      if (v.diferencia !== null && v.diferencia !== 0n)
        a.c3 = Math.max(
          a.c3,
          anchoImporte(formatearEuros(v.diferencia, { signo: "siempre" }), 13) +
            AIRE.c3
        )
    }
    // Las cabeceras se ensanchan con lo que dejan libre las cifras y los rótulos.
    const cab = cabeceras()
    const columnas = ["c1", "c2", "c3"] as const
    const falta = columnas.map((c) =>
      cab[c] > 0 ? Math.max(0, cab[c] + AIRE_CABECERA - a[c]) : 0
    )
    // Sin medir aún los rótulos, ninguna cabecera se ensancha.
    let libre =
      rotuloMaximo() === 0
        ? 0
        : Math.max(
            0,
            anchoHoja() -
              FIJO_FILA -
              (rotuloMaximo() + HOLGURA_ROTULO) -
              a.c1 -
              a.c2 -
              a.c3
          )
    // Primero la cabecera a la que menos le falta: caben enteras las más posibles.
    for (const i of [0, 1, 2].sort((x, y) => falta[x]! - falta[y]!)) {
      const dado = Math.min(falta[i]!, libre)
      a[columnas[i]!] += dado
      libre -= dado
    }
    return {
      "--c1": `${Math.ceil(a.c1)}px`,
      "--c2": dosColumnas() ? `${Math.ceil(a.c2)}px` : "0px",
      "--c3": dosColumnas() ? `${Math.ceil(a.c3)}px` : "0px",
    }
  })
  const pista = crearPista()

  /**
   * Al recalcular, cada importe que cambia destella un instante, en el orden
   * del cálculo: se ve hasta dónde llega una edición. Cargar otro caso no
   * destella (cambia todo) y tampoco arrastrar un importe ni pedir menos
   * movimiento.
   */
  let previos: { carga: number; valores: Map<string, bigint> } | null = null
  createEffect(
    () =>
      [
        estado.carga(),
        estado
          .filasVisibles()
          .map((f) => [f.clave, valoresDe(f).principal] as const),
      ] as const,
    ([carga, actuales]) => {
      const antes = previos
      previos = { carga, valores: new Map(actuales) }
      if (
        antes === null ||
        antes.carga !== carga ||
        cuerpo?.querySelector(".arrastrando") != null ||
        matchMedia("(prefers-reduced-motion: reduce)").matches
      )
        return
      let k = 0
      for (const [clave, valor] of actuales) {
        const previo = antes.valores.get(clave)
        if (previo === undefined || previo === valor) continue
        filas
          .get(clave)
          ?.querySelector(".c1 .num")
          ?.animate(
            [
              { backgroundColor: "var(--azul-fondo)", color: "var(--azul)" },
              {},
            ],
            { duration: 620, delay: Math.min(k * 16, 260), easing: "ease-out" }
          )
        k += 1
      }
    }
  )

  /** Tocar o pulsar una fila la elige y, en un móvil, sube su lente. */
  const tocar = (f: Fila) => {
    estado.acciones.seleccionar(f.clave, f.grupo)
    estado.acciones.mostrarLente()
    requestAnimationFrame(() =>
      filas.get(f.clave)?.scrollIntoView({ block: "nearest" })
    )
  }

  // ─── Carriles ────────────────────────────────────────────────────────────

  /** Si quedan filas fuera por arriba o por abajo: el borde las funde (`.hoja-cuerpo[data-mas-…]`). */
  const marcarBordes = () => {
    if (cuerpo === undefined) return
    const { scrollTop, scrollHeight, clientHeight } = cuerpo
    cuerpo.toggleAttribute("data-mas-arriba", scrollTop > 0)
    cuerpo.toggleAttribute(
      "data-mas-abajo",
      scrollTop + clientHeight < scrollHeight - 1
    )
  }
  const dibujarCarriles = () => {
    marcarBordes()
    medirRotulos()
    if (cuerpo === undefined || carril === undefined) return
    const y = (clave: string) => {
      const el = filas.get(clave)
      if (el === undefined || !el.isConnected) return null
      // El carril llega a la altura de las cifras, no a la de la lectura que el resultado lleva debajo.
      const lectura = el.querySelector<HTMLElement>(".lectura")
      return el.offsetTop + (el.offsetHeight - (lectura?.offsetHeight ?? 0)) / 2
    }
    const via = (x: number, ya: number, yb: number, color: string) => {
      const s = Math.sign(yb - ya) || 1
      const r = Math.min(7, Math.abs(yb - ya) / 2)
      return `<path d="M30 ${ya}H${x + r}Q${x} ${ya} ${x} ${ya + s * r}V${yb - s * r}Q${x} ${yb} ${x + r} ${yb}H27" pathLength="1" fill="none" stroke="var(--${color})" stroke-width="1.6" stroke-linecap="round"/>`
    }
    let trazos = ""
    const a = auditada()
    if (a !== null) {
      trazos = trazosDeCascada(a.casillas, y, via)
      carril.style.height = `${cuerpo.scrollHeight}px`
      carril.innerHTML = trazos
      const nuevo = `auditar|${a.casillas.map((c) => c.estado).join(",")}|${estado.ui.abiertos.join(",")}`
      if (nuevo !== trazado) {
        carril.classList.remove("traza")
        void carril.getBoundingClientRect()
        carril.classList.add("traza")
        trazado = nuevo
      }
      return
    }
    const clave = selClave()
    const ys = clave === null ? null : y(clave)
    if (ys !== null) {
      const deps = [...estado.colores()]
        .filter(([c]) => c !== clave)
        .map(([c, color]) => ({ color, y: y(c) }))
        .filter((d): d is { color: string; y: number } => d.y !== null)
        .sort((a, b) => Math.abs(a.y - ys) - Math.abs(b.y - ys))
      deps.forEach((d, i) => {
        trazos += via(22 - Math.min(i, 4) * 4.5, d.y, ys, d.color)
        trazos += `<circle cx="30" cy="${d.y}" r="3.2" fill="var(--${d.color})"/>`
      })
      if (deps.length > 0)
        trazos += `<circle cx="30" cy="${ys}" r="3.6" fill="var(--sup)" stroke="var(--azul)" stroke-width="1.8"/>`
    }
    carril.style.height = `${cuerpo.scrollHeight}px`
    carril.innerHTML = trazos
    const nuevo = `${clave ?? ""}|${[...estado.colores().keys()].join(",")}|${estado.ui.abiertos.join(",")}`
    if (nuevo !== trazado) {
      carril.classList.remove("traza")
      void carril.getBoundingClientRect()
      carril.classList.add("traza")
      trazado = nuevo
    }
  }

  createEffect(
    () =>
      [
        estado.filasVisibles(),
        estado.colores(),
        selClave(),
        comparada(),
        auditada(),
      ] as const,
    () => {
      const marco = requestAnimationFrame(dibujarCarriles)
      return () => cancelAnimationFrame(marco)
    }
  )
  onSettled(() => {
    if (cuerpo === undefined) return
    const observador = new ResizeObserver(() => {
      setAnchoHoja(cuerpo?.clientWidth ?? 0)
      dibujarCarriles()
    })
    observador.observe(cuerpo)
    // Los rótulos se miden con su letra: al llegar la fuente se miden otra vez.
    document.fonts.addEventListener("loadingdone", dibujarCarriles)
    return () => {
      document.fonts.removeEventListener("loadingdone", dibujarCarriles)
      observador.disconnect()
    }
  })

  /**
   * La cascada de la auditoría: cada raíz con su marca y un carril tenue
   * que baja hasta la última casilla que arrastra. Una casilla sin fila
   * visible se marca en la fila del grupo que la contiene, hueca.
   */
  const trazosDeCascada = (
    casillas: ReadonlyArray<CasillaContrastada>,
    y: (clave: string) => number | null,
    via: (x: number, ya: number, yb: number, color: string) => string
  ) => {
    const ix = estado.indices()
    const lugar = (casilla: CasillaContrastada) => {
      const fila = ix?.porNodo.get(casilla.nodo.id)
      if (fila === undefined) return null
      const propia = y(fila.clave)
      if (propia !== null) return { y: propia, dentro: false }
      const padre = estado.filasVisibles().find((f) => f.abre === fila.grupo)
      const yp = padre === undefined ? null : y(padre.clave)
      return yp === null ? null : { y: yp, dentro: true }
    }
    const raices = casillas
      .filter((c) => c.estado === "raiz")
      .map(lugar)
      .filter((l) => l !== null)
    const arrastres = casillas
      .filter((c) => c.estado === "derivada")
      .map(lugar)
      .filter((l) => l !== null)
    if (raices.length === 0) return ""
    const yRaices = raices.map((r) => r.y)
    const ys = [...new Set(arrastres.map((l) => l.y))].filter(
      (v) => !yRaices.includes(v)
    )
    let trazos = ""
    const primera = Math.min(...yRaices)
    const ultima = Math.max(...ys, ...yRaices)
    if (ultima > primera) trazos += via(16, primera, ultima, "sello-carril")
    // Arrastradas: la tinta clara de la leyenda, con su borde a 3:1; el origen, macizo y con halo.
    for (const v of ys)
      trazos += `<path d="M16 ${v}H26" stroke="var(--sello-carril)" stroke-width="1.8" stroke-linecap="round"/><circle cx="30" cy="${v}" r="3.6" fill="var(--sello-suave)" stroke="var(--sello-carril)" stroke-width="1.4"/>`
    for (const r of raices)
      trazos += `<circle cx="30" cy="${r.y}" r="${r.dentro ? 4.2 : 5}" fill="${r.dentro ? "var(--sup)" : "var(--sello)"}" stroke="var(--sello)" stroke-width="${r.dentro ? 2 : 0}"/><circle cx="30" cy="${r.y}" r="8.5" fill="none" stroke="var(--sello)" stroke-opacity=".28" stroke-width="2"/>`
    return trazos
  }

  // ─── Teclado ─────────────────────────────────────────────────────────────

  const enfocar = (clave: string) =>
    requestAnimationFrame(() => {
      const el = filas.get(clave)
      el?.focus({ preventScroll: true })
      el?.scrollIntoView({ block: "nearest" })
    })

  const elegir = (fila: Fila) => {
    estado.acciones.seleccionar(fila.clave, fila.grupo)
    enfocar(fila.clave)
  }

  const tecla = (ev: KeyboardEvent, fila: Fila) => {
    if (ev.target !== filas.get(fila.clave)) return
    const visibles = estado.filasVisibles()
    const i = visibles.findIndex((f) => f.clave === fila.clave)
    const ir = (j: number) => {
      const destino = visibles[Math.max(0, Math.min(visibles.length - 1, j))]
      if (destino !== undefined) elegir(destino)
    }
    switch (ev.key) {
      case "ArrowDown":
        ir(i + 1)
        break
      case "ArrowUp":
        ir(i - 1)
        break
      case "Home":
        ir(0)
        break
      case "End":
        ir(visibles.length - 1)
        break
      case "ArrowRight":
        if (fila.abre !== null && !estado.abiertos().has(fila.abre))
          estado.acciones.alternarGrupo(fila.abre)
        break
      case "ArrowLeft": {
        if (fila.abre !== null && estado.abiertos().has(fila.abre)) {
          estado.acciones.alternarGrupo(fila.abre)
          break
        }
        const padre =
          fila.grupo === null
            ? undefined
            : visibles.find((f) => f.abre === fila.grupo)
        if (padre !== undefined) elegir(padre)
        break
      }
      case "Enter": {
        const giratorio = filas
          .get(fila.clave)
          ?.querySelector<HTMLElement>("[role=spinbutton]")
        if (giratorio !== null && giratorio !== undefined) {
          giratorio.focus()
          break
        }
        if (
          fila.origen._tag !== "Hecho" &&
          estado.vigente()?.grafo.porId[fila.origen.nodo] !== undefined
        ) {
          estado.acciones.abrirBoe(fila.origen.nodo, 0)
        }
        break
      }
      default:
        return
    }
    ev.preventDefault()
  }

  // ─── Menús ───────────────────────────────────────────────────────────────

  const menuEjercicio = createMemo(
    (): ReadonlyArray<ElementoMenu> =>
      [...aniosFiscalesLegacy].reverse().map((anio) => ({
        clave: String(anio),
        texto: String(anio),
        marcado: anio === ejercicio(),
        alElegir: () => estado.acciones.cambiarEjercicio(anio),
      }))
  )
  const menuComunidad = createMemo(
    (): ReadonlyArray<ElementoMenu> =>
      RESIDENCIAS.map((r) => ({
        clave: r,
        texto: COMUNIDADES[r],
        // Marcada, solo si el caso lleva el supuesto: un JSON puede no traerlo.
        ...(SUPUESTO_RESIDENCIA[r] === undefined ||
        (r === residencia() && !conSupuestoDeCiudad(estado.caso()))
          ? {}
          : { detalle: SUPUESTO_RESIDENCIA[r] }),
        marcado: r === residencia(),
        alElegir: () => estado.acciones.cambiarResidencia(r),
      }))
  )
  const menuComparar = createMemo((): ReadonlyArray<ElementoMenu> => {
    const actual = estado.ui.cmp
    const marcado = (r: Referencia) =>
      actual !== null && mismaReferencia(actual, r)
    const anios = [...aniosFiscalesLegacy]
      .filter((a) => a < ejercicio())
      .reverse()
      .map((anio): ElementoMenu => {
        const r: Referencia = { _tag: "Ejercicio", anio }
        return {
          clave: `e${anio}`,
          texto: String(anio),
          detalle: `en euros de ${ejercicio()}`,
          marcado: marcado(r),
          alElegir: () => estado.acciones.comparar(r),
        }
      })
    const comunidades = RESIDENCIAS.filter((r) => r !== residencia()).map(
      (residenciaRef, i): ElementoMenu => {
        const r: Referencia = { _tag: "Comunidad", residencia: residenciaRef }
        return {
          clave: `c${residenciaRef}`,
          texto: COMUNIDADES[residenciaRef],
          detalle: [ejercicio(), SUPUESTO_RESIDENCIA[residenciaRef]]
            .filter((x) => x !== undefined)
            .join(" · "),
          marcado: marcado(r),
          separadorAntes: i === 0 && anios.length > 0,
          alElegir: () => estado.acciones.comparar(r),
        }
      }
    )
    const quitar: ReadonlyArray<ElementoMenu> =
      actual === null
        ? []
        : [
            {
              clave: "quitar",
              texto: "Quitar la comparación",
              separadorAntes: true,
              alElegir: () => estado.acciones.comparar(null),
            },
          ]
    return [...anios, ...comunidades, ...quitar]
  })
  const menuAnadir = createMemo((): ReadonlyArray<ElementoMenu> => {
    const caso = estado.caso()
    return DESPLIEGUES.filter((d) => despliegueEditable(caso, d)).map((d) => ({
      clave: d,
      texto: PALETA[d].texto,
      detalle: PALETA[d].detalle,
      accion: tieneDespliegue(caso, d) ? "Quitar" : "Añadir",
      alElegir: () =>
        estado.acciones.alternarDespliegue(
          d,
          tieneDespliegue(caso, d) ? null : GRUPO_DESPLIEGUE[d]
        ),
    }))
  })

  // ─── Pintado ─────────────────────────────────────────────────────────────

  return (
    <section
      class={[
        "tarjeta",
        "hoja",
        { "con-cmp": dosColumnas(), "modo-auditar": enAuditoria() },
      ]}
      style={anchos()}
      aria-label="Hoja de la liquidación"
      aria-busy={aria(estado.recalculando())}
    >
      <div class="hoja-cab">
        <span />
        <div class="hechos">
          <MenuBoton
            clase="ficha"
            etiqueta="Ejercicio"
            elementos={menuEjercicio()}
          >
            {ejercicio()}
            <IconoAbajo />
          </MenuBoton>
          <MenuBoton
            clase="ficha"
            etiqueta="Comunidad de residencia"
            elementos={menuComunidad()}
          >
            {COMUNIDADES[residencia()]}
            <IconoAbajo />
          </MenuBoton>
        </div>
        <span />
        <Show when={enAuditoria()}>
          <Show
            when={auditada()}
            fallback={
              <>
                <span />
                <span />
                <span />
              </>
            }
          >
            {(a) => (
              <>
                <ColCab columna="c1" medir={medirCabecera}>
                  <b>Según la ley</b>
                  <small>con tus datos</small>
                </ColCab>
                <ColCab columna="c2" medir={medirCabecera}>
                  <b title={a().nombre}>
                    <i class="cuadro cuadro--ext" />
                    <span class="col-nombre">{a().nombre}</span>
                  </b>
                  <small>
                    {estado.ui.ext === "ejemplo"
                      ? "declaración de ejemplo"
                      : "su declaración"}
                  </small>
                </ColCab>
                <ColCab columna="c3" medir={medirCabecera}>
                  <b>Diferencia</b>
                  <small>
                    {a().resultado.resumen.veredicto === "coincide_exacto"
                      ? "ninguna"
                      : "frente a la ley"}
                  </small>
                </ColCab>
              </>
            )}
          </Show>
        </Show>
        <Show
          when={!enAuditoria() && comparada()}
          fallback={
            <Show when={!enAuditoria()}>
              <MenuBoton
                clase="comparar"
                etiqueta="Comparar"
                alinear="derecha"
                elementos={menuComparar()}
              >
                {estado.comparacion() === null
                  ? "Comparar"
                  : `Con ${nombreReferencia(estado.comparacion()!.referencia)}`}
                <IconoAbajo />
              </MenuBoton>
              <span />
              <span />
            </Show>
          }
        >
          {(c) => (
            <>
              <ColCab columna="c1" medir={medirCabecera}>
                <b>
                  <i class="cuadro" />
                  {ejercicio()}
                </b>
                <small>{COMUNIDADES[residencia()]}</small>
              </ColCab>
              <ColCab columna="c2" medir={medirCabecera}>
                <MenuBoton
                  clase="col-btn"
                  etiqueta="Comparar con"
                  alinear="derecha"
                  elementos={menuComparar()}
                >
                  <b>
                    <i class="cuadro cuadro--cmp" />
                    <ConFlecha texto={nombreReferencia(c().referencia)} />
                  </b>
                </MenuBoton>
                <small>
                  <Show
                    when={c().referencia._tag === "Ejercicio"}
                    fallback={ejercicio()}
                  >
                    <Termino clave="euros">en euros de {ejercicio()}</Termino>
                  </Show>
                </small>
              </ColCab>
              <ColCab columna="c3" medir={medirCabecera}>
                <b>Diferencia</b>
                <small>con {nombreReferencia(c().referencia)}</small>
              </ColCab>
            </>
          )}
        </Show>
      </div>

      <Show when={estado.fallo()}>
        {(motivo) => (
          <div class="aviso" role="status">
            <b>{tituloMotivo(motivo().codigo)}</b>
            <DetalleMotivo motivo={motivo()} />
            <Show when={estado.vigente() !== null}>
              <span>Las cifras son las de la última liquidación correcta.</span>
            </Show>
          </div>
        )}
      </Show>
      <Show
        when={
          estado.comparacion()?._tag === "NoComparable" ||
          estado.comparacion()?._tag === "NoLiquidada"
            ? estado.comparacion()
            : null
        }
      >
        {(c) => (
          <div class="aviso" role="status">
            <b>No se puede comparar con {nombreReferencia(c()!.referencia)}</b>
            {(() => {
              const v = c()!
              return v._tag === "NoComparable" ? (
                <span>{v.motivo}</span>
              ) : v._tag === "NoLiquidada" ? (
                <>
                  <span>{tituloMotivo(v.motivo.codigo)}</span>
                  <DetalleMotivo motivo={v.motivo} />
                </>
              ) : null
            })()}
          </div>
        )}
      </Show>

      <Show when={comparada()?.sinRetenciones}>
        {(sin) => (
          <div class="aviso" role="status">
            <b>
              Las retenciones y el resultado no se comparan con{" "}
              {nombreReferencia(comparada()!.referencia)}
            </b>
            <span>
              {sin().columna === "referencia"
                ? `La retención del trabajo de ${nombreReferencia(comparada()!.referencia)} no se pudo simular y quedaría a cero`
                : "La retención del trabajo de tu caso no se pudo simular y está a cero hasta que escribas la tuya"}
              . La cuota resultante sí se compara.
            </span>
            <DetalleMotivo motivo={sin().motivo} />
          </div>
        )}
      </Show>

      <div
        ref={(el) => (cuerpo = el)}
        class={["hoja-cuerpo", { desfasada: estado.fallo() !== null }]}
        onScroll={() => {
          pista.cerrar()
          marcarBordes()
        }}
        role="treegrid"
        aria-label="Casillas en el orden del cálculo"
        aria-readonly="true"
      >
        <svg
          ref={(el) => (carril = el)}
          class="carril-svg"
          aria-hidden="true"
        />
        <For each={estado.filasVisibles()} keyed={(f: Fila) => f.clave}>
          {(fila) => {
            const casilla = createMemo(() => contrastada(fila()))
            const valores = createMemo(() => valoresDe(fila()))
            const formato = (centimos: bigint) => formatoDe(fila(), centimos)
            const color = () =>
              auditada() === null
                ? estado.colores().get(fila().clave)
                : undefined
            const seleccionada = () => selClave() === fila().clave
            return (
              <div
                ref={(el) => filas.set(fila().clave, el)}
                class={[
                  "fila",
                  color() ?? "",
                  {
                    total: fila().fuerte,
                    sel: seleccionada(),
                    aire: fila().antes === "aire",
                    "principal-fila": fila().antes === "raya",
                    dep: color() !== undefined,
                    origen: casilla()?.estado === "raiz",
                    arrastre: casilla()?.estado === "derivada",
                    igual: casilla()?.estado === "igual",
                  },
                ]}
                data-d={fila().grupo === null ? "0" : "1"}
                style={{ "--d": fila().grupo === null ? "0" : "1" }}
                role="row"
                aria-level={fila().grupo === null ? 1 : 2}
                aria-expanded={
                  fila().abre === null
                    ? undefined
                    : aria(estado.abiertos().has(fila().abre ?? ""))
                }
                aria-selected={aria(seleccionada())}
                tabindex={enfocable() === fila().clave ? 0 : -1}
                onClick={() => tocar(fila())}
                onDblClick={() => {
                  const f = fila()
                  if (f.origen._tag !== "Hecho")
                    estado.acciones.abrirBoe(f.origen.nodo, 0)
                }}
                onKeyDown={(ev) => tecla(ev, fila())}
              >
                <span aria-hidden="true" />
                <span class="rot" role="gridcell">
                  <Show when={fila().abre}>
                    {(grupo) => (
                      <button
                        type="button"
                        class="plegar"
                        tabindex="-1"
                        aria-expanded={aria(estado.abiertos().has(grupo()))}
                        aria-label={`${estado.abiertos().has(grupo()) ? "Plegar" : "Desplegar"} ${fila().etiqueta}`}
                        onClick={(ev) => {
                          ev.stopPropagation()
                          estado.acciones.alternarGrupo(grupo())
                        }}
                      >
                        <IconoPlegar />
                      </button>
                    )}
                  </Show>
                  <span class="rot-txt">{fila().etiqueta}</span>
                  <Show when={fila().casilla}>
                    {(casilla) => <span class="cas">{casilla()}</span>}
                  </Show>
                </span>
                <span class="op" role="gridcell">
                  {fila().operador ?? ""}
                </span>
                <span
                  class="c c1"
                  role="gridcell"
                  onPointerEnter={(ev) => pista.entrar(ev, fila())}
                  onPointerLeave={pista.cerrar}
                  onPointerDown={pista.cerrar}
                >
                  <Show
                    when={fila().campo}
                    fallback={
                      <span class="num">{formato(valores().principal)}</span>
                    }
                  >
                    {(campo) => (
                      <Cifra
                        campo={campo()}
                        valor={fila().centimos}
                        etiqueta={fila().etiqueta}
                        clase="num dato"
                        enfocable={seleccionada()}
                        alPulsar={() => {
                          if (seleccionada()) return false
                          tocar(fila())
                          return true
                        }}
                      />
                    )}
                  </Show>
                </span>
                <span class="c c2" role="gridcell">
                  <Show when={dosColumnas()}>
                    {/* Un cero declarado es una cifra: la raya es sólo para lo que falta. */}
                    <Show
                      when={valores().referencia !== null}
                      fallback={<span class="num vacio">–</span>}
                    >
                      <span class="num">
                        {formato(valores().referencia ?? 0n)}
                      </span>
                    </Show>
                  </Show>
                </span>
                <span class="c c3" role="gridcell">
                  <Show
                    when={
                      dosColumnas() &&
                      valores().diferencia !== null &&
                      valores().diferencia !== 0n
                    }
                  >
                    <span class="num">
                      {formatearEuros(valores().diferencia ?? 0n, {
                        signo: "siempre",
                      })}
                    </span>
                  </Show>
                </span>
                <Show when={lecturaDe(fila())}>
                  {(lectura) => (
                    <span class="lectura" role="gridcell">
                      {lectura()}
                    </span>
                  )}
                </Show>
              </div>
            )
          }}
        </For>
        <Show
          when={
            estado.vigente() !== null &&
            menuAnadir().length > 0 &&
            !enAuditoria()
          }
        >
          <MenuBoton clase="anadir" paleta elementos={menuAnadir()}>
            <span aria-hidden="true">+</span>Hijos, alquiler, actividad, ahorro,
            plan de pensiones
          </MenuBoton>
        </Show>
      </div>

      <div class="hoja-pie">
        <For each={["efectivo", "marginal", "neto"] as const}>
          {(id: IdDerivada) => (
            <button
              type="button"
              class={[
                "resumen",
                {
                  sel:
                    estado.seleccion()?._tag === "Derivada" &&
                    (estado.seleccion() as { id: IdDerivada }).id === id,
                },
              ]}
              aria-pressed={aria(estado.ui.sel === `derivada:${id}`)}
              onClick={() => {
                estado.acciones.seleccionar(`derivada:${id}`)
                estado.acciones.mostrarLente()
              }}
            >
              <small>{DESCRIPCIONES_DERIVADAS[id].titulo}</small>
              <b
                class={{ vacio: estado.derivadas()?.[id]._tag !== "Calculada" }}
              >
                {(() => {
                  const d = estado.derivadas()?.[id]
                  return d === undefined ? "–" : textoDerivada(d)
                })()}
              </b>
            </button>
          )}
        </For>
      </div>
      <Pista abierta={pista.abierta()} />
    </section>
  )
}
