import { Loading, Match, Switch, onSettled, useContext } from "solid-js"

import type { MotorIrpf } from "@/lib/dominio/irpf/index"

import { Auditar } from "./auditar/Auditar"
import { ModalBoe } from "./boe/ModalBoe"
import { Barra } from "./componentes/Barra"
import { Hoja } from "./componentes/Hoja"
import { Lente } from "./componentes/Lente"
import { Pie } from "./componentes/Pie"
import { ContextoEstado, crearEstado } from "./estado/estado"
import { Graficas } from "./graficas/Graficas"

/** Mientras llega la primera liquidación: la estructura de la página, sin texto. */
const Esqueleto = () => (
  <div class="app" aria-busy="true">
    <header class="barra" />
    <main class="principal">
      <section class="tarjeta" />
      <aside class="tarjeta" />
    </main>
    <footer class="pie" />
  </div>
)

const Pagina = () => {
  const estado = useContext(ContextoEstado)
  onSettled(() => {
    const alVolver = () => estado.acciones.restaurar(window.location.hash)
    window.addEventListener("popstate", alVolver)
    return () => window.removeEventListener("popstate", alVolver)
  })
  return (
    <div class="app">
      <Barra />
      <Switch>
        <Match when={estado.ui.modo === "auditar"}>
          <Auditar />
        </Match>
        <Match when={estado.ui.vista === "graficas"}>
          <Graficas />
        </Match>
        <Match when={true}>
          <main class="principal">
            <Hoja />
            <Lente />
          </main>
        </Match>
      </Switch>
      <Pie />
      <ModalBoe />
    </div>
  )
}

export function App(props: { readonly motor: MotorIrpf }) {
  return (
    <ContextoEstado value={crearEstado(props.motor)}>
      <Loading fallback={<Esqueleto />}>
        <Pagina />
      </Loading>
    </ContextoEstado>
  )
}
