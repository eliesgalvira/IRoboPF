/**
 * Botón de menú con el patrón «Menu Button» de las APG de WAI-ARIA: abre con
 * Intro, Espacio o las flechas, recorre con las flechas, Inicio y Fin, cierra
 * con Escape o Tab y devuelve el foco al botón.
 */
import { Portal } from "@solidjs/web"
import type { JSX } from "@solidjs/web"
import {
  For,
  Show,
  createSignal,
  createUniqueId,
  flush,
  onSettled,
} from "solid-js"

import { aria } from "./aria"

export interface ElementoMenu {
  readonly clave: string
  readonly texto: string
  readonly detalle?: string
  /** Texto de la derecha en la paleta: «Añadir», «Quitar». */
  readonly accion?: string
  /** `true` o `false`: elemento de opción única con su estado. */
  readonly marcado?: boolean
  readonly separadorAntes?: boolean
  readonly alElegir: () => void
}

interface Props {
  readonly elementos: ReadonlyArray<ElementoMenu>
  readonly clase: string
  readonly etiqueta?: string
  readonly titulo?: string
  readonly paleta?: boolean
  readonly alinear?: "izquierda" | "derecha"
  readonly children: JSX.Element
}

export const MenuBoton = (props: Props) => {
  const id = createUniqueId()
  const [abierto, setAbierto] = createSignal(false)
  const [posicion, setPosicion] = createSignal<{
    left: number
    top: number
  } | null>(null)
  let boton: HTMLButtonElement | undefined
  let menu: HTMLDivElement | undefined

  const posicionEstilo = () => {
    const p = posicion()
    return p === null
      ? { visibility: "hidden" as const }
      : { left: `${p.left}px`, top: `${p.top}px` }
  }
  const items = () =>
    menu === undefined
      ? []
      : Array.from(menu.querySelectorAll<HTMLButtonElement>("[role^=menuitem]"))
  const enfocar = (indice: number) => {
    const lista = items()
    if (lista.length === 0) return
    lista[(indice + lista.length) % lista.length]?.focus()
  }

  const colocar = (destino: "primero" | "ultimo") => {
    if (boton === undefined || menu === undefined) return
    const r = boton.getBoundingClientRect()
    const ancho = menu.offsetWidth
    const alto = menu.offsetHeight
    const izquierda = props.alinear === "derecha" ? r.right - ancho : r.left
    setPosicion({
      left: Math.max(10, Math.min(izquierda, window.innerWidth - ancho - 10)),
      top:
        r.bottom + 6 + alto > window.innerHeight - 8
          ? Math.max(8, r.top - alto - 6)
          : r.bottom + 6,
    })
    // El menú se muestra antes de enfocar: un elemento oculto no toma el foco.
    flush()
    const marcado = items().findIndex(
      (el) => el.getAttribute("aria-checked") === "true"
    )
    enfocar(destino === "ultimo" ? -1 : Math.max(0, marcado))
  }

  const abrir = (destino: "primero" | "ultimo") => {
    setAbierto(true)
    // El menú existe tras el siguiente pintado: entonces se mide y se enfoca.
    requestAnimationFrame(() => colocar(destino))
  }
  const cerrar = (devolverFoco: boolean) => {
    setAbierto(false)
    setPosicion(null)
    if (devolverFoco) boton?.focus()
  }

  onSettled(() => {
    const fuera = (ev: PointerEvent) => {
      if (!abierto()) return
      const objetivo = ev.target as Node
      if (
        menu?.contains(objetivo) === true ||
        boton?.contains(objetivo) === true
      )
        return
      cerrar(false)
    }
    const alCambiar = () => abierto() && cerrar(false)
    document.addEventListener("pointerdown", fuera)
    window.addEventListener("resize", alCambiar)
    return () => {
      document.removeEventListener("pointerdown", fuera)
      window.removeEventListener("resize", alCambiar)
    }
  })

  const teclaBoton = (ev: KeyboardEvent) => {
    if (ev.key === "ArrowDown" || ev.key === "Enter" || ev.key === " ") {
      ev.preventDefault()
      abrir("primero")
    } else if (ev.key === "ArrowUp") {
      ev.preventDefault()
      abrir("ultimo")
    }
  }

  const teclaMenu = (ev: KeyboardEvent) => {
    const lista = items()
    const actual = lista.indexOf(document.activeElement as HTMLButtonElement)
    switch (ev.key) {
      case "ArrowDown":
        ev.preventDefault()
        enfocar(actual + 1)
        break
      case "ArrowUp":
        ev.preventDefault()
        enfocar(actual - 1)
        break
      case "Home":
        ev.preventDefault()
        enfocar(0)
        break
      case "End":
        ev.preventDefault()
        enfocar(-1)
        break
      case "Escape":
        ev.preventDefault()
        ev.stopPropagation()
        cerrar(true)
        break
      case "Tab":
        cerrar(false)
        break
      default:
        if (ev.key.length === 1 && /\S/.test(ev.key)) {
          const letra = ev.key.toLocaleLowerCase("es")
          const siguiente = [
            ...lista.slice(actual + 1),
            ...lista.slice(0, actual + 1),
          ].find((el) =>
            (el.textContent ?? "")
              .trim()
              .toLocaleLowerCase("es")
              .startsWith(letra)
          )
          siguiente?.focus()
        }
    }
  }

  return (
    <>
      <button
        ref={(el) => (boton = el)}
        type="button"
        class={props.clase}
        aria-haspopup="menu"
        aria-expanded={aria(abierto())}
        aria-controls={abierto() ? id : undefined}
        title={props.titulo}
        onClick={() => (abierto() ? cerrar(false) : abrir("primero"))}
        onKeyDown={teclaBoton}
      >
        <Show when={props.etiqueta}>
          {(e) => <span class="oculto-visual">{e()}: </span>}
        </Show>
        {props.children}
      </button>
      <Show when={abierto()}>
        <Portal mount={document.body}>
          <div
            ref={(el) => (menu = el)}
            id={id}
            role="menu"
            aria-label={props.etiqueta}
            class={["menu", { "menu--paleta": props.paleta === true }]}
            style={posicionEstilo()}
            onKeyDown={teclaMenu}
          >
            {/* Por clave: quien pasa los elementos los construye de nuevo con cada
                cambio, y un elemento con el foco tiene que seguir siendo el mismo botón. */}
            <For each={props.elementos} keyed={(e) => e.clave}>
              {(elemento) => (
                <>
                  <Show when={elemento().separadorAntes === true}>
                    <hr />
                  </Show>
                  <button
                    type="button"
                    tabindex="-1"
                    role={
                      elemento().marcado === undefined
                        ? "menuitem"
                        : "menuitemradio"
                    }
                    aria-checked={
                      elemento().marcado === undefined
                        ? undefined
                        : aria(elemento().marcado === true)
                    }
                    onClick={() => {
                      cerrar(true)
                      elemento().alElegir()
                    }}
                  >
                    <Show
                      when={props.paleta === true}
                      fallback={<>{elemento().texto}</>}
                    >
                      <b>{elemento().texto}</b>
                    </Show>
                    <Show when={elemento().detalle}>
                      {(detalle) =>
                        props.paleta === true ? (
                          <span>{detalle()}</span>
                        ) : (
                          <small>{detalle()}</small>
                        )
                      }
                    </Show>
                    <Show when={elemento().accion}>
                      {(accion) => <em>{accion()}</em>}
                    </Show>
                  </button>
                </>
              )}
            </For>
          </div>
        </Portal>
      </Show>
    </>
  )
}
