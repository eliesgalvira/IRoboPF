/**
 * La escala que se aplica a una base: barra de tramos en SVG propio de CSS y
 * tabla con la parte de la base, el tipo y la cuota de cada tramo. Donde la
 * cuota que publica la norma al empezar un tramo no es la acumulada, una
 * fila aparte da el salto. Cuotas y saltos suman exactamente el importe
 * antes de redondear.
 * Debajo, rayada, la parte de la base que cubre el mínimo personal y
 * familiar: la escala sobre ella se resta de la cuota.
 */
import Decimal from "decimal.js"
import { For, Show, createMemo, createSignal, onSettled } from "solid-js"

import {
  centimosDeDecimal,
  conEuro,
  formatearEurosEnteros,
  formatearExacto,
  formatearTipo,
} from "../modelo/dinero"
import type { Tramos as TramosModelo } from "../modelo/escala"
import { anchoRotulo } from "../graficas/rotulos"

const enteros = (d: Decimal) => formatearEurosEnteros(centimosDeDecimal(d))

/**
 * Las cuotas publicadas van en céntimos: arrastrando el redondeo de las filas
 * anteriores se apartan de la acumulada en menos de un céntimo (0,008 € en
 * varias escalas). Un céntimo o más es un salto de la escala que fija la
 * norma.
 */
const CENTIMO = new Decimal("0.01")
const rotuloSalto = (salto: Decimal, desde: Decimal) =>
  salto.abs().lt(CENTIMO)
    ? `Redondeo de la cuota publicada en ${enteros(desde)}`
    : `Salto de la escala en ${enteros(desde)}`

/** Los rótulos del pie van a 11,5 px; `anchoRotulo` mide a 12,5 px y por exceso. */
const anchoPie = (texto: string, fuerte = false) =>
  (anchoRotulo(texto, fuerte) * 11.5) / 12.5
/** Aire mínimo entre dos rótulos del pie, en píxeles. */
const AIRE = 8

