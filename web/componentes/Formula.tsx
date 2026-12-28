/**
 * La fórmula de una cifra en columnas: cada término es un chip con su
 * importe debajo (y el de la referencia si se compara). Los chips de filas
 * de la hoja llevan el color de su carril; los nodos sin fila abren su
 * propia lente; los datos del catálogo van en la voz de la ley.
 */
import { For, Show, createMemo, useContext } from "solid-js"

import type { NodoProcedencia } from "@/lib/dominio/irpf/auditoria/grafo-procedencia"

import { formatearEuros } from "../modelo/dinero"
import type {
  Expresion,
  Formula as FormulaModelo,
  Termino,
} from "../modelo/formula"
import type { Fila } from "../modelo/hoja"
import { textoDelMotor } from "../modelo/textos"
import { ContextoEstado } from "../estado/estado"

export type Ficha =
  | { readonly k: "op"; readonly s: string }
  | { readonly k: "fila"; readonly fila: Fila }
  | {
      readonly k: "nodo"
      readonly nodo: NodoProcedencia
      readonly simbolo: string
    }
  | {
      readonly k: "dato"
      readonly simbolo: string
      readonly etiqueta: string
      readonly valor: string
      readonly centimos: bigint | null
      readonly origen: "hecho" | "catalogo"
    }

const op = (s: string): Ficha => ({ k: "op", s })

const deExpresion = (e: Expresion): ReadonlyArray<Ficha> => {
  switch (e._tag) {
    case "Fila":
      return [{ k: "fila", fila: e.fila }]
    case "Nodo":
      return [{ k: "nodo", nodo: e.nodo, simbolo: e.simbolo }]
    case "Dato":
      return [
        {
          k: "dato",
          simbolo: e.simbolo,
          etiqueta: e.etiqueta,
          valor: e.valor,
          centimos: e.centimos,
          origen: e.origen,
        },
      ]
    case "Suma":
      return [
        op(e.sueloCero ? "máx(0," : "("),
        ...deTerminos(e.terminos),
        op(")"),
      ]
  }
}

const deTerminos = (terminos: ReadonlyArray<Termino>): ReadonlyArray<Ficha> =>
  terminos.flatMap((t, i) => [
    ...(i > 0 ? [op(t.signo > 0 ? "+" : "−")] : t.signo < 0 ? [op("−")] : []),
    ...deExpresion(t.expresion),
  ])

/** Fichas del cuerpo de una fórmula. `regla` nombra la función de una regla no lineal. */
export const fichasDeFormula = (
  formula: FormulaModelo,
  regla: string
): ReadonlyArray<Ficha> => {
  const { cuerpo } = formula
  switch (cuerpo._tag) {
    case "Dato":
      return []
    case "Suma":
      return cuerpo.sueloCero
        ? [op("máx(0,"), ...deTerminos(cuerpo.terminos), op(")")]
        : deTerminos(cuerpo.terminos)
    case "Funcion":
      return [
        op(`${cuerpo.nombre ?? regla}(`),
        ...cuerpo.argumentos.flatMap((a, i) => [
          ...(i > 0 ? [op(",")] : []),
          ...deExpresion(a),
        ]),
        op(")"),
      ]
  }
}

/**
 * Las fichas en los términos de la suma de arriba, y cada término en tramos
 * que no se parten. La fórmula salta de línea entre términos, y sólo dentro
 * de uno si no cabe entero.
 *
 * El operador cierra su tramo: en una fórmula partida el `+` queda al final
 * de la línea, sobre cada fila de importes, y ninguna línea se lee como una
 * igualdad completa que no lo es.
 */
const agrupar = (fichas: ReadonlyArray<Ficha>) => {
  const terminos: Array<Array<Array<Ficha>>> = [[[]]]
  let nivel = 0
  for (const f of fichas) {
    const termino = terminos[terminos.length - 1]!
    const tramo = termino[termino.length - 1]!
    tramo.push(f)
    if (f.k !== "op") continue
    if (f.s.includes("(")) nivel++
    if (f.s === ")") nivel--
    // Un signo al principio de un tramo es el del término, no un corte.
    const corta =
      f.s === "," || ((f.s === "+" || f.s === "−") && tramo.length > 1)
    if (!corta) continue
    if (nivel === 0) terminos.push([[]])
    else termino.push([])
  }
  return terminos
    .map((termino) => termino.filter((tramo) => tramo.length > 0))
    .filter((termino) => termino.length > 0)
}

/**
 * Las fichas de un tramo en piezas que van siempre juntas: lo que abre un
 * paréntesis con la ficha que le sigue, y lo que lo cierra o la continúa
 * (`)`, `+`, `−`, la coma) con la ficha anterior. Un operador nunca queda
 * solo en una línea.
 */
const enPiezas = (tramo: ReadonlyArray<Ficha>) => {
  const piezas: Array<Array<Ficha>> = []
  let abre = false
  for (const ficha of tramo) {
    const operador = ficha.k === "op"
    const abreParentesis = operador && ficha.s.includes("(")
    const ultima = piezas[piezas.length - 1]
    if (ultima !== undefined && (abre || (operador && !abreParentesis)))
      ultima.push(ficha)
    else piezas.push([ficha])
    abre = abreParentesis
  }
  return piezas
}

/** Lo que se pinta donde la otra columna no trae cifra. */
const SIN_CIFRA = "–"

interface Props {
  readonly simbolo: string
  readonly valor: string
  readonly valorComparado: string | null
  readonly fichas: ReadonlyArray<Ficha>
}

