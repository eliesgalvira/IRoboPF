/**
 * Del coste laboral al neto: una barra apilada con lo que paga la empresa
 * por el salario del caso y en qué se queda. Las cotizaciones van rayadas y
 * las demás partes lisas, y la tabla de debajo, en el mismo orden que la
 * barra, nombra cada parte: el color nunca es la única pista.
 */
import Decimal from "decimal.js"
import { For, Match, Show, Switch, createMemo, useContext } from "solid-js"

import { ContextoEstado } from "../estado/estado"
import { cotizacionDe } from "../modelo/caso"
import { type Coste, type IdParteCoste, costeDelCaso } from "../modelo/coste"
import { conEuro, formatearEuros, formatearPorcentaje } from "../modelo/dinero"
import { FILA_CIERRE } from "../modelo/hoja"
import { ContextoGraficas } from "./contexto"

const NOMBRES: Readonly<Record<IdParteCoste, string>> = {
  neto: "Neto",
  irpf: "IRPF",
  otros: "Otros gastos del trabajo",
  trabajador: "Cotización del trabajador",
  empresa: "Cotización de la empresa",
}

const rayada = (id: IdParteCoste | "salario") =>
  id === "trabajador" || id === "empresa"

export const CosteLaboral = () => {
  const estado = useContext(ContextoEstado)
  const g = useContext(ContextoGraficas)

  const coste = createMemo((): Coste => {
    const d = g.datos()
    return d.neto === null
      ? { _tag: "NoDisponible", motivo: "" }
      : costeDelCaso(
          d.salario,
          d.ejercicio,
          d.neto,
          cotizacionDe(d.l.casoEfectivo)
        )
  })

  const claveDeCampo = (campo: "salario" | "cotizacion") =>
    estado.filas().find((f) => f.campo === campo)?.clave ?? null

  /** Las partes que se dibujan, con su nombre y cómo se abre su procedencia. */
  const partes = createMemo(() => {
    const c = coste()
    if (c._tag === "Repartido")
      return c.partes.map((p) => ({
        id: p.id,
        nombre:
          p.id === "trabajador" &&
          p.parte !== null &&
          claveDeCampo("cotizacion") === null
            ? p.parte.etiqueta
            : NOMBRES[p.id],
        centimos: p.centimos,
      }))
    if (c._tag === "ConOtrasRentas")
      return [
        {
          id: "salario" as const,
          nombre: "Salario bruto",
          centimos: c.salario,
        },
        {
          id: "empresa" as const,
          nombre: NOMBRES.empresa,
          centimos: c.empresa.centimos,
        },
      ]
    return []
  })
  const total = () => {
    const c = coste()
    return c._tag === "Repartido" || c._tag === "ConOtrasRentas" ? c.coste : 0n
  }
  /** La cotización del trabajador de la hoja, si no es la del régimen general con el que se calcula la de la empresa. */
  const otraCotizacion = () => {
    const c = coste()
    if (c._tag !== "Repartido") return null
    const propia = c.partes.find((p) => p.id === "trabajador")?.centimos ?? null
    return propia === null || propia === c.empresa.trabajadorRegimen
      ? null
      : { propia, regimen: c.empresa.trabajadorRegimen }
  }
  const dibujable = () =>
    partes().every((p) => p.centimos >= 0n) && total() > 0n
  const porcentaje = (centimos: bigint) =>
    formatearPorcentaje(
      new Decimal(centimos.toString()).div(total().toString()).mul(100)
    )

  const abrirParte = (id: IdParteCoste | "salario", el: HTMLElement) => {
    const c = coste()
    switch (id) {
      case "neto":
      case "otros":
        return g.abrirLente("derivada:neto", el)
      case "irpf":
        return g.abrirLente(FILA_CIERRE, el)
      case "trabajador": {
        const clave = claveDeCampo("cotizacion")
        return clave === null
          ? g.abrirLente("derivada:neto", el)
          : g.abrirLente(clave, el)
      }
      case "salario": {
        const clave = claveDeCampo("salario")
        return clave === null ? undefined : g.abrirLente(clave, el)
      }
      case "empresa":
        if (c._tag !== "Repartido" && c._tag !== "ConOtrasRentas") return
        estado.acciones.seleccionar(claveDeCampo("salario") ?? FILA_CIERRE)
        return g.abrir(
          { _tag: "Empresa", empresa: c.empresa, coste: c.coste },
          el
        )
    }
  }

  return (
    <section class="tarjeta g-coste" aria-labelledby="g-coste-titulo">
      <h2 id="g-coste-titulo" class="g-tit">
        Del coste laboral al neto
      </h2>
      <Switch>
        <Match when={coste()._tag === "SinSalario"}>
          <p class="g-sub">
            Este caso no tiene salario: no hay coste laboral que repartir.
          </p>
        </Match>
        <Match when={coste()._tag === "NoDisponible" ? coste() : null}>
          {(c) => (
            <p class="g-sub">
              {(c() as { motivo: string }).motivo ||
                "La hoja no sabe sumar los ingresos de este caso."}
            </p>
          )}
        </Match>
        <Match when={total() > 0n}>
          <p class="g-sub">
            Lo que paga la empresa por tu salario:{" "}
            <button
              type="button"
              class="g-boton-txt"
              onClick={(ev) => abrirParte("empresa", ev.currentTarget)}
            >
              {conEuro(formatearEuros(total()))}
            </button>
          </p>
          <Show when={dibujable()}>
            <div class="g-barra" aria-hidden="true">
              <For each={partes()}>
                {(p) => (
                  <div
                    class={[
                      "g-barra-seg",
                      `g-k-${p.id}`,
                      { rayada: rayada(p.id) },
                    ]}
                    style={{ flex: `${Number(p.centimos)} 1 0` }}
                    onClick={(ev) => abrirParte(p.id, ev.currentTarget)}
                  />
                )}
              </For>
            </div>
          </Show>
          <table class="g-coste-tabla">
            <caption class="oculto-visual">
              Reparto del coste laboral, en el orden de la barra
            </caption>
            <thead class="oculto-visual">
              <tr>
                <th scope="col">Parte</th>
                <th scope="col">Importe</th>
                <th scope="col">Sobre el coste laboral</th>
              </tr>
            </thead>
            <tbody>
              <For each={partes()}>
                {(p) => (
                  <tr>
                    <th scope="row">
                      <i
                        class={[
                          "g-muestra",
                          `g-k-${p.id}`,
                          { rayada: rayada(p.id) },
                        ]}
                        aria-hidden="true"
                      />
                      <button
                        type="button"
                        class="g-boton-txt"
                        onClick={(ev) => abrirParte(p.id, ev.currentTarget)}
                      >
                        {p.nombre}
                      </button>
                    </th>
                    <td>{conEuro(formatearEuros(p.centimos))}</td>
                    <td class="g-tenue">{porcentaje(p.centimos)}</td>
                  </tr>
                )}
              </For>
            </tbody>
          </table>
          <Show when={otraCotizacion()}>
            {(o) => (
              <p class="g-nota-pie">
                Tu hoja lleva {conEuro(formatearEuros(o().propia))} de
                cotización del trabajador y el régimen general daría{" "}
                {conEuro(formatearEuros(o().regimen))} con este salario. La de
                la empresa sale de ese régimen general.
              </p>
            )}
          </Show>
          <Show when={coste()._tag === "ConOtrasRentas"}>
            <p class="g-nota-pie">
              Tu declaración tiene más rentas que el salario y su IRPF es uno
              para todas. La ley no dice qué parte es del salario, así que aquí
              no se reparte.
            </p>
          </Show>
        </Match>
      </Switch>
    </section>
  )
}