export const Tramos = (props: {
  readonly tramos: TramosModelo
  /** Sin la tabla, solo la barra (la tabla queda para quien la pida). */
  readonly tabla?: boolean
}) => {
  // Ancho real de la regla: decide qué marcas caben sin tocarse.
  const [ancho, setAncho] = createSignal(0)
  let regla: HTMLDivElement | undefined
  onSettled(() => {
    if (regla === undefined) return
    const observador = new ResizeObserver(([e]) =>
      setAncho(e?.contentRect.width ?? 0)
    )
    observador.observe(regla)
    return () => observador.disconnect()
  })
  const datos = createMemo(() => {
    const { base, tramos } = props.tramos
    const tipos = tramos.map((t) => t.tipo)
    const tmin = Decimal.min(...tipos)
    const tmax = Decimal.max(...tipos)
    const indiceActual = Math.max(
      0,
      tramos.findIndex((t) => t.hasta === null || base.lte(t.hasta))
    )
    const actual = tramos[indiceActual]
    const tope = actual?.hasta ?? base.mul(1.2)
    // Escala visible: algo más allá de la base, sin pasar del final de su tramo.
    const maximo = Decimal.max(
      1,
      Decimal.min(tope, Decimal.max(base.mul(1.4), base.plus(3000)))
    )
    const pct = (v: Decimal) => v.div(maximo).mul(100).toNumber()
    const intensidad = (tipo: Decimal) =>
      Math.round(
        34 +
          66 *
            (tmax.eq(tmin)
              ? 1
              : tipo.minus(tmin).div(tmax.minus(tmin)).toNumber())
      )
    const segmentos = tramos
      .slice(0, indiceActual + 1)
      .filter((t) => t.base.gt(0))
      .map((t) => ({
        tramo: t,
        ancho: pct(t.base),
        intensidad: intensidad(t.tipo),
      }))
    const fuera = maximo.minus(base)
    const marcas: Array<{
      readonly texto: string
      readonly izquierda: number
    }> = []
    const posicionBase = Math.min(pct(base), 94)
    const px = ancho()
    // Sin medir aún, la regla de siempre: un 13 % de la barra entre marcas.
    const caben = (
      x: number,
      texto: string,
      previa: { readonly x: number; readonly ancho: number }
    ) =>
      px === 0
        ? x - previa.x > 13 && posicionBase - x > 13
        : ((x - previa.x) / 100) * px >=
            previa.ancho / 2 + anchoPie(texto) / 2 + AIRE &&
          ((posicionBase - x) / 100) * px >=
            anchoPie(texto) / 2 + anchoPie(enteros(base), true) / 2 + AIRE
    // El «0» va pegado a la izquierda: su centro efectivo está a medio ancho.
    let previa = { x: 0, ancho: anchoPie("0") * 2 }
    for (const s of segmentos) {
      const x = pct(s.tramo.desde)
      const texto = enteros(s.tramo.desde)
      if (s.tramo.desde.gt(0) && caben(x, texto, previa)) {
        marcas.push({ texto, izquierda: x })
        previa = { x, ancho: anchoPie(texto) }
      }
    }
    const filas = tramos.slice(0, Math.min(tramos.length, indiceActual + 2))
    return {
      segmentos,
      fuera: fuera.gt(0)
        ? { ancho: pct(fuera), tipo: actual?.tipo ?? null }
        : null,
      marcas,
      posicionBase,
      filas,
      minimo:
        props.tramos.minimo === null
          ? null
          : {
              ancho: pct(Decimal.min(props.tramos.minimo.base, maximo)),
              base: props.tramos.minimo.base,
            },
    }
  })

  const rotuloTramo = (desde: Decimal, hasta: Decimal | null) =>
    hasta === null
      ? `Desde ${enteros(desde)}`
      : desde.isZero()
        ? `Hasta ${enteros(hasta)}`
        : `${enteros(desde)} a ${enteros(hasta)}`

  return (
    <>
      <div class="regla-t" aria-hidden="true" ref={(el) => (regla = el)}>
        <div class="regla-barra">
          <For each={datos().segmentos}>
            {(s) => (
              <div
                class="regla-seg"
                style={{ flex: `${s.ancho} 1 0`, "--i": String(s.intensidad) }}
              >
                {s.ancho > 9 ? formatearTipo(s.tramo.tipo) : ""}
              </div>
            )}
          </For>
          <Show when={datos().fuera}>
            {(f) => (
              <div class="regla-seg fuera" style={{ flex: `${f().ancho} 1 0` }}>
                {f().ancho > 12 && f().tipo !== null
                  ? formatearTipo(f().tipo ?? 0)
                  : ""}
              </div>
            )}
          </Show>
        </div>
        <div class="regla-pie">
          <span class="ini" style={{ left: "0" }}>
            0
          </span>
          <For each={datos().marcas}>
            {(m) => <span style={{ left: `${m.izquierda}%` }}>{m.texto}</span>}
          </For>
          <span class="base" style={{ left: `${datos().posicionBase}%` }}>
            {enteros(props.tramos.base)}
          </span>
        </div>
        <Show when={datos().minimo}>
          {(m) => (
            <div class="regla-min">
              <div style={{ width: `${m().ancho}%` }} />
              <span>mínimo personal y familiar {enteros(m().base)}</span>
            </div>
          )}
        </Show>
      </div>
      <Show when={props.tabla !== false}>
        <table class="tabla-t">
          <thead class="oculto-visual">
            <tr>
              <th scope="col">Tramo</th>
              <th scope="col">Base en el tramo</th>
              <th scope="col">Tipo</th>
              <th scope="col">Cuota</th>
            </tr>
          </thead>
          <tbody>
            <For each={datos().filas}>
              {(t) => (
                <>
                  <Show
                    when={t.salto?.isZero() === false ? t.salto : undefined}
                  >
                    {(salto) => (
                      <tr class="salto">
                        <td>{rotuloSalto(salto(), t.desde)}</td>
                        <td />
                        <td />
                        <td>{formatearExacto(salto())}</td>
                      </tr>
                    )}
                  </Show>
                  <tr class={{ sin: t.base.isZero() }}>
                    <td>{rotuloTramo(t.desde, t.hasta)}</td>
                    <td>{t.base.isZero() ? "" : formatearExacto(t.base)}</td>
                    <td class="ley-n">{formatearTipo(t.tipo)}</td>
                    <td>
                      {t.base.isZero() || t.cuota === null
                        ? ""
                        : formatearExacto(t.cuota)}
                    </td>
                  </tr>
                </>
              )}
            </For>
            <tr class="suma">
              <td>
                Escala sobre {conEuro(formatearExacto(props.tramos.base))}
              </td>
              <td />
              <td />
              <td>{formatearExacto(props.tramos.exacto)}</td>
            </tr>
            <Show when={props.tramos.minimo}>
              {(m) => (
                <tr>
                  <td>
                    Menos la escala sobre el mínimo de{" "}
                    {conEuro(formatearExacto(m().base))}
                  </td>
                  <td />
                  <td />
                  <td>{formatearExacto(m().exacto)}</td>
                </tr>
              )}
            </Show>
          </tbody>
        </table>
      </Show>
      <Show when={props.tramos.indeterminado}>
        {(motivo) => <p class="l-nota">{motivo()}</p>}
      </Show>
    </>
  )
}
