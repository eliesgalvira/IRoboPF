/**
 * La lente de la cifra elegida: nombre, casilla e importe, su fórmula con
 * los mismos colores que los carriles, la cuenta del motor con el importe
 * antes de redondear, los tramos si hay escala, todas sus citas y las cifras
 * en las que entra.
 */
import Decimal from "decimal.js"
import type { JSX } from "@solidjs/web"
import { For, Match, Show, Switch, createMemo, useContext } from "solid-js"

import type {
  IdNodoProcedencia,
  NodoProcedencia,
} from "@/lib/dominio/irpf/auditoria/grafo-procedencia"
import { liquidarHalfUp } from "@/lib/dominio/irpf/cuota-diferencial/redondeo"

import { ejercicioDe, esPrecarga, residenciaDe } from "../modelo/caso"
import { ORIGEN_RETENCIONES, citasDeRetencion } from "../modelo/citas"
import { celda } from "../modelo/comparar"
import {
  type DeduccionTrabajo,
  NODO_DEDUCCION_TRABAJO,
} from "../modelo/deduccion-trabajo"
import type { IdDerivada, Parte } from "../modelo/derivadas"
import {
  centimosDeDecimal,
  conEuro,
  decimalDeCentimos,
  formatearEuros,
  formatearExacto,
  formatearPorcentaje,
} from "../modelo/dinero"
import { cuentaDeNodo, tramosDeNodo } from "../modelo/escala"
import type { Formula as FormulaModelo } from "../modelo/formula"
import { FILA_RESULTADO, type Fila } from "../modelo/hoja"
import {
  INCREMENTO_MARGINAL,
  type PrecargaCotizacion,
  type PrecargaRetencion,
} from "../modelo/motor"
import {
  COMUNIDADES,
  DESCRIPCIONES,
  DESCRIPCIONES_DERIVADAS,
  normaCortaDeCita,
  preceptoDeCita,
  textoDelMotor,
  tituloMotivo,
} from "../modelo/textos"
import { ContextoEstado } from "../estado/estado"
import { Cifra } from "./Cifra"
import { CuentaDelMotor } from "./Cuenta"
import { type Ficha, Formula, fichasDeFormula } from "./Formula"
import { ConTerminos, Termino } from "./Glosario"
import { DetalleMotivo, nombreReferencia } from "./Hoja"
import { Citas } from "./Ley"
import { PanelLente, type Resumen } from "./PanelLente"
import { Tramos } from "./Tramos"

/** Nombre de la función de cada regla no lineal en la fórmula. */
const NOMBRE_REGLA: Readonly<Record<string, string>> = {
  MinimoEnBaseGeneral: "mín",
  MinimoEnBaseAhorro: "mín",
  ReduccionTrabajoArt20: "reducción",
  EscalaGeneral: "escala",
  EscalaAhorro: "escala",
  CuotaGeneralComplemento: "complemento",
  DerivadaNoLineal: "regla",
}

const tituloLey = (rotulo: string, citas: number): string =>
  citas === 1 ? rotulo : `${rotulo}, ${citas} citas`

export const Seccion = (props: {
  readonly titulo: string
  readonly children: JSX.Element
}) => (
  <section class="l-seccion">
    <h3 class="titulo">{props.titulo}</h3>
    {props.children}
  </section>
)

/** Importe antes de redondear, si el redondeo lo cambia. */
const AntesDeRedondear = (props: {
  readonly exacto: string | Decimal | null
  readonly centimos: bigint
  readonly empate: boolean
}) => (
  <Show
    when={
      props.exacto !== null &&
      !new Decimal(props.exacto ?? 0).eq(decimalDeCentimos(props.centimos))
        ? props.exacto
        : null
    }
  >
    {(exacto) => (
      <p class="l-nota">
        Antes de redondear al céntimo, {conEuro(formatearExacto(exacto() ?? 0))}
        .{props.empate ? " Cae justo en medio céntimo." : ""}
      </p>
    )}
  </Show>
)

/**
 * `extra` se pinta bajo la cabecera de la cifra: Auditar pone ahí lo que
 * dice la declaración de esa casilla.
 */