export const Formula = (props: Props) => {
  const estado = useContext(ContextoEstado)
  const comparada = createMemo(() => {
    const c = estado.comparacion()
    return c?._tag === "Comparada" && estado.ui.modo !== "auditar" ? c : null
  })
  /** En Auditar, la segunda cifra es la que declara la otra declaración. */
  const declarado = (nodo: string) => {
    const a = estado.auditoria()
    const casilla =
      a?._tag === "Auditada"
        ? a.porNodo.get(nodo as NodoProcedencia["id"])
        : undefined
    return casilla === undefined ? SIN_CIFRA : formatearEuros(casilla.externo)
  }
  const doble = () => props.valorComparado !== null
  const terminos = createMemo(() => agrupar(props.fichas))

  const valorFila = (fila: Fila, centimos: bigint) =>
    fila.unidad === "personas" ? centimos.toString() : formatearEuros(centimos)
  const comparadoFila = (fila: Fila) => {
    if (estado.ui.modo === "auditar")
      return fila.origen._tag === "Nodo"
        ? declarado(fila.origen.nodo)
        : SIN_CIFRA
    const ref = comparada()?.porFila.get(fila.clave)
    return ref === undefined ? SIN_CIFRA : valorFila(fila, ref.centimos)
  }
  const comparadoNodo = (nodo: NodoProcedencia) => {
    if (estado.ui.modo === "auditar") return declarado(nodo.id)
    const c = comparada()
    const otro = c?.grafo.porId[nodo.id]
    if (
      c === null ||
      otro === undefined ||
      c.sinRetenciones?.nodos.has(nodo.id) === true
    )
      return SIN_CIFRA
    return c.deflactor === null
      ? formatearEuros(otro.cifra.centimos)
      : SIN_CIFRA
  }

  const Operador = (p: { readonly s: string }) => (
    <div class="f-o">
      <span>{p.s}</span>
      <span>{p.s}</span>
      <Show when={doble()}>
        <span>{p.s}</span>
      </Show>
    </div>
  )

  return (
    <div class="f">
      <For each={terminos()}>
        {(termino, t) => (
          <div class="f-s">
            <For each={termino}>
              {(grupo, i) => (
                <div class="f-g">
                  <Show when={t() === 0 && i() === 0}>
                    <div class="f-p">
                      <div class="f-t f-res">
                        <span class="chip chip--res">{props.simbolo}</span>
                        <span class="f-v">{props.valor}</span>
                        <Show when={props.valorComparado}>
                          {(v) => <span class="f-v f-v--cmp">{v()}</span>}
                        </Show>
                      </div>
                      <Operador s="=" />
                    </div>
                  </Show>
                  <For each={enPiezas(grupo)}>
                    {(pieza) => (
                      <div class="f-p">
                        <For each={pieza}>
                          {(ficha) => {
                            switch (ficha.k) {
                              case "op":
                                return <Operador s={ficha.s} />
                              case "fila":
                                return (
                                  <div class="f-t">
                                    <button
                                      type="button"
                                      class={[
                                        "chip",
                                        estado
                                          .colores()
                                          .get(ficha.fila.clave) ?? "",
                                      ]}
                                      onClick={() =>
                                        estado.acciones.seleccionar(
                                          ficha.fila.clave,
                                          ficha.fila.grupo
                                        )
                                      }
                                    >
                                      {ficha.fila.simbolo}
                                    </button>
                                    <span class="f-v">
                                      {valorFila(
                                        ficha.fila,
                                        ficha.fila.centimos
                                      )}
                                    </span>
                                    <Show when={doble()}>
                                      <span class="f-v f-v--cmp">
                                        {comparadoFila(ficha.fila)}
                                      </span>
                                    </Show>
                                  </div>
                                )
                              case "nodo":
                                return (
                                  <div class="f-t">
                                    <button
                                      type="button"
                                      class="chip chip--neutro"
                                      title={textoDelMotor(ficha.nodo.etiqueta)}
                                      onClick={() =>
                                        estado.acciones.seleccionar(
                                          `nodo:${ficha.nodo.id}`
                                        )
                                      }
                                    >
                                      {ficha.simbolo}
                                    </button>
                                    <span class="f-v">
                                      {formatearEuros(
                                        ficha.nodo.cifra.centimos
                                      )}
                                    </span>
                                    <Show when={doble()}>
                                      <span class="f-v f-v--cmp">
                                        {comparadoNodo(ficha.nodo)}
                                      </span>
                                    </Show>
                                  </div>
                                )
                              case "dato":
                                return (
                                  <div class="f-t">
                                    <span
                                      class={[
                                        "chip",
                                        ficha.origen === "catalogo"
                                          ? "chip--ley fn"
                                          : "chip--neutro",
                                      ]}
                                      title={textoDelMotor(ficha.etiqueta)}
                                    >
                                      {ficha.simbolo}
                                    </span>
                                    <span class="f-v">
                                      {ficha.centimos === null
                                        ? textoDelMotor(ficha.valor)
                                        : formatearEuros(ficha.centimos)}
                                    </span>
                                    <Show when={doble()}>
                                      <span class="f-v f-v--cmp" />
                                    </Show>
                                  </div>
                                )
                            }
                          }}
                        </For>
                      </div>
                    )}
                  </For>
                </div>
              )}
            </For>
          </div>
        )}
      </For>
    </div>
  )
}
