/**
 * La base liquidable general en cada escala, estatal y autonómica, con el
 * mismo componente de tramos que la lente. La vista de tabla añade a cada
 * barra su tabla de tramos.
 */
import { For, Show, createMemo, createSignal, useContext } from "solid-js"

import type { IdNodoProcedencia } from "@/lib/dominio/irpf/auditoria/grafo-procedencia"

import { aria } from "../componentes/aria"
import { Tramos } from "../componentes/Tramos"
import { conEuro, formatearEuros } from "../modelo/dinero"
import { tramosDeNodo } from "../modelo/escala"
import { COMUNIDADES } from "../modelo/textos"
import { ContextoGraficas } from "./contexto"

const BASE = "bases.base_liquidable_general" as IdNodoProcedencia
const ESCALAS = [
  {
    id: "cuota_general.escala_sobre_base_estatal" as IdNodoProcedencia,
    estatal: true,
  },
  {
    id: "cuota_general.escala_sobre_base_autonomica" as IdNodoProcedencia,
    estatal: false,
  },
]

export const Escalas = () => {
  const g = useContext(ContextoGraficas)
  const [tabla, setTabla] = createSignal(false)

  const base = createMemo(() => g.datos().l.grafo.porId[BASE] ?? null)
  const escalas = createMemo(() => {
    const { l, residencia } = g.datos()
    return ESCALAS.flatMap((e) => {
      const nodo = l.grafo.porId[e.id]
      const tramos = tramosDeNodo(l.liquidacion, e.id)
      return nodo === undefined || tramos === null
        ? []
        : [
            {
              id: e.id,
              nombre: e.estatal ? "Estatal" : COMUNIDADES[residencia],
              nodo,
              tramos,
            },
          ]
    })
  })

  return (
    <section class="tarjeta g-escalas" aria-labelledby="g-escalas-titulo">
      <div class="g-cab g-cab--simple">
        <div class="g-cab-txt">
          <h2 id="g-escalas-titulo" class="g-tit">
            Tu base en cada escala
          </h2>
          <Show when={base()}>
            {(b) => (
              <p class="g-sub">
                Base liquidable general de{" "}
                <button
                  type="button"
                  class="g-boton-txt"
                  onClick={(ev) =>
                    g.abrirLente(`nodo:${BASE}`, ev.currentTarget)
                  }
                >
                  {conEuro(formatearEuros(b().cifra.centimos))}
                </button>
                , tramo a tramo
              </p>
            )}
          </Show>
        </div>
        <button
          type="button"
          class="g-tabla-btn"
          aria-pressed={aria(tabla())}
          onClick={() => setTabla((t) => !t)}
        >
          Tabla
        </button>
      </div>
      <div class="g-escalas-cuerpo">
        <For each={escalas()}>
          {(e) => (
            <div class="g-escala">
              <h3 class="g-escala-cab">
                <span>{e.nombre}</span>
                <button
                  type="button"
                  class="g-boton-cifra g-boton-cifra--media"
                  onClick={(ev) =>
                    g.abrirLente(`nodo:${e.id}`, ev.currentTarget)
                  }
                >
                  {conEuro(formatearEuros(e.nodo.cifra.centimos))}
                </button>
              </h3>
              <Tramos tramos={e.tramos} tabla={tabla()} />
            </div>
          )}
        </For>
        <Show when={escalas().length === 0}>
          <p class="g-sub">
            Este caso no tiene base liquidable general sobre la que aplicar las
            escalas.
          </p>
        </Show>
        <Show when={!tabla() && escalas().length > 0}>
          <p class="g-nota-pie">
            La parte rayada es la base que cubre el mínimo personal y familiar:
            la escala sobre ella se resta de la cuota.
          </p>
        </Show>
      </div>
    </section>
  )
}