export const Lente = (props: { readonly extra?: JSX.Element }) => {
  const estado = useContext(ContextoEstado)
  const clave = createMemo(() => {
    const s = estado.seleccion()
    if (s === null) return null
    return s._tag === "Fila"
      ? `fila:${s.fila.clave}`
      : s._tag === "Nodo"
        ? `nodo:${s.nodo}`
        : `derivada:${s.id}`
  })
  const nodoDe = (
    s: { _tag: "Fila"; fila: Fila } | { _tag: "Nodo"; nodo: IdNodoProcedencia }
  ) => {
    const l = estado.vigente()
    if (l === null) return null
    if (s._tag === "Nodo") return l.grafo.porId[s.nodo] ?? null
    const o = s.fila.origen
    return o._tag === "Nodo" ? (l.grafo.porId[o.nodo] ?? null) : null
  }
  /** La cifra elegida en una línea: lo que enseña la lente plegada en un móvil. */
  const resumen = createMemo((): Resumen | null => {
    const s = estado.seleccion()
    if (s === null) return null
    if (s._tag === "Derivada") {
      const d = estado.derivadas()?.[s.id]
      return {
        nombre: DESCRIPCIONES_DERIVADAS[s.id].titulo,
        cifra:
          d === undefined || d._tag !== "Calculada"
            ? "–"
            : d.valor._tag === "Porcentaje"
              ? formatearPorcentaje(d.valor.exacto)
              : conEuro(formatearEuros(d.valor.centimos)),
      }
    }
    if (s._tag === "Nodo") {
      const n = nodoDe(s)
      return n === null
        ? null
        : {
            nombre: textoDelMotor(n.etiqueta),
            cifra: conEuro(formatearEuros(n.cifra.centimos)),
          }
    }
    return {
      nombre: s.fila.etiqueta,
      cifra:
        s.fila.unidad === "personas"
          ? s.fila.centimos.toString()
          : conEuro(formatearEuros(celda(s.fila, null).principal)),
    }
  })
  /**
   * Qué cuenta y qué ley enseña la lente, dicho una vez al cambiar de cifra:
   * la norma por su número y el precepto hasta su primer inciso.
   */
  const anuncio = createMemo((): string | null => {
    const s = estado.seleccion()
    const r = resumen()
    if (s === null || r === null) return null
    if (s._tag === "Derivada")
      return `${r.nombre}: ${DESCRIPCIONES_DERIVADAS[s.id].texto}`
    const n = nodoDe(s)
    if (n === null) return `${r.nombre}: dato del caso.`
    const citas = n.cifra.procedenciaLegal
    const primera = citas[0]
    const ley =
      primera === undefined
        ? ""
        : ` Ley: ${normaCortaDeCita(primera)}, ${preceptoDeCita(primera).split(/,| \(/)[0]}${citas.length > 1 ? `, y ${citas.length - 1} citas más` : ""}.`
    const l = estado.vigente()
    const cuenta =
      l === null
        ? textoDelMotor(n.cifra.formula)
        : cuentaDeNodo(l.liquidacion, n)
    return `Fórmula de ${r.nombre}: ${cuenta}.${ley}`
  })
  return (
    <PanelLente
      etiqueta="Fórmula y ley de la cifra elegida"
      resumen={resumen()}
      claveAnuncio={clave()}
      anuncio={anuncio()}
    >
      <Show when={clave()} keyed>
        <div class="lente-cont">
          <Switch>
            <Match
              when={
                estado.seleccion()?._tag === "Fila"
                  ? (estado.seleccion() as { fila: Fila }).fila
                  : null
              }
            >
              {(fila) => <LenteFila fila={fila()} extra={props.extra} />}
            </Match>
            <Match
              when={
                estado.seleccion()?._tag === "Nodo"
                  ? (estado.seleccion() as { nodo: IdNodoProcedencia }).nodo
                  : null
              }
            >
              {(id) => <LenteNodo id={id()} extra={props.extra} />}
            </Match>
            <Match
              when={
                estado.seleccion()?._tag === "Derivada"
                  ? (estado.seleccion() as { id: IdDerivada }).id
                  : null
              }
            >
              {(id) => <LenteDerivada id={id()} />}
            </Match>
          </Switch>
        </div>
      </Show>
    </PanelLente>
  )
}

