/**
 * Las citas de una cifra, en la voz de la ley: el literal sellado si lo hay,
 * la norma y el precepto, y el paso a la hoja del BOE. Todo sale de
 * `ReferenciaLegalBoe`.
 */
import { For, Show, useContext } from "solid-js"

import type { ReferenciaLegalBoe } from "@/lib/procedencia/consulta-pura"

import { ContextoEstado } from "../estado/estado"
import { normaCortaDeCita, normaDeCita, preceptoDeCita } from "../modelo/textos"
import { IconoDerecha } from "./iconos"

export const Citas = (props: {
  readonly origen: string
  readonly citas: ReadonlyArray<ReferenciaLegalBoe>
}) => {
  const estado = useContext(ContextoEstado)
  return (
    <div class="leyes">
      <For each={props.citas}>
        {(cita, i) => (
          <figure class={["ley", { "ley--tira": cita.literal === null }]}>
            <Show when={cita.literal}>
              {(literal) => (
                <blockquote cite={cita.urlOficial} lang="es">
                  «{literal()}»
                </blockquote>
              )}
            </Show>
            <figcaption class="ley-pie">
              <span>
                <b title={normaDeCita(cita)}>{normaCortaDeCita(cita)}</b>,{" "}
                {preceptoDeCita(cita)}
              </span>
              <button
                type="button"
                class="ley-abrir"
                onClick={() => estado.acciones.abrirBoe(props.origen, i())}
              >
                Ver en el BOE
                <IconoDerecha />
              </button>
            </figcaption>
          </figure>
        )}
      </For>
    </div>
  )
}
