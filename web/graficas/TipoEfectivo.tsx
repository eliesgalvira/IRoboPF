/**
 * El tipo efectivo según el salario: la curva del perfil del servicio de
 * progresividad en frío, la del año comparado en euros de hoy y, debajo, la
 * diferencia de IRPF al año. El caso de la hoja es un punto con sus propias
 * cifras; si paga lo mismo que el perfil con sus mismos ingresos cae en la
 * curva, y si no, queda aparte con otra forma.
 *
 * Sin puntero: el lienzo es un deslizador que recorre los puntos de la curva
 * con las flechas, las cifras del punto están en la línea de lectura (cada
 * una abre su fórmula) y la vista de tabla da todos los puntos.
 */
import Decimal from "decimal.js"
import {
  For,
  Show,
  createMemo,
  createSignal,
  onSettled,
  useContext,
} from "solid-js"

import { Cifra } from "../componentes/Cifra"
import { aria } from "../componentes/aria"
import {
  type Curva,
  type PuntoCurva,
  caeEnLaCurva,
  conPunto,
  diferenciaIrpf,
  rangoPara,
  tipoEfectivo,
} from "../modelo/curva"
import {
  MENOS,
  conEuro,
  formatearEuros,
  formatearEurosEnteros,
  formatearPorcentaje,
  formatearTipo,
} from "../modelo/dinero"
import {
  dominioConCero,
  lineal,
  marcas,
  pasoRedondo,
  techoTipo,
} from "../modelo/ejes"
import { FILA_CIERRE } from "../modelo/hoja"
import { COMUNIDADES, tituloMotivo } from "../modelo/textos"
import { ContextoGraficas } from "./contexto"
import {
  type Caja,
  type Tramo,
  cajaDeTexto,
  colocarRotulos,
  tramosDe,
} from "./rotulos"

const M = { izq: 56, der: 74, arriba: 38, abajo: 30, hueco: 50 }

const euros = (centimos: bigint) => Number(centimos) / 100
const pct = (d: Decimal) => d.toNumber()

/** El índice del punto más cercano a unos céntimos. */
const masCercano = (puntos: ReadonlyArray<PuntoCurva>, salario: bigint) => {
  let mejor = 0
  let distancia: bigint | null = null
  puntos.forEach((p, i) => {
    const d = p.salario > salario ? p.salario - salario : salario - p.salario
    if (distancia === null || d < distancia) {
      distancia = d
      mejor = i
    }
  })
  return mejor
}

const TITULO_DIFERENCIA = "Diferencia de IRPF al año, en euros"

const conSigno = (centimos: bigint) =>
  formatearEuros(centimos, { signo: "siempre" })

const rotuloDiferencia = (v: number) =>
  v === 0
    ? "0"
    : `${v > 0 ? "+" : MENOS}${formatearEurosEnteros(BigInt(Math.abs(v)) * 100n)}`

/**
 * Una marca del caso: un círculo si el caso cae en la curva o aún no se sabe,
 * un rombo si va aparte. Sus props se leen donde se pintan, así sigue al caso
 * cuando cambian su posición o su forma.
 */
const Marca = (props: {
  readonly x: number
  readonly y: number
  readonly r: number
  readonly clase: string
  readonly aparte: boolean
}) => (
  <Show
    when={props.aparte}
    fallback={
      <circle class={props.clase} cx={props.x} cy={props.y} r={props.r} />
    }
  >
    <rect
      class={props.clase}
      x={props.x - props.r}
      y={props.y - props.r}
      width={props.r * 2}
      height={props.r * 2}
      transform={`rotate(45 ${props.x} ${props.y})`}
    />
  </Show>
)