// ─── Partes comunes ─────────────────────────────────────────────────────────

const Cabecera = (props: {
  readonly nombre: string
  readonly casilla: string | null
  readonly cifra: JSX.Element
  readonly unidad: "euros" | "personas" | "porcentaje"
  readonly descripcion: string
}) => (
  <header class="l-cab">
    <div class="l-nombre">
      <span>{props.nombre}</span>
      <Show when={props.casilla}>
        {(c) => (
          <Termino clave="casilla" clase="cas">
            casilla {c()}
          </Termino>
        )}
      </Show>
    </div>
    <div class="l-cifra">
      {props.cifra}
      <Show when={props.unidad === "euros"}>
        <small>€</small>
      </Show>
    </div>
    <p class="l-exp">
      <ConTerminos texto={props.descripcion} />
    </p>
  </header>
)

/** Las filas o nodos en los que entra una cifra. */
const EntraEn = (props: {
  readonly ids: ReadonlyArray<IdNodoProcedencia>
  readonly excluir?: string
}) => {
  const estado = useContext(ContextoEstado)
  const destinos = createMemo(() => {
    const l = estado.vigente()
    const ix = estado.indices()
    if (l === null || ix === null) return []
    const vistos = new Set<string>()
    const salida: Array<{
      readonly clave: string
      readonly texto: string
      readonly fila: Fila | null
    }> = []
    for (const id of props.ids) {
      const fila = ix.porNodo.get(id) ?? null
      const clave = fila?.clave ?? `nodo:${id}`
      if (vistos.has(clave) || clave === props.excluir) continue
      vistos.add(clave)
      const nodo = l.grafo.porId[id]
      if (nodo === undefined) continue
      salida.push({
        clave,
        texto: fila?.etiqueta ?? textoDelMotor(nodo.etiqueta),
        fila,
      })
    }
    return salida
  })
  return (
    <Show when={destinos().length > 0}>
      <Seccion titulo="Entra en">
        <div class="sale">
          <For each={destinos()}>
            {(d) => (
              <button
                type="button"
                class="chip chip--neutro"
                onClick={() =>
                  estado.acciones.seleccionar(d.clave, d.fila?.grupo ?? null)
                }
              >
                {d.texto}
              </button>
            )}
          </For>
        </div>
      </Seccion>
    </Show>
  )
}

