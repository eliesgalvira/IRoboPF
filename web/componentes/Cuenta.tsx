/**
 * La cuenta que hace el motor para una cifra, en prosa: el texto del motor
 * sin identificadores internos, con las cifras en la letra de las cifras y,
 * si la cifra sale de una escala, la cuenta de la escala escrita entera. El
 * identificador de la escala queda en la hoja del BOE, bajo «Verificación».
 */
import { For, Show, createMemo } from "solid-js"

import {
  type Tramos,
  aritmeticaDeEscala,
  formulaSinRegla,
} from "../modelo/escala"
import { textoDelMotor } from "../modelo/textos"

/**
 * Cifras dentro de la prosa: importes con decimales («1.814,40 €»,
 * «5956.65»), porcentajes y números de cuatro o más cifras (casillas como
 * «0505»), salvo años. Los números cortos de artículos y apartados siguen
 * en la letra del texto.
 */
const CIFRA =
  /[−-]?\d{1,3}(?:\.\d{3})+(?:,\d+)?(?:\s€)?|[−-]?\d+,\d+(?:\s[€%])?|\d+\.\d+|\d+\s%|\b(?!(?:19|20)\d{2}\b)\d{4,}\b/g

export const trozosDeCuenta = (
  texto: string
): ReadonlyArray<{ readonly texto: string; readonly cifra: boolean }> => {
  const trozos: Array<{ texto: string; cifra: boolean }> = []
  let cursor = 0
  for (const m of texto.matchAll(CIFRA)) {
    if (m.index > cursor)
      trozos.push({ texto: texto.slice(cursor, m.index), cifra: false })
    trozos.push({ texto: m[0], cifra: true })
    cursor = m.index + m[0].length
  }
  if (cursor < texto.length)
    trozos.push({ texto: texto.slice(cursor), cifra: false })
  return trozos
}

export const CuentaDelMotor = (props: {
  readonly formula: string
  readonly tramos: Tramos | null
  readonly class?: string
}) => {
  const texto = createMemo(() =>
    textoDelMotor(formulaSinRegla(props.formula, props.tramos))
  )
  const aritmetica = () =>
    props.tramos === null ? null : aritmeticaDeEscala(props.tramos)
  return (
    <div class={["cuenta", props.class]}>
      <p>
        <For each={trozosDeCuenta(texto())}>
          {(t) => (t.cifra ? <span class="cuenta-n">{t.texto}</span> : t.texto)}
        </For>
      </p>
      <Show when={aritmetica()}>
        {(a) => <p class="cuenta-escala">{a()}</p>}
      </Show>
    </div>
  )
}