export const TipoEfectivo = () => {
  const g = useContext(ContextoGraficas)
  const [tabla, setTabla] = createSignal(false)
  const [tam, setTam] = createSignal({ ancho: 900, alto: 560 })
  const [encima, setEncima] = createSignal<bigint | null>(null)
  const [fijado, setFijado] = createSignal<bigint | null>(null)
  let lienzo: HTMLDivElement | undefined
  let toque = false

  /**
   * El ref del lienzo. El lienzo se rehace al volver de la tabla: el
   * observador de tamaño nace con cada lienzo, en el dueño que lo pinta, y se
   * desconecta cuando ese lienzo se va.
   */
  const medirLienzo = () => {
    let el: HTMLDivElement | undefined
    onSettled(() => {
      if (el === undefined) return
      const observador = new ResizeObserver(([entrada]) => {
        if (entrada === undefined) return
        const { width, height } = entrada.contentRect
        if (width > 0 && height > 0) setTam({ ancho: width, alto: height })
      })
      observador.observe(el)
      return () => observador.disconnect()
    })
    return (nuevo: HTMLDivElement) => {
      el = nuevo
      lienzo = nuevo
    }
  }

  // ─── Datos ───────────────────────────────────────────────────────────────

  const curva = createMemo((): Curva | null => {
    const c = g.curva.valor()
    return c?._tag === "Lista" ? c.curva : null
  })
  const noDisponible = createMemo(() => {
    const c = g.curva.valor()
    return c?._tag === "NoDisponible" ? c : null
  })
  /** Lo que se pinta: la curva lista o, mientras llega, lo pedido. */
  const peticion = createMemo(() => {
    const c = curva()
    if (c !== null) return c.peticion
    const d = g.datos()
    return {
      residencia: d.residencia,
      ejercicio: d.ejercicio,
      comparado: d.comparado,
      rango: rangoPara(d.ingresos),
    }
  })
  /** El perfil en los ingresos del caso, si es de la misma curva que se pinta. */
  const perfilCaso = createMemo((): PuntoCurva | null => {
    const p = g.perfilCaso.valor()
    const c = peticion()
    if (p?._tag !== "Lista") return null
    const q = p.curva.peticion
    if (
      q.residencia !== c.residencia ||
      q.ejercicio !== c.ejercicio ||
      q.comparado !== c.comparado
    )
      return null
    const punto = p.curva.puntos[0]
    return punto !== undefined && punto.salario === g.datos().ingresos
      ? punto
      : null
  })
  const puntos = createMemo(() => {
    const c = curva()
    return c === null ? [] : conPunto(c.puntos, perfilCaso())
  })
  const anio = () => peticion().comparado
  const comunidad = () => COMUNIDADES[peticion().residencia]

  /** El caso de la hoja: sus cifras, nunca las del perfil. */
  const caso = createMemo(() => {
    const d = g.datos()
    const e = d.efectivo
    if (e?._tag !== "Calculada" || e.valor._tag !== "Porcentaje") return null
    if (d.ingresos === null || d.ingresos <= 0n) return null
    const perfil = perfilCaso()
    // Mientras llega la comparación del caso nuevo se sigue viendo la del
    // anterior: no se pinta junto a las cifras de este.
    const delCaso = g.comparacionCaso.valor()
    const cmp = delCaso?.caso === d.l.caso ? delCaso.comparacion : null
    const comparada =
      cmp?._tag === "Comparada" &&
      cmp.referencia._tag === "Ejercicio" &&
      cmp.referencia.anio === d.comparado
        ? cmp
        : null
    const cuotaComparada = comparada?.porFila.get(FILA_CIERRE) ?? null
    return {
      ingresos: d.ingresos,
      cuota: e.cuota.centimos,
      tipo: e.valor.exacto,
      sobreCurva:
        perfil === null ? null : caeEnLaCurva(e.cuota.centimos, perfil.actual),
      comparada:
        cuotaComparada === null || comparada === null
          ? null
          : {
              cuota: cuotaComparada.centimos,
              original: cuotaComparada.original,
              deflactor: comparada.deflactor,
              tipo: new Decimal(cuotaComparada.centimos.toString())
                .div(d.ingresos.toString())
                .mul(100),
            },
      comparacionFallida: cmp !== null && cmp._tag !== "Comparada" ? cmp : null,
    }
  })

  // ─── Geometría ───────────────────────────────────────────────────────────

  const geo = createMemo(() => {
    const { ancho, alto } = tam()
    const p = peticion()
    const x0 = euros(p.rango.minimo)
    const x1 = euros(p.rango.maximo)
    const conDiferencia = p.comparado !== null
    const altoUtil = alto - M.arriba - M.abajo
    const alto2 = conDiferencia
      ? Math.max(84, Math.round((altoUtil - M.hueco) * 0.27))
      : 0
    const alto1 = conDiferencia ? altoUtil - M.hueco - alto2 : altoUtil
    const y2 = M.arriba + alto1 + M.hueco
    const sx = lineal(x0, x1, M.izq, ancho - M.der)
    const cifras = [
      ...puntos().flatMap((q) => [
        pct(tipoEfectivo(q.actual)),
        q.comparado === null ? 0 : pct(tipoEfectivo(q.comparado.ajustado)),
      ]),
      caso() === null ? 0 : pct(caso()!.tipo),
    ]
    const techo = techoTipo(x1, Math.max(0, ...cifras))
    const sy = lineal(0, techo, M.arriba + alto1, M.arriba)
    const difs = puntos().flatMap((q) => {
      const v = diferenciaIrpf(q)
      return v === null ? [] : [euros(v)]
    })
    const casoDif =
      caso()?.comparada == null
        ? null
        : euros(caso()!.cuota - caso()!.comparada!.cuota)
    if (casoDif !== null) difs.push(casoDif)
    const dmin = Math.min(0, ...difs)
    const dmax = Math.max(0, ...difs)
    const pasoD = pasoRedondo(dmin, Math.max(dmax, dmin + 100), 4)
    const [d0, d1] = dominioConCero(dmin, dmax, pasoD)
    const sd = lineal(d0, d1, y2 + alto2, y2)
    const pasoX = pasoRedondo(
      x0,
      x1,
      Math.max(3, Math.floor((ancho - M.izq - M.der) / 84))
    )
    return {
      ancho,
      alto,
      x0,
      x1,
      sx,
      sy,
      sd,
      techo,
      alto1,
      alto2,
      y2,
      conDiferencia,
      // Cada 5 puntos mientras quepan; con poco alto, cada 10 o 20.
      marcasY: marcas(
        0,
        techo,
        [5, 10, 20].find((paso) => (alto1 * paso) / techo >= 20) ?? 20
      ),
      marcasD: difs.length === 0 ? [] : marcas(d0, d1, pasoD),
      marcasX: marcas(x0, x1, pasoX),
      d0,
    }
  })

  const trazo = (
    valor: (q: PuntoCurva) => number | null,
    escala: (v: number) => number
  ) => {
    const { sx } = geo()
    let d = ""
    for (const q of puntos()) {
      const v = valor(q)
      if (v === null) continue
      d += `${d === "" ? "M" : "L"}${sx(euros(q.salario)).toFixed(1)} ${escala(v).toFixed(1)}`
    }
    return d
  }
  const tipoActual = (q: PuntoCurva) => pct(tipoEfectivo(q.actual))
  const tipoComparado = (q: PuntoCurva) =>
    q.comparado === null ? null : pct(tipoEfectivo(q.comparado.ajustado))
  const difDe = (q: PuntoCurva) => {
    const v = diferenciaIrpf(q)
    return v === null ? null : euros(v)
  }

  const trazos = createMemo(() => {
    const { sy, sd, sx, d0 } = geo()
    const actual = trazo(tipoActual, sy)
    const comparado = trazo(tipoComparado, sy)
    const dif = trazo(difDe, sd)
    const ps = puntos()
    const zona =
      comparado === "" || ps.length === 0
        ? ""
        : actual +
          [...ps]
            .reverse()
            .map(
              (q) =>
                `L${sx(euros(q.salario)).toFixed(1)} ${sy(tipoComparado(q) ?? 0).toFixed(1)}`
            )
            .join("") +
          "Z"
    const primero = ps[0]
    const ultimo = ps[ps.length - 1]
    const base = sd(Math.max(0, d0))
    const area =
      dif === "" || primero === undefined || ultimo === undefined
        ? ""
        : `M${sx(euros(primero.salario)).toFixed(1)} ${base.toFixed(1)}${dif.replace(/^M/, "L")}L${sx(euros(ultimo.salario)).toFixed(1)} ${base.toFixed(1)}Z`
    return { actual, comparado, dif, zona, area }
  })

  /** Rótulos al final de cada curva, separados si se pisan. */
  const finales = createMemo(() => {
    const ultimo = puntos()[puntos().length - 1]
    if (ultimo === undefined) return null
    const { sy } = geo()
    let a = sy(tipoActual(ultimo))
    const c = tipoComparado(ultimo)
    let b = c === null ? null : sy(c)
    if (b !== null && Math.abs(a - b) < 16) {
      const m = (a + b) / 2
      const s = a <= b ? -1 : 1
      a = m + s * 8
      b = m - s * 8
    }
    return { a, b }
  })

  /**
   * Los rótulos del caso, colocados donde no pisan curvas, ejes, el título
   * del panel ni la línea del caso. Al salario mínimo del rango el punto cae
   * pegado al eje: sus rótulos se apartan hacia dentro del panel.
   */
  const rotulosCaso = createMemo(() => {
    const c = caso()
    const p = peticion()
    if (
      c === null ||
      c.ingresos < p.rango.minimo ||
      c.ingresos > p.rango.maximo
    )
      return new Map<string, { x: number; y: number; ancla: "start" | "end" }>()
    const { sx, sy, sd, ancho, alto, alto1, alto2, y2, conDiferencia } = geo()
    const cx = sx(euros(c.ingresos))
    const arriba: Caja = {
      x0: M.izq,
      y0: M.arriba,
      x1: ancho - M.der,
      y1: M.arriba + alto1,
    }
    const abajo: Caja = { x0: M.izq, y0: y2, x1: ancho - M.der, y1: y2 + alto2 }
    const ps = puntos()
    const linea = (
      valor: (q: PuntoCurva) => number | null,
      escala: (v: number) => number
    ) =>
      tramosDe(
        ps.flatMap((q) => {
          const v = valor(q)
          return v === null ? [] : [[sx(euros(q.salario)), escala(v)] as const]
        })
      )
    const curvas: Array<Tramo> = [
      ...linea(tipoActual, sy),
      ...linea(tipoComparado, sy),
      ...linea(difDe, sd),
      [cx, M.arriba - 8, cx, alto - M.abajo],
    ]
    const marca = (x: number, y: number, r: number): Caja => ({
      x0: x - r,
      y0: y - r,
      x1: x + r,
      y1: y + r,
    })
    const cy = sy(pct(c.tipo))
    const obstaculos: Array<Caja> = [marca(cx, cy, 8)]
    const rotulos = [
      {
        clave: "actual",
        texto: formatearPorcentaje(c.tipo),
        x: cx,
        y: cy,
        marco: arriba,
        fuerte: true,
      },
    ]
    if (c.comparada !== null) {
      const cyC = sy(pct(c.comparada.tipo))
      obstaculos.push(marca(cx, cyC, 7))
      rotulos.push({
        clave: "comparado",
        texto: formatearPorcentaje(c.comparada.tipo),
        x: cx,
        y: cyC,
        marco: arriba,
        fuerte: false,
      })
      if (conDiferencia) {
        const cyD = sd(euros(c.cuota - c.comparada.cuota))
        obstaculos.push(marca(cx, cyD, 7))
        rotulos.push({
          clave: "diferencia",
          texto: conEuro(conSigno(c.cuota - c.comparada.cuota)),
          x: cx,
          y: cyD,
          marco: abajo,
          fuerte: true,
        })
      }
    }
    if (conDiferencia)
      obstaculos.push(cajaDeTexto(M.izq, y2 - 16, TITULO_DIFERENCIA, "start"))
    return new Map(
      colocarRotulos(rotulos, obstaculos, curvas).map(
        (r) => [r.clave, r] as const
      )
    )
  })

  // ─── Cursor ──────────────────────────────────────────────────────────────

  const indice = createMemo(() => {
    const ps = puntos()
    if (ps.length === 0) return null
    const objetivo = encima() ?? fijado() ?? caso()?.ingresos ?? ps[0]!.salario
    return masCercano(ps, objetivo)
  })
  const punto = () => {
    const i = indice()
    return i === null ? null : (puntos()[i] ?? null)
  }

  const salarioDesdeX = (clientX: number) => {
    if (lienzo === undefined) return null
    const r = lienzo.getBoundingClientRect()
    const { x0, x1, ancho } = geo()
    const x = ((clientX - r.left) / r.width) * ancho
    const v = x0 + ((x - M.izq) / (ancho - M.izq - M.der)) * (x1 - x0)
    return BigInt(Math.round(Math.min(x1, Math.max(x0, v)) * 100))
  }

  const fijar = (i: number) => {
    const ps = puntos()
    const q = ps[Math.max(0, Math.min(ps.length - 1, i))]
    if (q === undefined) return
    setFijado(q.salario)
    g.seguirPerfil(q)
  }

  const tecla = (ev: KeyboardEvent) => {
    const i = indice()
    if (i === null) return
    switch (ev.key) {
      case "ArrowRight":
      case "ArrowUp":
        fijar(i + 1)
        break
      case "ArrowLeft":
      case "ArrowDown":
        fijar(i - 1)
        break
      case "PageUp":
        fijar(i + 10)
        break
      case "PageDown":
        fijar(i - 10)
        break
      case "Home":
        fijar(0)
        break
      case "End":
        fijar(puntos().length - 1)
        break
      case "Enter":
      case " ": {
        const q = punto()
        if (q !== null) g.abrirPerfil(q, "actual", lienzo ?? null)
        break
      }
      default:
        return
    }
    setEncima(null)
    ev.preventDefault()
  }

  const lectura = (q: PuntoCurva) => {
    const enCaso = casoEnLectura(q)
    if (enCaso !== null) {
      const c = enCaso
      const dif = c.comparada === null ? null : c.cuota - c.comparada.cuota
      return [
        `Tu caso, con ${conEuro(formatearEurosEnteros(c.ingresos))}, tipo efectivo ${formatearPorcentaje(c.tipo)} en ${peticion().ejercicio}`,
        ...(c.comparada === null || anio() === null
          ? []
          : [
              `${formatearPorcentaje(c.comparada.tipo)} con la norma de ${anio()}`,
            ]),
        ...(dif === null
          ? []
          : [
              dif === 0n
                ? "el mismo IRPF"
                : `${conEuro(formatearEuros(dif < 0n ? -dif : dif))} ${dif > 0n ? "más" : "menos"} de IRPF`,
            ]),
      ].join(", ")
    }
    const partes = [
      `Con ${conEuro(formatearEurosEnteros(q.salario))} de salario, tipo efectivo ${formatearPorcentaje(tipoEfectivo(q.actual))} en ${peticion().ejercicio}`,
    ]
    const c = q.comparado
    const dif = diferenciaIrpf(q)
    if (c !== null && anio() !== null)
      partes.push(
        `${formatearPorcentaje(tipoEfectivo(c.ajustado))} con la norma de ${anio()}`
      )
    if (dif !== null)
      partes.push(
        dif === 0n
          ? "el mismo IRPF"
          : `${conEuro(formatearEuros(dif < 0n ? -dif : dif))} ${dif > 0n ? "más" : "menos"} de IRPF`
      )
    return partes.join(", ")
  }

  // ─── Pintado ─────────────────────────────────────────────────────────────

  /** Por qué el caso no se liquida con la norma del año comparado, si no se liquida. */
  const sinComparar = (): string | null => {
    const f = caso()?.comparacionFallida ?? null
    if (f === null) return null
    return f._tag === "NoComparable"
      ? f.motivo
      : `${tituloMotivo(f.motivo.codigo)}.`
  }

  const nota = () => {
    const c = caso()
    const d = g.datos()
    if (c === null)
      return d.ingresos === null
        ? "Tu caso no tiene ingresos que la hoja sepa sumar: no tiene punto."
        : ""
    if (d.salario === null)
      return `Tu caso no tiene salario. Su punto sale de tu liquidación, aparte, en sus ingresos íntegros de ${conEuro(formatearEurosEnteros(c.ingresos))}.`
    const otrosIngresos = d.salario !== null && d.ingresos !== d.salario
    if (c.sobreCurva === null) return ""
    if (c.sobreCurva)
      return "Tu caso cae en la curva: con sus ingresos paga lo mismo que este perfil."
    if (otrosIngresos)
      return `Tu caso tiene más rentas que el salario. Su punto sale de tu liquidación, aparte, en sus ingresos íntegros de ${conEuro(formatearEurosEnteros(c.ingresos))}.`
    const perfil = perfilCaso()
    const dif = perfil === null ? 0n : c.cuota - perfil.actual.irpf
    return `Tu liquidación paga ${conEuro(formatearEuros(dif < 0n ? -dif : dif))} ${dif < 0n ? "menos" : "más"} que el perfil con tus mismos ingresos: su punto va aparte de la curva.`
  }

  const diferenciaCaso = () => {
    const c = caso()
    return c?.comparada == null ? null : c.cuota - c.comparada.cuota
  }

  /**
   * Si el punto leído es el del caso y el caso cae en la curva, la lectura
   * da las cifras del caso, las de su hoja. El perfil redondea el IRPF una
   * vez y la hoja casilla a casilla: en ese punto pueden ir un céntimo
   * aparte, y la pantalla no enseña dos cifras distintas de lo mismo.
   */
  const casoEnLectura = (q: PuntoCurva) => {
    const c = caso()
    if (c === null || c.sobreCurva !== true || q.salario !== c.ingresos)
      return null
    if (anio() !== null && c.comparada === null) return null
    return c
  }

  const abrirCasoComparado = (desde: HTMLElement) => {
    const c = caso()
    const a = anio()
    if (c === null || c.comparada === null || a === null) return
    g.abrir(
      {
        _tag: "CasoComparado",
        anio: a,
        ejercicio: g.datos().ejercicio,
        cuota: c.cuota,
        cuotaComparada: c.comparada.cuota,
        cuotaComparadaOriginal: c.comparada.original,
        ingresos: c.ingresos,
        deflactor: c.comparada.deflactor,
      },
      desde
    )
  }

  return (
    <section class="tarjeta g-tipo" aria-labelledby="g-tipo-titulo">
      <div class="g-cab">
        <div class="g-cab-txt">
          <h2 id="g-tipo-titulo" class="g-tit">
            Tipo efectivo según el salario
          </h2>
          <p class="g-sub" id="g-tipo-sub">
            IRPF sobre el salario bruto de un asalariado sin hijos ni otras
            rentas en {comunidad()}, {peticion().ejercicio}
          </p>
        </div>
        <div class="g-cifras">
          <Show when={g.datos().salario}>
            {(s) => (
              <div class="g-cifra">
                <small>Tu salario bruto</small>
                <b>
                  <Cifra
                    campo="salario"
                    valor={s()}
                    etiqueta="Tu salario bruto"
                    clase="dato"
                    enfocable
                  />
                  <span class="g-unidad">€</span>
                </b>
              </div>
            )}
          </Show>
          <div class="g-cifra">
            <small>Tu tipo efectivo</small>
            <b>
              <Show when={caso()} fallback="–">
                {(c) => (
                  <button
                    type="button"
                    class="g-boton-cifra"
                    onClick={(ev) =>
                      g.abrirLente("derivada:efectivo", ev.currentTarget)
                    }
                  >
                    {formatearPorcentaje(c().tipo)}
                  </button>
                )}
              </Show>
            </b>
          </div>
          <Show when={anio()}>
            {(a) => (
              <div class="g-cifra g-cifra--ancha">
                <small>
                  {sinComparar() !== null
                    ? `Sin comparar con ${a()}`
                    : diferenciaCaso() !== null && diferenciaCaso()! < 0n
                      ? `Menos IRPF que en ${a()}`
                      : `Más IRPF que en ${a()}`}
                </small>
                <b>
                  <Show
                    when={caso()?.comparada ?? null}
                    fallback={
                      <Show
                        when={sinComparar()}
                        fallback={<span class="g-pendiente" />}
                      >
                        {(motivo) => (
                          <button
                            type="button"
                            class="g-boton-cifra"
                            aria-label={`Por qué no se compara con ${a()}`}
                            onClick={(ev) =>
                              g.abrir(
                                {
                                  _tag: "SinComparar",
                                  anio: a(),
                                  motivo: motivo(),
                                },
                                ev.currentTarget
                              )
                            }
                          >
                            –
                          </button>
                        )}
                      </Show>
                    }
                  >
                    <button
                      type="button"
                      class="g-boton-cifra"
                      onClick={(ev) => abrirCasoComparado(ev.currentTarget)}
                    >
                      {conEuro(
                        formatearEuros(
                          (diferenciaCaso() ?? 0n) < 0n
                            ? -(diferenciaCaso() ?? 0n)
                            : (diferenciaCaso() ?? 0n)
                        )
                      )}
                    </button>
                  </Show>
                </b>
              </div>
            )}
          </Show>
        </div>
      </div>
      <p class="g-nota" aria-live="polite">
        {nota()}
      </p>

      <div class="g-leyenda">
        <span class="g-ley g-ley--actual">
          <svg width="22" height="10" aria-hidden="true">
            <line x1="1" x2="21" y1="5" y2="5" />
          </svg>
          {peticion().ejercicio}
        </span>
        <Show when={anio()}>
          {(a) => (
            <span class="g-ley g-ley--comparado">
              <svg width="22" height="10" aria-hidden="true">
                <line x1="1" x2="21" y1="5" y2="5" />
              </svg>
              {a()} en euros de {peticion().ejercicio}
            </span>
          )}
        </Show>
        <span class="g-ley g-ley--caso">
          <svg width="14" height="14" aria-hidden="true">
            <Show
              when={caso()?.sobreCurva === false}
              fallback={<circle cx="7" cy="7" r="4.5" />}
            >
              <rect
                x="3"
                y="3"
                width="8"
                height="8"
                transform="rotate(45 7 7)"
              />
            </Show>
          </svg>
          Tu caso
        </span>
        <Show when={g.datos().comparado === null}>
          <span class="g-ley-nota">
            Sin año anterior con el que comparar {peticion().ejercicio}
          </span>
        </Show>
        <button
          type="button"
          class="g-tabla-btn"
          aria-pressed={aria(tabla())}
          onClick={() => setTabla((t) => !t)}
        >
          Tabla
        </button>
      </div>

      <div class="g-lectura">
        <Show
          when={!tabla() && punto()}
          fallback={
            <span class="g-lectura-txt">
              {tabla()
                ? ""
                : noDisponible() !== null
                  ? ""
                  : "Calculando la curva del perfil"}
            </span>
          }
        >
          {(q) => (
            <Show
              when={casoEnLectura(q())}
              fallback={
                <>
                  <span class="g-lectura-txt">
                    Perfil con {conEuro(formatearEurosEnteros(q().salario))}
                  </span>
                  <button
                    type="button"
                    class="g-lectura-cifra"
                    onClick={(ev) =>
                      g.abrirPerfil(q(), "actual", ev.currentTarget)
                    }
                  >
                    <i class="g-marca g-marca--actual" aria-hidden="true" />
                    {peticion().ejercicio}{" "}
                    <b>{formatearPorcentaje(tipoEfectivo(q().actual))}</b>
                  </button>
                  <Show when={q().comparado}>
                    {(c) => (
                      <button
                        type="button"
                        class="g-lectura-cifra"
                        onClick={(ev) =>
                          g.abrirPerfil(q(), "comparado", ev.currentTarget)
                        }
                      >
                        <i
                          class="g-marca g-marca--comparado"
                          aria-hidden="true"
                        />
                        {anio()}{" "}
                        <b>{formatearPorcentaje(tipoEfectivo(c().ajustado))}</b>
                      </button>
                    )}
                  </Show>
                  <Show when={diferenciaIrpf(q())}>
                    {(v) => (
                      <button
                        type="button"
                        class="g-lectura-cifra"
                        onClick={(ev) =>
                          g.abrirPerfil(q(), "diferencia", ev.currentTarget)
                        }
                      >
                        Diferencia <b>{conEuro(conSigno(v()))}</b>
                      </button>
                    )}
                  </Show>
                </>
              }
            >
              {(c) => (
                <>
                  <span class="g-lectura-txt">
                    Tu caso con {conEuro(formatearEurosEnteros(c().ingresos))}
                  </span>
                  <button
                    type="button"
                    class="g-lectura-cifra"
                    onClick={(ev) =>
                      g.abrirLente("derivada:efectivo", ev.currentTarget)
                    }
                  >
                    <i class="g-marca g-marca--actual" aria-hidden="true" />
                    {peticion().ejercicio}{" "}
                    <b>{formatearPorcentaje(c().tipo)}</b>
                  </button>
                  <Show when={c().comparada}>
                    {(cc) => (
                      <>
                        <button
                          type="button"
                          class="g-lectura-cifra"
                          onClick={(ev) => abrirCasoComparado(ev.currentTarget)}
                        >
                          <i
                            class="g-marca g-marca--comparado"
                            aria-hidden="true"
                          />
                          {anio()} <b>{formatearPorcentaje(cc().tipo)}</b>
                        </button>
                        <button
                          type="button"
                          class="g-lectura-cifra"
                          onClick={(ev) => abrirCasoComparado(ev.currentTarget)}
                        >
                          Diferencia{" "}
                          <b>{conEuro(conSigno(c().cuota - cc().cuota))}</b>
                        </button>
                      </>
                    )}
                  </Show>
                </>
              )}
            </Show>
          )}
        </Show>
      </div>

      <div class="g-lienzo">
        <Show when={!tabla()} fallback={<TablaCurva puntos={puntos()} />}>
          <div
            ref={medirLienzo()}
            class={[
              "g-plano",
              { calculando: g.curva.calculando() && curva() !== null },
            ]}
            role="slider"
            tabindex={puntos().length > 0 ? 0 : -1}
            aria-label="Salario en la curva del perfil"
            aria-describedby="g-tipo-sub"
            aria-valuemin={Number(puntos()[0]?.salario ?? 0n) / 100}
            aria-valuemax={
              Number(puntos()[puntos().length - 1]?.salario ?? 0n) / 100
            }
            aria-valuenow={
              punto() === null ? undefined : Number(punto()!.salario) / 100
            }
            aria-valuetext={punto() === null ? "Sin curva" : lectura(punto()!)}
            onKeyDown={tecla}
            onPointerMove={(ev) => {
              if (ev.pointerType !== "mouse") return
              const s = salarioDesdeX(ev.clientX)
              if (s !== null) setEncima(s)
            }}
            onPointerLeave={() => setEncima(null)}
            onPointerDown={(ev) => {
              // Con el dedo se fija al soltar: empezar a desplazar la página no mueve la lectura.
              toque = ev.pointerType === "touch"
              if (ev.button !== 0 || toque) return
              const s = salarioDesdeX(ev.clientX)
              if (s === null) return
              setEncima(null)
              fijar(masCercano(puntos(), s))
            }}
            onClick={(ev) => {
              if (!toque) return
              const s = salarioDesdeX(ev.clientX)
              if (s !== null) fijar(masCercano(puntos(), s))
            }}
          >
            <svg
              viewBox={`0 0 ${geo().ancho} ${geo().alto}`}
              aria-hidden="true"
              class="g-svg"
            >
              {/* Rejilla y ejes */}
              <For each={geo().marcasY}>
                {(t) => (
                  <>
                    <line
                      class={t === 0 ? "g-eje" : "g-rejilla"}
                      x1={M.izq}
                      x2={geo().ancho - M.der}
                      y1={geo().sy(t)}
                      y2={geo().sy(t)}
                    />
                    <text
                      class="g-marca-txt"
                      x={M.izq - 10}
                      y={geo().sy(t) + 4}
                      text-anchor="end"
                    >
                      {formatearTipo(t)}
                    </text>
                  </>
                )}
              </For>
              <Show when={geo().conDiferencia}>
                <For each={geo().marcasD}>
                  {(t) => (
                    <>
                      <line
                        class={t === 0 ? "g-eje" : "g-rejilla"}
                        x1={M.izq}
                        x2={geo().ancho - M.der}
                        y1={geo().sd(t)}
                        y2={geo().sd(t)}
                      />
                      <text
                        class="g-marca-txt"
                        x={M.izq - 10}
                        y={geo().sd(t) + 4}
                        text-anchor="end"
                      >
                        {rotuloDiferencia(t)}
                      </text>
                    </>
                  )}
                </For>
              </Show>
              <For each={geo().marcasX}>
                {(x, i) => (
                  <>
                    <line
                      class="g-eje"
                      x1={geo().sx(x)}
                      x2={geo().sx(x)}
                      y1={geo().alto - M.abajo}
                      y2={geo().alto - M.abajo + 4}
                    />
                    <text
                      class="g-marca-txt"
                      x={geo().sx(x)}
                      y={geo().alto - 8}
                      text-anchor="middle"
                    >
                      {formatearEurosEnteros(BigInt(x) * 100n)}
                      {i() === geo().marcasX.length - 1 ? " €" : ""}
                    </text>
                  </>
                )}
              </For>

              {/* Series */}
              <path class="g-zona" d={trazos().zona} />
              <path class="g-area" d={trazos().area} />
              <path class="g-linea g-linea--comparado" d={trazos().comparado} />
              <path class="g-linea g-linea--actual" d={trazos().actual} />
              <path class="g-linea g-linea--dif" d={trazos().dif} />
              <Show when={finales()}>
                {(f) => (
                  <>
                    <text
                      class="g-fin g-fin--actual"
                      x={geo().ancho - M.der + 10}
                      y={f().a + 4}
                    >
                      {peticion().ejercicio}
                    </text>
                    <Show when={f().b !== null && anio()}>
                      <text
                        class="g-fin"
                        x={geo().ancho - M.der + 10}
                        y={(f().b ?? 0) + 4}
                      >
                        {anio()}
                      </text>
                    </Show>
                  </>
                )}
              </Show>

              {/* Cursor del perfil, si no está en el caso */}
              <Show
                when={
                  punto() !== null &&
                  (caso() === null || punto()!.salario !== caso()!.ingresos)
                    ? punto()
                    : null
                }
              >
                {(q) => (
                  <g class="g-cursor">
                    <line
                      x1={geo().sx(euros(q().salario))}
                      x2={geo().sx(euros(q().salario))}
                      y1={M.arriba}
                      y2={geo().alto - M.abajo}
                    />
                    <circle
                      class="g-punto g-punto--actual"
                      cx={geo().sx(euros(q().salario))}
                      cy={geo().sy(tipoActual(q()))}
                      r="4"
                    />
                    <Show when={tipoComparado(q()) !== null}>
                      <circle
                        class="g-punto g-punto--comparado"
                        cx={geo().sx(euros(q().salario))}
                        cy={geo().sy(tipoComparado(q()) ?? 0)}
                        r="4"
                      />
                    </Show>
                    <Show when={difDe(q()) !== null}>
                      <circle
                        class="g-punto g-punto--actual"
                        cx={geo().sx(euros(q().salario))}
                        cy={geo().sd(difDe(q()) ?? 0)}
                        r="3.5"
                      />
                    </Show>
                  </g>
                )}
              </Show>

              {/* El caso */}
              <Show
                when={
                  caso() !== null &&
                  caso()!.ingresos >= peticion().rango.minimo &&
                  caso()!.ingresos <= peticion().rango.maximo
                    ? caso()
                    : null
                }
              >
                {(c) => {
                  const cx = () => geo().sx(euros(c().ingresos))
                  /** La pastilla del salario no se sale del lienzo en los extremos del rango. */
                  const pastilla = () =>
                    Math.min(geo().ancho - 44, Math.max(44, cx()))
                  const cy = () => geo().sy(pct(c().tipo))
                  const cyC = () =>
                    c().comparada === null
                      ? null
                      : geo().sy(pct(c().comparada!.tipo))
                  const cyD = () =>
                    c().comparada === null
                      ? null
                      : geo().sd(euros(c().cuota - c().comparada!.cuota))
                  const aparte = () => c().sobreCurva === false
                  const abrirCaso = (ev: Event) => {
                    ev.stopPropagation()
                    g.abrirLente("derivada:efectivo", lienzo ?? null)
                  }
                  return (
                    <g class="g-caso">
                      <line
                        class="g-caso-linea"
                        x1={cx()}
                        x2={cx()}
                        y1={M.arriba - 8}
                        y2={geo().alto - M.abajo}
                      />
                      <rect
                        class="g-caso-pastilla"
                        x={pastilla() - 42}
                        y={M.arriba - 32}
                        width="84"
                        height="24"
                        rx="12"
                      />
                      <text
                        class="g-caso-pastilla-txt"
                        x={pastilla()}
                        y={M.arriba - 15.5}
                        text-anchor="middle"
                      >
                        {conEuro(formatearEurosEnteros(c().ingresos))}
                      </text>
                      <Show when={cyC()}>
                        {(y) => (
                          <Marca
                            x={cx()}
                            y={y()}
                            r={5}
                            clase="g-caso-punto g-caso-punto--comparado"
                            aparte={aparte()}
                          />
                        )}
                      </Show>
                      <g
                        class="g-caso-blanco"
                        onPointerDown={(ev) => ev.stopPropagation()}
                        onClick={abrirCaso}
                      >
                        <Marca
                          x={cx()}
                          y={cy()}
                          r={6}
                          clase="g-caso-punto g-caso-punto--actual"
                          aparte={aparte()}
                        />
                        <circle cx={cx()} cy={cy()} r="14" class="g-blanco" />
                      </g>
                      <Show when={rotulosCaso().get("actual")}>
                        {(r) => (
                          <text
                            class="g-rotulo g-rotulo--fuerte"
                            x={r().x}
                            y={r().y}
                            text-anchor={r().ancla}
                          >
                            {formatearPorcentaje(c().tipo)}
                          </text>
                        )}
                      </Show>
                      <Show
                        when={cyC() !== null && rotulosCaso().get("comparado")}
                      >
                        {(r) => (
                          <text
                            class="g-rotulo"
                            x={r().x}
                            y={r().y}
                            text-anchor={r().ancla}
                          >
                            {formatearPorcentaje(c().comparada!.tipo)}
                          </text>
                        )}
                      </Show>
                      <Show when={cyD()}>
                        {(y) => (
                          <>
                            <Marca
                              x={cx()}
                              y={y()}
                              r={4.5}
                              clase="g-caso-punto g-caso-punto--actual"
                              aparte={aparte()}
                            />
                            <Show when={rotulosCaso().get("diferencia")}>
                              {(r) => (
                                <text
                                  class="g-rotulo g-rotulo--fuerte"
                                  x={r().x}
                                  y={r().y}
                                  text-anchor={r().ancla}
                                >
                                  {conEuro(
                                    conSigno(c().cuota - c().comparada!.cuota)
                                  )}
                                </text>
                              )}
                            </Show>
                          </>
                        )}
                      </Show>
                    </g>
                  )
                }}
              </Show>
              {/* El título del panel, encima de la línea del caso: se lee entero. */}
              <Show when={geo().conDiferencia}>
                <text class="g-panel-txt" x={M.izq} y={geo().y2 - 16}>
                  {TITULO_DIFERENCIA}
                </text>
              </Show>
            </svg>
            <Show when={noDisponible()}>
              {(n) => (
                <div class="g-aviso" role="status">
                  <b>
                    El motor no calcula la curva de {n().peticion.ejercicio} en{" "}
                    {COMUNIDADES[n().peticion.residencia]}
                  </b>
                  <span>
                    {n().peticion.ejercicio === 2026
                      ? "El perfil salarial de 2026 solo está modelado con la escala autonómica simulada, no con la de ninguna comunidad. Tu caso sí se liquida: su punto es el de tu hoja."
                      : "El servicio del perfil salarial no cubre este año en esta comunidad. Tu caso sí se liquida: su punto es el de tu hoja."}
                  </span>
                </div>
              )}
            </Show>
          </div>
        </Show>
      </div>
    </section>
  )

  function TablaCurva(props: { readonly puntos: ReadonlyArray<PuntoCurva> }) {
    return (
      <div
        class="g-tabla"
        tabindex="0"
        role="region"
        aria-label="Tabla del tipo efectivo según el salario"
      >
        <Show
          when={props.puntos.length > 0}
          fallback={
            <p class="g-tabla-vacia">
              {noDisponible() !== null
                ? "Sin curva para este año y comunidad."
                : "Calculando la curva del perfil."}
            </p>
          }
        >
          <table>
            <caption class="oculto-visual">
              Perfil de un asalariado sin hijos ni otras rentas en {comunidad()}
              , {peticion().ejercicio}
              {anio() !== null
                ? `, frente a la norma de ${anio()} en euros de ${peticion().ejercicio}`
                : ""}
            </caption>
            <thead>
              <tr>
                <th scope="col">Salario bruto</th>
                <th scope="col">Tipo {peticion().ejercicio}</th>
                <Show when={anio()}>
                  <th scope="col">Tipo {anio()}</th>
                </Show>
                <th scope="col">IRPF {peticion().ejercicio}</th>
                <Show when={anio()}>
                  <th scope="col">IRPF {anio()}</th>
                  <th scope="col">Diferencia</th>
                </Show>
              </tr>
            </thead>
            <tbody>
              <For each={props.puntos}>
                {(q) => (
                  <Show
                    when={casoEnLectura(q)}
                    fallback={
                      <tr class={{ caso: caso()?.ingresos === q.salario }}>
                        <th scope="row">
                          <button
                            type="button"
                            class="g-boton-fila"
                            onClick={(ev) =>
                              g.abrirPerfil(q, "actual", ev.currentTarget)
                            }
                          >
                            {conEuro(formatearEuros(q.salario))}
                          </button>
                        </th>
                        <td>{formatearPorcentaje(tipoEfectivo(q.actual))}</td>
                        <Show when={anio()}>
                          <td>
                            {q.comparado === null
                              ? ""
                              : formatearPorcentaje(
                                  tipoEfectivo(q.comparado.ajustado)
                                )}
                          </td>
                        </Show>
                        <td>{formatearEuros(q.actual.irpf)}</td>
                        <Show when={anio()}>
                          <td>
                            {q.comparado === null
                              ? ""
                              : formatearEuros(q.comparado.ajustado.irpf)}
                          </td>
                          <td>
                            {diferenciaIrpf(q) === null
                              ? ""
                              : conSigno(diferenciaIrpf(q)!)}
                          </td>
                        </Show>
                      </tr>
                    }
                  >
                    {(c) => (
                      // La fila del caso lleva sus cifras, las de su hoja.
                      <tr class="caso">
                        <th scope="row">
                          <button
                            type="button"
                            class="g-boton-fila"
                            onClick={(ev) =>
                              g.abrirLente(
                                "derivada:efectivo",
                                ev.currentTarget
                              )
                            }
                          >
                            Tu caso, {conEuro(formatearEuros(q.salario))}
                          </button>
                        </th>
                        <td>{formatearPorcentaje(c().tipo)}</td>
                        <Show when={anio()}>
                          <td>
                            {c().comparada === null
                              ? ""
                              : formatearPorcentaje(c().comparada!.tipo)}
                          </td>
                        </Show>
                        <td>{formatearEuros(c().cuota)}</td>
                        <Show when={anio()}>
                          <td>
                            {c().comparada === null
                              ? ""
                              : formatearEuros(c().comparada!.cuota)}
                          </td>
                          <td>
                            {c().comparada === null
                              ? ""
                              : conSigno(c().cuota - c().comparada!.cuota)}
                          </td>
                        </Show>
                      </tr>
                    )}
                  </Show>
                )}
              </For>
            </tbody>
          </table>
        </Show>
      </div>
    )
  }
}