/** Fórmula, cuenta del motor, tramos, ley y destinos de un nodo del grafo. */
export const CuerpoNodo = (props: {
  readonly nodo: NodoProcedencia
  readonly formula: FormulaModelo | null
  readonly simbolo: string
  readonly fila: Fila | null
}) => {
  const estado = useContext(ContextoEstado)
  const comparada = createMemo(() => {
    const c = estado.comparacion()
    return c?._tag === "Comparada" && estado.ui.modo !== "auditar" ? c : null
  })
  const auditada = createMemo(() => {
    const a = estado.auditoria()
    return a?._tag === "Auditada" ? a : null
  })
  const fichas = createMemo(() =>
    props.formula === null
      ? []
      : fichasDeFormula(
          props.formula,
          NOMBRE_REGLA[props.nodo.propagacion._tag] ?? "regla"
        )
  )
  const valorComparado = () => {
    const a = auditada()
    if (a !== null) {
      const casilla = a.porNodo.get(props.nodo.id)
      return casilla === undefined ? "–" : formatearEuros(casilla.externo)
    }
    const c = comparada()
    if (c === null) return null
    if (props.fila !== null) {
      const ref = c.porFila.get(props.fila.clave)
      return ref === undefined ? "–" : formatearEuros(ref.centimos)
    }
    const otro = c.grafo.porId[props.nodo.id]
    return otro === undefined ||
      c.deflactor !== null ||
      c.sinRetenciones?.nodos.has(props.nodo.id) === true
      ? "–"
      : formatearEuros(otro.cifra.centimos)
  }
  const tramos = createMemo(() => {
    const l = estado.vigente()
    return l === null ? null : tramosDeNodo(l.liquidacion, props.nodo.id)
  })
  const nombreComparado = () => {
    const a = auditada()
    if (a !== null) return a.nombre
    const c = comparada()
    if (c === null) return null
    return c.referencia._tag === "Ejercicio"
      ? `${nombreReferencia(c.referencia)} en euros de ${ejercicio()}`
      : nombreReferencia(c.referencia)
  }
  const ejercicio = () => {
    const l = estado.vigente()
    return l === null ? "" : String(ejercicioDe(l.caso))
  }
  const comunidad = () => {
    const l = estado.vigente()
    return l === null ? "" : COMUNIDADES[residenciaDe(l.caso)]
  }

  return (
    <>
      <Show when={fichas().length > 0}>
        <Seccion titulo="Fórmula">
          <Formula
            simbolo={props.simbolo}
            valor={formatearEuros(props.nodo.cifra.centimos)}
            valorComparado={valorComparado()}
            fichas={fichas()}
          />
          <Show when={nombreComparado()}>
            {(nombre) => (
              <div
                class={[
                  "f-leyenda",
                  { "f-leyenda--auditar": auditada() !== null },
                ]}
              >
                <span>
                  <i />
                  {auditada() === null
                    ? `${ejercicio()}, ${comunidad()}`
                    : "Según la ley"}
                </span>
                <span>
                  <i />
                  {nombre()}
                </span>
              </div>
            )}
          </Show>
          <Show when={props.formula !== null && props.formula.aCero.length > 0}>
            <p class="l-nota">
              Suman también, a cero:{" "}
              {(props.formula?.aCero ?? [])
                .map((n) => textoDelMotor(n.etiqueta))
                .join(", ")}
              .
            </p>
          </Show>
        </Seccion>
      </Show>
      <Show
        when={
          props.nodo.id === NODO_DEDUCCION_TRABAJO
            ? estado.vigente()?.deduccionTrabajo
            : null
        }
      >
        {(d) => (
          <CuantiaDeduccionTrabajo
            deduccion={d()}
            aplicada={props.nodo.cifra.centimos}
          />
        )}
      </Show>
      <Seccion titulo="Cuenta del motor">
        <CuentaDelMotor formula={props.nodo.cifra.formula} tramos={tramos()} />
        <AntesDeRedondear
          exacto={props.nodo.cifra.exactoPrevioRedondeo}
          centimos={props.nodo.cifra.centimos}
          empate={props.nodo.cifra.empateMedioCentimo}
        />
      </Seccion>
      <Show when={tramos()}>
        {(t) => (
          <Seccion titulo="Tramos">
            <Tramos tramos={t()} />
          </Seccion>
        )}
      </Show>
      <Show when={props.nodo.cifra.procedenciaLegal.length > 0}>
        <Seccion
          titulo={tituloLey("Ley", props.nodo.cifra.procedenciaLegal.length)}
        >
          <Citas
            origen={props.nodo.id}
            citas={props.nodo.cifra.procedenciaLegal}
          />
        </Seccion>
      </Show>
      <EntraEn
        ids={props.nodo.dependientes}
        excluir={props.fila?.clave ?? `nodo:${props.nodo.id}`}
      />
    </>
  )
}

/** Lo que el motor calcula con los cinco datos de la fórmula de la DA 61.ª. */
const CuantiaDeduccionTrabajo = (props: {
  readonly deduccion: DeduccionTrabajo
  readonly aplicada: bigint
}) => {
  const estado = useContext(ContextoEstado)
  const calculada = () => props.deduccion.calculada
  const deduccion = () => centimosDeDecimal(calculada().deduccion.liquidado)
  return (
    <Seccion titulo="Cuantía y límite">
      <table class="tabla-t">
        <tbody>
          <tr>
            <td>Cuantía por los rendimientos íntegros</td>
            <td>{formatearExacto(calculada().importeSegunRendimientos)}</td>
          </tr>
          <tr>
            <td>Límite de la cuota íntegra general</td>
            <td>
              {formatearEuros(
                centimosDeDecimal(liquidarHalfUp(calculada().limite).liquidado)
              )}
            </td>
          </tr>
          <tr class="suma">
            <td>Deducción, la menor de las dos</td>
            <td>{formatearEuros(deduccion())}</td>
          </tr>
        </tbody>
      </table>
      <AntesDeRedondear
        exacto={calculada().deduccion.exacto}
        centimos={deduccion()}
        empate={calculada().deduccion.empateMedioCentimo}
      />
      <Show when={props.aplicada < deduccion()}>
        <p class="l-nota">
          La cuota que queda sólo admite{" "}
          {conEuro(formatearEuros(props.aplicada))}.
        </p>
      </Show>
      <Show when={props.deduccion.otrasLecturas}>
        <p class="l-nota">
          La ley no fija qué rentas y qué rendimientos netos cuentan aquí. Con
          cualquier lectura la deducción es la misma.
        </p>
      </Show>
      <Show when={estado.vigente()?.caso.id === "json"}>
        <p class="l-nota">
          Todo el trabajo del caso cuenta como relación laboral o estatutaria.
          Una pensión o una prestación no dan derecho a esta deducción.
        </p>
      </Show>
    </Seccion>
  )
}

