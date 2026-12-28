/**
 * El panel de la lente. En un ordenador es la columna de la derecha. En un
 * móvil es una hoja que sube desde abajo: plegada enseña la cifra elegida,
 * tocar una fila la sube a media altura (la hoja y sus carriles siguen a la
 * vista encima) y se puede ampliar a pantalla completa.
 *
 * El anuncio dice a quien usa un lector de pantalla qué cuenta y qué ley
 * enseña la lente cuando cambia de cifra, una vez y sin repetirse.
 */
// El anuncio espera a que la selección se asiente, con un temporizador del DOM.
// @effect-diagnostics effect/globalTimers:off
import type { JSX } from "@solidjs/web"
import { Show, createEffect, createSignal, useContext } from "solid-js"

import { ContextoEstado } from "../estado/estado"
import { aria } from "./aria"
import { IconoAbajo, IconoAmpliar, IconoReducir } from "./iconos"

export interface Resumen {
  readonly nombre: string
  readonly cifra: string
}

const ESPERA_ANUNCIO = 450

export const PanelLente = (props: {
  readonly etiqueta: string
  readonly clase?: string
  readonly ocupado?: boolean
  readonly resumen: Resumen | null
  /**
   * Qué decir cuando cambia la cifra que enseña la lente (`claveAnuncio`).
   * Editar un importe no cambia la clave: no se repite a cada pulsación.
   */
  readonly claveAnuncio?: string | null
  readonly anuncio?: string | null
  readonly children: JSX.Element
}) => {
  const estado = useContext(ContextoEstado)
  const [dicho, setDicho] = createSignal("")
  let primero = true
  createEffect(
    () => props.claveAnuncio ?? null,
    (clave) => {
      // Lo que se ve al cargar no se anuncia: solo los cambios.
      if (primero) {
        primero = false
        return
      }
      if (clave === null) return
      const t = setTimeout(() => setDicho(props.anuncio ?? ""), ESPERA_ANUNCIO)
      return () => clearTimeout(t)
    }
  )
  const abierta = () => estado.hojaMovil() !== "plegada"
  return (
    <aside
      class={["tarjeta", "lente", props.clase ?? ""]}
      aria-label={props.etiqueta}
      aria-busy={props.ocupado === true ? "true" : undefined}
      data-hoja={estado.hojaMovil()}
    >
      <div class="asa">
        <button
          type="button"
          class="asa-btn"
          aria-expanded={aria(abierta())}
          onClick={() =>
            estado.acciones.cambiarLente(abierta() ? "plegada" : "media")
          }
        >
          <span class="asa-agarre" aria-hidden="true" />
          <Show
            when={
              abierta()
                ? null
                : (props.resumen ?? { nombre: props.etiqueta, cifra: "" })
            }
            fallback={<span class="oculto-visual">Plegar la lente</span>}
          >
            {(r) => (
              <>
                <span class="asa-nombre">
                  <span class="oculto-visual">
                    Abrir la fórmula y la ley de{" "}
                  </span>
                  {r().nombre}
                </span>
                <Show when={r().cifra !== ""}>
                  <b class="asa-cifra">{r().cifra}</b>
                </Show>
              </>
            )}
          </Show>
          <span class={["asa-flecha", { arriba: !abierta() }]}>
            <IconoAbajo />
          </span>
        </button>
        <Show when={abierta()}>
          <button
            type="button"
            class="asa-ampliar"
            aria-label={
              estado.hojaMovil() === "completa"
                ? "Reducir la lente"
                : "Ampliar la lente"
            }
            onClick={() =>
              estado.acciones.cambiarLente(
                estado.hojaMovil() === "completa" ? "media" : "completa"
              )
            }
          >
            <Show
              when={estado.hojaMovil() === "completa"}
              fallback={<IconoAmpliar />}
            >
              <IconoReducir />
            </Show>
          </button>
        </Show>
      </div>
      <p class="oculto-visual" role="status">
        {dicho()}
      </p>
      {props.children}
    </aside>
  )
}
