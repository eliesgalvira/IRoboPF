/**
 * Términos del glosario: un botón subrayado con puntos que abre una
 * explicación breve. Abre al pasar el ratón o al pulsarlo, se queda fija al
 * pulsarlo y se cierra con Escape devolviendo el foco al término.
 */
// La espera al pasar el ratón es un temporizador del DOM que no forma parte de ningún programa Effect.
// @effect-diagnostics effect/globalTimers:off
import { Portal } from "@solidjs/web"
import type { JSX } from "@solidjs/web"
import {
  For,
  Show,
  createMemo,
  createSignal,
  createUniqueId,
  onSettled,
} from "solid-js"

import { GLOSARIO } from "../modelo/textos"
import { aria } from "./aria"

const ESPERA_ABRIR = 220
const ESPERA_CERRAR = 200

export const Termino = (props: {
  readonly clave: string
  readonly children: JSX.Element
  readonly clase?: string
}) => {
  const id = createUniqueId()
  const [abierto, setAbierto] = createSignal<"no" | "paso" | "fijo">("no")
  const [mostrada, setMostrada] = createSignal<string | null>(null)
  const [posicion, setPosicion] = createSignal<{
    left: number
    top: number
  } | null>(null)
  const entrada = createMemo(() => GLOSARIO[mostrada() ?? props.clave] ?? null)
  let boton: HTMLButtonElement | undefined
  let caja: HTMLDivElement | undefined
  let reloj: ReturnType<typeof setTimeout> | undefined

  const colocar = () => {
    if (boton === undefined || caja === undefined) return
    const r = boton.getBoundingClientRect()
    const w = caja.offsetWidth
    const h = caja.offsetHeight
    setPosicion({
      left: Math.max(
        12,
        Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 12)
      ),
      top:
        r.bottom + 10 + h > window.innerHeight - 8
          ? r.top - h - 10
          : r.bottom + 10,
    })
  }
  const abrir = (modo: "paso" | "fijo") => {
    clearTimeout(reloj)
    setMostrada(null)
    setAbierto(modo)
    requestAnimationFrame(colocar)
  }
  const cerrar = (devolverFoco: boolean) => {
    clearTimeout(reloj)
    setAbierto("no")
    setPosicion(null)
    if (devolverFoco) boton?.focus()
  }

  onSettled(() => {
    const fuera = (ev: PointerEvent) => {
      if (abierto() === "no") return
      const objetivo = ev.target as Node
      if (
        caja?.contains(objetivo) === true ||
        boton?.contains(objetivo) === true
      )
        return
      cerrar(false)
    }
    const tecla = (ev: KeyboardEvent) => {
      if (ev.key === "Escape" && abierto() !== "no") {
        ev.stopPropagation()
        cerrar(abierto() === "fijo")
      }
    }
    document.addEventListener("pointerdown", fuera)
    document.addEventListener("keydown", tecla)
    return () => {
      clearTimeout(reloj)
      document.removeEventListener("pointerdown", fuera)
      document.removeEventListener("keydown", tecla)
    }
  })

  const salir = () => {
    clearTimeout(reloj)
    if (abierto() === "paso")
      reloj = setTimeout(() => cerrar(false), ESPERA_CERRAR)
  }

  return (
    <>
      <button
        ref={(el) => (boton = el)}
        type="button"
        class={["termino", props.clase ?? ""]}
        aria-expanded={aria(abierto() !== "no")}
        aria-controls={abierto() !== "no" ? id : undefined}
        onClick={(ev) => {
          ev.stopPropagation()
          if (abierto() === "fijo") cerrar(false)
          else abrir("fijo")
        }}
        onPointerEnter={(ev) => {
          if (ev.pointerType !== "mouse" || abierto() !== "no") return
          clearTimeout(reloj)
          reloj = setTimeout(() => abrir("paso"), ESPERA_ABRIR)
        }}
        onPointerLeave={salir}
      >
        {props.children}
      </button>
      <Show when={abierto() !== "no" && entrada()}>
        {(g) => (
          <Portal mount={document.body}>
            <div
              ref={(el) => (caja = el)}
              id={id}
              class="exp"
              role="dialog"
              aria-label={g().titulo}
              style={
                posicion() === null
                  ? { visibility: "hidden" }
                  : {
                      left: `${posicion()?.left}px`,
                      top: `${posicion()?.top}px`,
                    }
              }
              onPointerEnter={() => clearTimeout(reloj)}
              onPointerLeave={salir}
            >
              <h3>{g().titulo}</h3>
              <p>{g().texto}</p>
              <Show when={g().relacionados.length > 0}>
                <div class="rel">
                  <For each={g().relacionados}>
                    {(rel) => (
                      <button
                        type="button"
                        onClick={() => {
                          setAbierto("fijo")
                          setMostrada(rel)
                          requestAnimationFrame(colocar)
                        }}
                      >
                        {GLOSARIO[rel]?.titulo ?? rel}
                      </button>
                    )}
                  </For>
                </div>
              </Show>
            </div>
          </Portal>
        )}
      </Show>
    </>
  )
}

/** Texto con términos marcados como `[[clave|texto]]`. */
export const ConTerminos = (props: { readonly texto: string }) => {
  const trozos = createMemo(() => {
    const salida: Array<{
      readonly texto: string
      readonly clave: string | null
    }> = []
    const patron = /\[\[([\w-]+)\|([^\]]+)\]\]/g
    let desde = 0
    for (const encaje of props.texto.matchAll(patron)) {
      const indice = encaje.index
      if (indice > desde)
        salida.push({ texto: props.texto.slice(desde, indice), clave: null })
      salida.push({ texto: encaje[2] ?? "", clave: encaje[1] ?? null })
      desde = indice + encaje[0].length
    }
    if (desde < props.texto.length)
      salida.push({ texto: props.texto.slice(desde), clave: null })
    return salida
  })
  return (
    <For each={trozos()}>
      {(trozo) =>
        trozo.clave === null ? (
          trozo.texto
        ) : (
          <Termino clave={trozo.clave}>{trozo.texto}</Termino>
        )
      }
    </For>
  )
}