// ─── Fila de la hoja ────────────────────────────────────────────────────────

const LenteFila = (props: {
  readonly fila: Fila
  readonly extra: JSX.Element | undefined
}) => {
  const estado = useContext(ContextoEstado)
  const nodo = createMemo(() => {
    const l = estado.vigente()
    if (l === null) return null
    const o = props.fila.origen
    return l.grafo.porId[o._tag === "Hecho" ? o.alimenta : o.nodo] ?? null
  })
  const entrada = createMemo(() => {
    const o = props.fila.origen
    return o._tag === "Entrada"
      ? (nodo()?.cifra.entradas.find((e) => e.clave === o.clave) ?? null)
      : null
  })
  const nombre = () => {
    const f = props.fila
    if (f.clave === FILA_RESULTADO || f.origen._tag === "Hecho")
      return f.etiqueta
    if (f.origen._tag === "Entrada")
      return textoDelMotor(entrada()?.etiqueta ?? f.etiqueta)
    return textoDelMotor(nodo()?.etiqueta ?? f.etiqueta)
  }
  const precargas = () => estado.vigente()?.precargas ?? null
  const tramosDe = (id: IdNodoProcedencia) => {
    const l = estado.vigente()
    return l === null ? null : tramosDeNodo(l.liquidacion, id)
  }
  const casoPrecarga = () => estado.vigente()?.caso.precargas ?? null
  const precargada = () => {
    const caso = estado.vigente()?.caso
    const campo = props.fila.campo
    return caso !== undefined && campo !== null && esPrecarga(caso, campo)
  }

  const cifra = () => (
    <Show
      when={props.fila.campo}
      fallback={
        props.fila.unidad === "personas"
          ? props.fila.centimos.toString()
          : formatearEuros(celda(props.fila, null).principal)
      }
    >
      {(campo) => (
        <Cifra
          campo={campo()}
          valor={props.fila.centimos}
          etiqueta={props.fila.etiqueta}
          clase="dato"
          enfocable
        />
      )}
    </Show>
  )

  return (
    <>
      <Cabecera
        nombre={nombre()}
        casilla={props.fila.casilla}
        cifra={cifra()}
        unidad={props.fila.unidad}
        descripcion={DESCRIPCIONES[props.fila.simbolo] ?? ""}
      />
      {props.extra}
      <Show
        when={
          props.fila.campo === "cotizacion" &&
          casoPrecarga()?.cotizacion === true
            ? precargas()?.cotizacion
            : null
        }
      >
        {(p) => <PrecargaDeCotizacion precarga={p()} />}
      </Show>
      <Show
        when={
          props.fila.campo === "retenciones" &&
          casoPrecarga()?.retenciones === true
            ? precargas()?.retencion
            : null
        }
      >
        {(p) => <PrecargaDeRetencion precarga={p()} />}
      </Show>
      <Switch>
        <Match when={props.fila.origen._tag === "Nodo" ? nodo() : null}>
          {(n) => (
            <CuerpoNodo
              nodo={n()}
              formula={estado.formula()}
              simbolo={props.fila.simbolo}
              fila={props.fila}
            />
          )}
        </Match>
        <Match when={props.fila.origen._tag === "Entrada" ? nodo() : null}>
          {(n) => (
            <>
              <Seccion titulo="Origen">
                <p class="l-nota">
                  {entrada()?.origen === "catalogo"
                    ? "Importe que fija el catálogo normativo para este caso."
                    : "Dato del caso."}
                </p>
              </Seccion>
              <Seccion
                titulo={`Cuenta del motor, ${textoDelMotor(n().etiqueta)}`}
              >
                <CuentaDelMotor
                  formula={n().cifra.formula}
                  tramos={tramosDe(n().id)}
                />
              </Seccion>
              <Show when={n().cifra.procedenciaLegal.length > 0}>
                <Seccion
                  titulo={tituloLey("Ley", n().cifra.procedenciaLegal.length)}
                >
                  <Citas origen={n().id} citas={n().cifra.procedenciaLegal} />
                </Seccion>
              </Show>
              <EntraEn ids={[n().id]} />
            </>
          )}
        </Match>
        <Match when={props.fila.origen._tag === "Hecho" ? nodo() : null}>
          {(n) => (
            <>
              <Show when={!precargada()}>
                <Seccion titulo="Origen">
                  <p class="l-nota">Dato del caso.</p>
                </Seccion>
              </Show>
              <EntraEn ids={[n().id]} />
            </>
          )}
        </Match>
      </Switch>
    </>
  )
}

