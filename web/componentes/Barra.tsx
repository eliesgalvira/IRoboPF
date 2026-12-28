/** Barra superior: marca, caso, vista, sentido del cálculo y tema. */
// La transición de tema se retira con un temporizador del DOM, fuera de cualquier programa Effect.
// @effect-diagnostics effect/globalTimers:off
import { Show, createMemo, createSignal, useContext } from "solid-js"

import { residenciaDe, salarioDe } from "../modelo/caso"
import { CASOS, casoDesdeJson } from "../modelo/casos"
import { conEuro, formatearEurosEnteros } from "../modelo/dinero"
import { COMUNIDADES, NOMBRES_CASOS } from "../modelo/textos"
import { ContextoEstado } from "../estado/estado"
import { DialogoJson } from "./DialogoJson"
import {
  IconoAbajo,
  IconoDerecha,
  IconoIzquierda,
  IconoLuna,
  IconoSol,
} from "./iconos"
import { type ElementoMenu, MenuBoton } from "./Menu"
import { aria } from "./aria"
import { Segmentado } from "./Segmentado"

const sinMovimiento = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches

export const Barra = () => {
  const estado = useContext(ContextoEstado)
  const [dialogo, setDialogo] = createSignal(false)

  const caso = () => estado.vigente()?.caso ?? estado.caso()
  const rotulo = createMemo(() => {
    const c = caso()
    const salario = salarioDe(c)
    const comunidad = COMUNIDADES[residenciaDe(c)]
    return salario === null
      ? comunidad
      : `${comunidad}, ${conEuro(formatearEurosEnteros(salario))}`
  })

  const elementos = createMemo(
    (): ReadonlyArray<ElementoMenu> => [
      ...CASOS.map(
        (c): ElementoMenu => ({
          clave: c.id,
          texto: NOMBRES_CASOS[c.id],
          marcado: caso().id === c.id,
          alElegir: () => estado.acciones.cargarCaso(c.id),
        })
      ),
      {
        clave: "json",
        texto: "Pegar o abrir un caso en JSON",
        separadorAntes: true,
        alElegir: () => setDialogo(true),
      },
    ]
  )

  const alternarTema = () => {
    const raiz = document.documentElement
    if (!sinMovimiento()) {
      raiz.classList.add("cambiando")
      setTimeout(() => raiz.classList.remove("cambiando"), 520)
    }
    estado.acciones.alternarTema()
  }

  return (
    <header class="barra">
      <div class="barra-izq">
        <span class="marca">IRoboPF</span>
        <span class="caso-ranura">
          <MenuBoton
            clase="caso-btn"
            etiqueta="Caso"
            titulo={rotulo()}
            elementos={elementos()}
          >
            <b>{rotulo()}</b>
            <IconoAbajo />
          </MenuBoton>
        </span>
        <Segmentado
          etiqueta="Vista"
          valor={estado.ui.vista}
          alCambiar={estado.acciones.cambiarVista}
          oculto={estado.ui.modo === "auditar"}
          opciones={[
            { valor: "hoja", texto: "Hoja" },
            { valor: "graficas", texto: "Gráficas" },
          ]}
        />
      </div>
      <Segmentado
        etiqueta="Sentido del cálculo"
        clase="seg--sentido"
        valor={estado.ui.modo}
        alCambiar={estado.acciones.cambiarModo}
        opciones={[
          { valor: "liquidar", texto: "Liquidar", despues: <IconoDerecha /> },
          { valor: "auditar", texto: "Auditar", antes: <IconoIzquierda /> },
        ]}
      />
      <div class="barra-der">
        <button
          type="button"
          class="icono-btn"
          aria-label="Tema oscuro"
          aria-pressed={aria(estado.ui.tema === "oscuro")}
          onClick={alternarTema}
        >
          <Show when={estado.ui.tema === "oscuro"} fallback={<IconoLuna />}>
            <IconoSol />
          </Show>
        </button>
      </div>
      <DialogoJson
        abierto={dialogo()}
        alCerrar={() => setDialogo(false)}
        titulo="Abrir un caso en JSON"
        etiqueta={
          <>
            El mismo formato que lee <code>irobopf liquidar</code>
          </>
        }
        leer={(texto) => {
          const leido = casoDesdeJson(texto)
          if (leido._tag === "NoLeido") return leido.motivo
          estado.acciones.cargarJson(leido.caso)
          return null
        }}
      />
    </header>
  )
}
