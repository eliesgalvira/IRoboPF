/**
 * Abrir un JSON pegado o desde un fichero: un caso, una declaración. El
 * texto se lee en el navegador y no sale de él. Si `leer` no lo acepta, el
 * motivo se explica en el propio diálogo.
 */
import type { JSX } from "@solidjs/web"
import { Show, createEffect, createSignal, createUniqueId } from "solid-js"

import type { MotivoNoLiquidada } from "../modelo/motor"
import { textoDelMotor, tituloMotivo } from "../modelo/textos"
import { IconoCerrar } from "./iconos"

export const DialogoJson = (props: {
  readonly abierto: boolean
  readonly alCerrar: () => void
  readonly titulo: string
  readonly etiqueta: JSX.Element
  /** Acepta el texto (y devuelve `null`) o explica por qué no. */
  readonly leer: (texto: string) => MotivoNoLiquidada | null
  /** Título del motivo, si el diálogo sabe nombrarlo mejor que el motor. */
  readonly titular?: (motivo: MotivoNoLiquidada) => string
}) => {
  const id = createUniqueId()
  const [texto, setTexto] = createSignal("")
  const [error, setError] = createSignal<MotivoNoLiquidada | null>(null)
  let dialogo: HTMLDialogElement | undefined
  let fichero: HTMLInputElement | undefined

  createEffect(
    () => props.abierto,
    (abierto) => {
      if (dialogo === undefined) return
      if (abierto && !dialogo.open) dialogo.showModal()
      if (!abierto && dialogo.open) dialogo.close()
    }
  )

  const abrir = (contenido: string) => {
    const motivo = props.leer(contenido)
    setError(motivo)
    if (motivo !== null) return
    setTexto("")
    props.alCerrar()
  }

  return (
    <dialog
      ref={(el) => (dialogo = el)}
      class="dialogo"
      aria-labelledby={`${id}-titulo`}
      onClose={() => props.alCerrar()}
      onClick={(ev) => {
        if (ev.target === dialogo) props.alCerrar()
      }}
    >
      <form
        method="dialog"
        class="dialogo-cuerpo"
        onSubmit={(ev) => {
          ev.preventDefault()
          abrir(texto())
        }}
      >
        <header class="dialogo-cab">
          <h2 id={`${id}-titulo`}>{props.titulo}</h2>
          <button
            type="button"
            class="dialogo-cerrar"
            aria-label="Cerrar"
            onClick={() => props.alCerrar()}
          >
            <IconoCerrar />
          </button>
        </header>
        <label class="dialogo-etiqueta" for={`${id}-texto`}>
          {props.etiqueta}
        </label>
        <textarea
          id={`${id}-texto`}
          class="dialogo-texto"
          spellcheck={false}
          value={texto()}
          onInput={(ev) => setTexto(ev.currentTarget.value)}
          aria-invalid={error() === null ? undefined : "true"}
          aria-describedby={error() !== null ? `${id}-error` : undefined}
        />
        <Show when={error()}>
          {(motivo) => (
            <div id={`${id}-error`} class="aviso" role="alert">
              <b>
                {props.titular?.(motivo()) ?? tituloMotivo(motivo().codigo)}
              </b>
              <Show
                when={
                  motivo().campos.find((c) => c.clave === "detalle") ??
                  motivo().campos.find((c) => c.clave === "motivo")
                }
              >
                {(campo) => <span>{textoDelMotor(campo().valor)}</span>}
              </Show>
            </div>
          )}
        </Show>
        <footer class="dialogo-pie">
          <input
            ref={(el) => (fichero = el)}
            type="file"
            accept="application/json,.json"
            class="oculto"
            onChange={(ev) => {
              const elegido = ev.currentTarget.files?.[0]
              ev.currentTarget.value = ""
              if (elegido === undefined) return
              void elegido.text().then((contenido) => {
                setTexto(contenido)
                abrir(contenido)
              })
            }}
          />
          <button type="button" class="boton" onClick={() => fichero?.click()}>
            Elegir un fichero
          </button>
          <button
            type="submit"
            class="boton boton--primario"
            disabled={texto().trim() === ""}
          >
            Abrir
          </button>
        </footer>
      </form>
    </dialog>
  )
}