// ─── Nodo sin fila ──────────────────────────────────────────────────────────

const LenteNodo = (props: {
  readonly id: IdNodoProcedencia
  readonly extra: JSX.Element | undefined
}) => {
  const estado = useContext(ContextoEstado)
  const nodo = createMemo(() => estado.vigente()?.grafo.porId[props.id] ?? null)
  return (
    <Show when={nodo()}>
      {(n) => (
        <>
          <Cabecera
            nombre={textoDelMotor(n().etiqueta)}
            casilla={n().casillaModelo100}
            cifra={formatearEuros(n().cifra.centimos)}
            unidad="euros"
            descripcion=""
          />
          {props.extra}
          <CuerpoNodo
            nodo={n()}
            formula={estado.formula()}
            simbolo={n().id.split(".").at(-1)?.toUpperCase() ?? n().id}
            fila={null}
          />
        </>
      )}
    </Show>
  )
}

// ─── Precargas ──────────────────────────────────────────────────────────────

const PrecargaDeCotizacion = (props: {
  readonly precarga: PrecargaCotizacion
}) => {
  const estado = useContext(ContextoEstado)
  const tipo = (importe: Decimal) =>
    props.precarga.baseCotizacion.isZero()
      ? ""
      : formatearPorcentaje(importe.div(props.precarga.baseCotizacion).mul(100))
  const partes = () => [
    {
      texto: "Contingencias comunes, desempleo y formación",
      importe: props.precarga.ordinaria,
    },
    {
      texto: "Mecanismo de equidad intergeneracional",
      importe: props.precarga.mei,
    },
    { texto: "Cotización de solidaridad", importe: props.precarga.solidaridad },
  ]
  const ejercicio = () => {
    const l = estado.vigente()
    return l === null ? "" : String(ejercicioDe(l.caso))
  }
  return (
    <Seccion titulo="Precarga">
      <p class="l-nota">
        <Termino clave="precarga">Cifra precargada</Termino> con la cotización
        del trabajador sobre una base de{" "}
        {conEuro(formatearExacto(props.precarga.baseCotizacion))}.
      </p>
      <table class="tabla-t">
        <tbody>
          <For each={partes().filter((p) => !p.importe.isZero())}>
            {(p) => (
              <tr>
                <td>{p.texto}</td>
                <td class="ley-n">{tipo(p.importe)}</td>
                <td>{formatearExacto(p.importe)}</td>
              </tr>
            )}
          </For>
          <tr class="suma">
            <td>Cotización del trabajador</td>
            <td />
            <td>{formatearEuros(props.precarga.centimos)}</td>
          </tr>
        </tbody>
      </table>
      <AntesDeRedondear
        exacto={props.precarga.exacto}
        centimos={props.precarga.centimos}
        empate={props.precarga.empateMedioCentimo}
      />
      <Show
        when={props.precarga.fuente}
        fallback={
          <div class="ley ley--sin ley--tira">
            <div class="ley-pie">
              El repositorio no conserva sellada la orden de cotización de{" "}
              {ejercicio()}.
            </div>
          </div>
        }
      >
        {(fuente) => (
          <figure class="ley ley--tira">
            <figcaption class="ley-pie">
              <span>
                <b>{fuente().titulo}</b>, {fuente().idOficial}
              </span>
              <a
                class="ley-abrir"
                href={fuente().url}
                target="_blank"
                rel="noreferrer"
              >
                Abrir en boe.es
              </a>
            </figcaption>
          </figure>
        )}
      </Show>
    </Seccion>
  )
}

