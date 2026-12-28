/**
 * La pista de una cifra: al dejar el ratón quieto sobre un importe de la hoja
 * aparece su cuenta y la norma que la fija, sin tener que elegirla.
 *
 * Es un atajo para el ratón y nada más. Con el teclado, el dedo o un lector de
 * pantalla, elegir la fila enseña lo mismo en la lente, que además lo anuncia;
 * por eso la pista no se anuncia ni recibe el foco.
 */
// La pista espera a que el ratón se pare, con un temporizador del DOM.
// @effect-diagnostics effect/globalTimers:off
import { Portal } from "@solidjs/web"
import { Show, createMemo, createSignal, useContext } from "solid-js"

import type { Fila } from "../modelo/hoja"
import { normaCortaDeCita, preceptoDeCita } from "../modelo/textos"
import { ContextoEstado } from "../estado/estado"
import { cuentaDeNodo } from "../modelo/escala"

const ESPERA = 420
const MARGEN = 10

interface Abierta {
  readonly fila: Fila
  readonly ancla: DOMRect
}

/** Abre y cierra la pista de las cifras de una hoja. */
export const crearPista = () => {
  const [abierta, setAbierta] = createSignal<Abierta | null>(null)
  let reloj: ReturnType<typeof setTimeout> | undefined
  const cerrar = () => {
    clearTimeout(reloj)
    setAbierta(null)
  }
  return {
    abierta,
    cerrar,
    /** Solo con el ratón y sin botones pulsados: mientras arrastra un importe no estorba. */
    entrar: (ev: PointerEvent, fila: Fila) => {
      clearTimeout(reloj)
      if (ev.pointerType !== "mouse" || ev.buttons !== 0) return
      const el = ev.currentTarget as HTMLElement
      reloj = setTimeout(
        () => setAbierta({ fila, ancla: el.getBoundingClientRect() }),
        ESPERA
      )
    },
  }
}

export const Pista = (props: { readonly abierta: Abierta | null }) => {
  const estado = useContext(ContextoEstado)
  const contenido = createMemo(() => {
    const a = props.abierta
    if (a === null) return null
    const o = a.fila.origen
    if (a.fila.campo !== null || o._tag === "Hecho")
      return {
        nombre: a.fila.etiqueta,
        cuenta: null,
        norma: null,
      }
    const l = estado.vigente()
    const n = l?.grafo.porId[o.nodo]
    if (l === null || n === undefined) return null
    const cita = n.cifra.procedenciaLegal[0]
    return {
      nombre: a.fila.etiqueta,
      cuenta: cuentaDeNodo(l.liquidacion, n),
      norma:
        cita === undefined
          ? null
          : `${normaCortaDeCita(cita)}, ${preceptoDeCita(cita)}`,
    }
  })

  /** Encima del importe y alineada a su derecha; debajo si arriba no cabe. */
  const colocar = (el: HTMLDivElement, ancla: DOMRect) => {
    const ancho = el.offsetWidth
    const alto = el.offsetHeight
    const izquierda = Math.max(
      MARGEN,
      Math.min(ancla.right - ancho, innerWidth - ancho - MARGEN)
    )
    const arriba =
      ancla.top - alto - 8 < 6 ? ancla.bottom + 8 : ancla.top - alto - 8
    el.style.left = `${izquierda}px`
    el.style.top = `${arriba}px`
    el.style.visibility = "visible"
  }

  return (
    <Show when={props.abierta !== null && contenido()}>
      {(c) => (
        <Portal>
          <div
            class="pista"
            aria-hidden="true"
            style={{ visibility: "hidden" }}
            ref={(el) =>
              requestAnimationFrame(() => {
                const a = props.abierta
                if (a !== null) colocar(el, a.ancla)
              })
            }
          >
            <b>{c().nombre}</b>
            <Show
              when={c().cuenta}
              fallback={
                <span>Dato del caso: arrastra o escribe para cambiarlo</span>
              }
            >
              {(cuenta) => <span class="cuenta">{cuenta()}</span>}
            </Show>
            <Show when={c().norma}>
              {(norma) => <span class="norma">{norma()}</span>}
            </Show>
          </div>
        </Portal>
      )}
    </Show>
  )
}
