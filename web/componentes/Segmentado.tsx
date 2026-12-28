/**
 * Grupo de botones de alternancia (`aria-pressed`). Cada texto reserva el
 * ancho de su versión en negrita: pulsar no mueve nada en la barra.
 */
import type { JSX } from "@solidjs/web"
import { For } from "solid-js"

import { aria } from "./aria"

export interface OpcionSegmentada<V extends string> {
  readonly valor: V
  readonly texto: string
  readonly antes?: JSX.Element
  readonly despues?: JSX.Element
}

interface Props<V extends string> {
  readonly etiqueta: string
  readonly opciones: ReadonlyArray<OpcionSegmentada<V>>
  readonly valor: V
  readonly alCambiar: (valor: V) => void
  readonly clase?: string
  readonly oculto?: boolean
}

export const Segmentado = <V extends string>(props: Props<V>) => (
  <div
    class={["seg", props.clase ?? "", { "seg--oculto": props.oculto === true }]}
    role="group"
    aria-label={props.etiqueta}
    aria-hidden={props.oculto === true ? "true" : undefined}
    inert={props.oculto === true}
  >
    <For each={props.opciones}>
      {(opcion) => (
        <button
          type="button"
          aria-pressed={aria(props.valor === opcion.valor)}
          onClick={() => props.alCambiar(opcion.valor)}
        >
          {opcion.antes}
          <span class="seg-txt" data-texto={opcion.texto}>
            {opcion.texto}
          </span>
          {opcion.despues}
        </button>
      )}
    </For>
  </div>
)