const PrecargaDeRetencion = (props: {
  readonly precarga: PrecargaRetencion
}) => (
  <Switch>
    <Match when={props.precarga._tag === "Simulada" ? props.precarga : null}>
      {(p) => {
        const sim = () => p().simulacion
        const citas = createMemo(() => citasDeRetencion(sim()))
        return (
          <>
            <Seccion titulo="Precarga">
              <p class="l-nota">
                <Termino clave="precarga">Cifra precargada</Termino> con la
                retención que calcularía tu empresa para todo el año, sin datos
                de cónyuge.
              </p>
              <Formula
                simbolo="RETENCIONES"
                valor={formatearEuros(p().centimos)}
                valorComparado={null}
                fichas={[
                  {
                    k: "dato",
                    simbolo: "RETRIBUCIONES",
                    etiqueta: "Retribuciones anuales",
                    valor: formatearExacto(sim().retribuciones),
                    centimos: null,
                    origen: "hecho",
                  },
                  { k: "op", s: "×" },
                  {
                    k: "dato",
                    simbolo: "TIPO_RETENCION",
                    etiqueta: "Tipo de retención",
                    valor: formatearPorcentaje(sim().tipoRetencion),
                    centimos: null,
                    origen: "catalogo",
                  },
                ]}
              />
            </Seccion>
            <Seccion titulo="Cuenta de la simulación">
              <table class="tabla-t tabla-cuenta">
                <tbody>
                  <For each={sim().traza}>
                    {(paso) => (
                      <tr>
                        <td>{textoDelMotor(paso.formula)}</td>
                        <td>{formatearExacto(paso.resultado)}</td>
                      </tr>
                    )}
                  </For>
                </tbody>
              </table>
            </Seccion>
            <Show when={citas().length > 0}>
              <Seccion
                titulo={tituloLey("Ley de la simulación", citas().length)}
              >
                <Citas origen={ORIGEN_RETENCIONES} citas={citas()} />
              </Seccion>
            </Show>
          </>
        )
      }}
    </Match>
    <Match when={props.precarga._tag === "NoSimulada" ? props.precarga : null}>
      {(p) => (
        <Seccion titulo="Precarga">
          <div class="aviso aviso--lente" role="status">
            <b>{tituloMotivo(p().motivo.codigo)}</b>
            <DetalleMotivo motivo={p().motivo} />
            <span>
              Las retenciones quedan a cero hasta que escribas las tuyas.
            </span>
          </div>
        </Seccion>
      )}
    </Match>
  </Switch>
)

// ─── Cifras del pie ─────────────────────────────────────────────────────────

const LenteDerivada = (props: { readonly id: IdDerivada }) => {
  const estado = useContext(ContextoEstado)
  const derivada = createMemo(() => estado.derivadas()?.[props.id] ?? null)
  const texto = () => DESCRIPCIONES_DERIVADAS[props.id]

  const fichaDeParte = (parte: Parte): Ficha => {
    const fila =
      parte.fila === null
        ? undefined
        : estado.filas().find((f) => f.clave === parte.fila)
    if (fila !== undefined && fila.centimos === parte.centimos)
      return { k: "fila", fila }
    return {
      k: "dato",
      simbolo: parte.etiqueta
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .replace(/[^A-Za-z0-9]+/g, "_")
        .toUpperCase(),
      etiqueta: parte.etiqueta,
      valor: "",
      centimos: parte.centimos,
      origen: "hecho",
    }
  }
  const suma = (
    partes: ReadonlyArray<Parte>,
    signo: "+" | "−"
  ): ReadonlyArray<Ficha> =>
    partes.flatMap((p, i) => [
      ...(i > 0 || signo === "−" ? [{ k: "op", s: signo } as Ficha] : []),
      fichaDeParte(p),
    ])

  const fichas = createMemo((): ReadonlyArray<Ficha> => {
    const d = derivada()
    if (d === null || d._tag !== "Calculada") return []
    switch (d.id) {
      case "efectivo":
        return [
          fichaDeParte(d.cuota),
          { k: "op", s: "÷" },
          ...(d.ingresos.length > 1
            ? [
                { k: "op", s: "(" } as Ficha,
                ...suma(d.ingresos, "+"),
                { k: "op", s: ")" } as Ficha,
              ]
            : suma(d.ingresos, "+")),
        ]
      case "neto":
        return [
          ...suma(d.ingresos, "+"),
          ...suma(d.gastos, "−"),
          { k: "op", s: "−" },
          fichaDeParte(d.cuota),
        ]
      case "marginal": {
        const l = estado.vigente()
        const cuota =
          l === null
            ? undefined
            : estado
                .filas()
                .find(
                  (f) => f.clave === "cierre.cuota_resultante_autoliquidacion"
                )
        return [
          { k: "op", s: "(" },
          fichaDeParte(d.cuota),
          { k: "op", s: "−" },
          ...(cuota === undefined ? [] : [{ k: "fila", fila: cuota } as Ficha]),
          { k: "op", s: ")" },
          { k: "op", s: "÷" },
          {
            k: "dato",
            simbolo: "INCREMENTO",
            etiqueta: "Incremento de salario",
            valor: "",
            centimos: INCREMENTO_MARGINAL,
            origen: "hecho",
          },
        ]
      }
    }
  })

  const valor = () => {
    const d = derivada()
    if (d === null || d._tag !== "Calculada") return "–"
    return d.valor._tag === "Porcentaje"
      ? formatearPorcentaje(d.valor.exacto)
      : formatearEuros(d.valor.centimos)
  }
  const exacto = () => {
    const d = derivada()
    return d?._tag === "Calculada" && d.valor._tag === "Porcentaje"
      ? d.valor.exacto
      : null
  }
  const marginal = () => {
    const m = estado.vigente()?.marginal
    return m?._tag === "Calculado" ? m : null
  }

  return (
    <>
      <Cabecera
        nombre={texto().titulo}
        casilla={null}
        cifra={valor()}
        unidad={
          props.id === "neto" && derivada()?._tag === "Calculada"
            ? "euros"
            : "porcentaje"
        }
        descripcion={texto().texto}
      />
      <Show
        when={derivada()?._tag === "Calculada"}
        fallback={
          <section class="l-seccion">
            <div class="aviso aviso--lente" role="status">
              <span>
                {derivada()?._tag === "NoDisponible"
                  ? (derivada() as { motivo: string }).motivo
                  : ""}
              </span>
            </div>
          </section>
        }
      >
        <Seccion titulo="Fórmula">
          <Formula
            simbolo={texto().simbolo}
            valor={valor()}
            valorComparado={null}
            fichas={fichas()}
          />
          <Show when={exacto()}>
            {(e) => (
              <p class="l-nota">
                Sin redondear, {formatearExacto(e().toDecimalPlaces(6))} %.
              </p>
            )}
          </Show>
          <Show when={props.id === "marginal" && marginal()}>
            {(m) => (
              <p class="l-nota">
                La segunda liquidación sube el salario{" "}
                {conEuro(formatearEuros(m().incrementoCentimos))}
                {m().cotizacionIncrementadaCentimos === null
                  ? "."
                  : ` y vuelve a precargar la cotización, que pasa a ${conEuro(formatearEuros(m().cotizacionIncrementadaCentimos ?? 0n))}.`}
              </p>
            )}
          </Show>
          <p class="l-nota">
            No es una casilla del modelo 100: no tiene norma propia.
          </p>
        </Seccion>
      </Show>
    </>
  )
}
