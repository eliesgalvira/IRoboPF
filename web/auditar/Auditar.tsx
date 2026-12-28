/**
 * El sentido inverso: de una declaración ajena (la de una gestoría) hacia la
 * ley, sobre la misma hoja. La hoja pone la declaración en la segunda
 * columna. Esta vista pone al lado la lente de la auditoría: la casilla en
 * la que la declaración se aparta de la ley, la hipótesis del motor con su
 * pasaje, lo que arrastra en cascada y lo que cambia el resultado.
 */
import "./auditar.css"

import {
  For,
  Match,
  Show,
  Switch,
  createMemo,
  createSignal,
  useContext,
} from "solid-js"

import type {
  DivergenciaRaiz,
  ResultadoAuditoria,
} from "@/lib/dominio/irpf/auditoria/auditar"
import type { IdNodoProcedencia } from "@/lib/dominio/irpf/auditoria/grafo-procedencia"

import {
  type Auditoria,
  type CasillaContrastada,
  auditarLiquidacion,
  leerDeclaracion,
  origenDeHipotesis,
} from "../modelo/auditoria"
import { lecturaDelResultado, sentidoDeFila } from "../modelo/comparar"
import { conEuro, formatearEuros } from "../modelo/dinero"
import { type Fila, FILA_RESULTADO } from "../modelo/hoja"
import type { MotivoNoLiquidada } from "../modelo/motor"
import { textoDelMotor, tituloMotivo } from "../modelo/textos"
import { ContextoEstado, type Estado } from "../estado/estado"
import { DialogoJson } from "../componentes/DialogoJson"
import { Termino } from "../componentes/Glosario"
import { DetalleMotivo, Hoja } from "../componentes/Hoja"
import { CuerpoNodo, Lente, Seccion } from "../componentes/Lente"
import { Citas } from "../componentes/Ley"
import { PanelLente } from "../componentes/PanelLente"

type Auditada = Extract<Auditoria, { _tag: "Auditada" }>

/** El nodo del grafo de la cifra elegida, si la cifra es un nodo. */
const nodoDeSeleccion = (
  s: ReturnType<Estado["seleccion"]>
): IdNodoProcedencia | null =>
  s?._tag === "Nodo"
    ? s.nodo
    : s?._tag === "Fila" && s.fila.origen._tag === "Nodo"
      ? s.fila.origen.nodo
      : null

const ORDINALES = ["Primera", "Segunda", "Tercera", "Cuarta", "Quinta"]

/** Títulos de lo que puede impedir contrastar una declaración. */
const TITULOS_DECLARACION: Readonly<Record<string, string>> = {
  JsonInvalido: "El texto no es un JSON válido",
  EsquemaInvalido: "La declaración no tiene el formato esperado",
  DeclaracionVacia: "La declaración no trae ninguna casilla",
  EjercicioDistinto: "La declaración es de otro ejercicio",
  CasillaDesconocida:
    "Una casilla no existe en el modelo 100 de este ejercicio",
  HitoDesconocido: "Un hito no corresponde a ninguna cifra de esta liquidación",
  ValorContradictorio: "Dos casillas dan importes distintos a la misma cifra",
}

const tituloDeLectura = (motivo: MotivoNoLiquidada) => {
  const causa = motivo.campos.find((c) => c.clave === "motivo")?.valor
  return (
    (causa === undefined ? undefined : TITULOS_DECLARACION[causa]) ??
    tituloMotivo(motivo.codigo)
  )
}

const ESTADOS: Readonly<Record<CasillaContrastada["estado"], string>> = {
  raiz: "se aparta de la ley",
  derivada: "arrastra la diferencia",
  igual: "igual que la ley",
}

export const Auditar = () => {
  const estado = useContext(ContextoEstado)
  const [dialogo, setDialogo] = createSignal(false)

  const auditada = createMemo((): Auditada | null => {
    const a = estado.auditoria()
    return a?._tag === "Auditada" ? a : null
  })
  const nodoElegido = createMemo(() => nodoDeSeleccion(estado.seleccion()))
  const raizElegida = createMemo(() => {
    const a = auditada()
    const id = nodoElegido()
    if (a === null || id === null) return null
    const i = a.resultado.divergenciasRaiz.findIndex((d) => d.nodo.id === id)
    return i < 0 ? null : { indice: i, raiz: a.resultado.divergenciasRaiz[i]! }
  })

  const leer = (texto: string): MotivoNoLiquidada | null => {
    const lectura = leerDeclaracion(texto)
    if (lectura._tag === "NoLeida") return lectura.motivo
    const l = estado.vigente()
    if (lectura._tag === "Declaracion" && l !== null) {
      const prueba = auditarLiquidacion(
        l.liquidacion,
        l.grafo,
        lectura.declaracion
      )
      if (prueba._tag === "NoAuditada") return prueba.motivo
    }
    estado.acciones.traerDeclaracion(lectura)
    return null
  }

  return (
    <main class="principal" aria-label="Auditar una declaración">
      <Hoja />
      <Switch>
        <Match when={estado.externa() === null}>
          <aside
            class="tarjeta lente lente--traer"
            aria-label="Traer una declaración"
          >
            <Traer alPegar={() => setDialogo(true)} leer={leer} />
          </aside>
        </Match>
        <Match
          when={
            estado.externa()?._tag === "Fallida"
              ? (estado.externa() as { motivo: MotivoNoLiquidada }).motivo
              : null
          }
        >
          {(motivo) => (
            <PanelLente etiqueta="Auditoría" resumen={null}>
              <Fallo
                titulo="No se pudo preparar la declaración de ejemplo"
                motivo={motivo()}
                alPegar={() => setDialogo(true)}
              />
            </PanelLente>
          )}
        </Match>
        <Match
          when={
            estado.auditoria()?._tag === "NoAuditada"
              ? (estado.auditoria() as { motivo: MotivoNoLiquidada }).motivo
              : null
          }
        >
          {(motivo) => (
            <PanelLente etiqueta="Auditoría" resumen={null}>
              <Fallo
                titulo={tituloDeLectura(motivo())}
                motivo={motivo()}
                alPegar={() => setDialogo(true)}
              />
            </PanelLente>
          )}
        </Match>
        <Match when={auditada() === null}>
          <PanelLente etiqueta="Auditoría" resumen={null} ocupado>
            {null}
          </PanelLente>
        </Match>
        <Match when={raizElegida()}>
          {(r) => (
            <PanelLente
              etiqueta="La casilla que se aparta de la ley"
              resumen={{
                nombre:
                  estado.indices()?.porNodo.get(r().raiz.nodo.id)?.etiqueta ??
                  textoDelMotor(r().raiz.nodo.etiqueta),
                cifra: "se aparta de la ley",
              }}
              claveAnuncio={r().raiz.nodo.id}
              anuncio={`${estado.indices()?.porNodo.get(r().raiz.nodo.id)?.etiqueta ?? textoDelMotor(r().raiz.nodo.etiqueta)} se aparta de la ley.`}
            >
              <Show when={r().raiz.nodo.id} keyed>
                <div class="lente-cont">
                  <Diagnostico
                    auditada={auditada()!}
                    raiz={r().raiz}
                    indice={r().indice}
                    alPegar={() => setDialogo(true)}
                  />
                </div>
              </Show>
            </PanelLente>
          )}
        </Match>
        <Match when={true}>
          <Lente
            extra={
              <NotaDeCasilla
                auditada={auditada()!}
                nodo={nodoElegido()}
                alPegar={() => setDialogo(true)}
              />
            }
          />
        </Match>
      </Switch>
      <DialogoJson
        abierto={dialogo()}
        alCerrar={() => setDialogo(false)}
        titulo="Traer una declaración en JSON"
        titular={tituloDeLectura}
        etiqueta={
          <>
            La declaración con sus casillas del modelo 100, como{" "}
            <code>
              {
                '{"origen": "Mi gestoría", "ejercicio": 2025, "casillas": {"0500": {"euros": "25718.80"}}}'
              }
            </code>
            , o el JSON entero de <code>irobopf auditar</code>. Se lee en este
            navegador y no sale de él.
          </>
        }
        leer={leer}
      />
    </main>
  )
}

// ─── Traer una declaración ──────────────────────────────────────────────────

const Traer = (props: {
  readonly alPegar: () => void
  readonly leer: (texto: string) => MotivoNoLiquidada | null
}) => {
  const estado = useContext(ContextoEstado)
  const [encima, setEncima] = createSignal(false)
  const [error, setError] = createSignal<MotivoNoLiquidada | null>(null)
  return (
    <div class="traer">
      <div
        class={["traer-zona", { sobre: encima() }]}
        onDragOver={(ev) => {
          ev.preventDefault()
          setEncima(true)
        }}
        onDragLeave={() => setEncima(false)}
        onDrop={(ev) => {
          ev.preventDefault()
          setEncima(false)
          const fichero = ev.dataTransfer?.files[0]
          if (fichero === undefined) return
          void fichero.text().then((texto) => setError(props.leer(texto)))
        }}
      >
        <svg
          class="traer-icono"
          width="34"
          height="34"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path
            d="M7 3h7l4 4v14H7z M14 3v4h4 M10 12h5 M10 15.5h5"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            stroke-linejoin="round"
          />
        </svg>
        <h2>Trae una declaración</h2>
        <p>
          Pega o suelta aquí el JSON de la declaración de tu gestoría. Se pone
          junto a la ley casilla a casilla, en este navegador.
        </p>
        <div class="traer-acciones">
          <button
            type="button"
            class="boton boton--primario"
            onClick={() => estado.acciones.usarEjemplo()}
          >
            Usar la declaración de ejemplo
          </button>
          <button type="button" class="boton" onClick={() => props.alPegar()}>
            Pegar o abrir un JSON
          </button>
        </div>
        <p class="traer-nota">
          La de ejemplo es de una familia de Madrid con dos hijos y plan de
          pensiones.
        </p>
        <Show when={error()}>
          {(motivo) => (
            <div class="aviso" role="alert">
              <b>{tituloDeLectura(motivo())}</b>
              <DetalleMotivo motivo={motivo()} />
            </div>
          )}
        </Show>
      </div>
    </div>
  )
}

const Fallo = (props: {
  readonly titulo: string
  readonly motivo: MotivoNoLiquidada
  readonly alPegar: () => void
}) => (
  <div class="lente-cont">
    <header class="l-cab">
      <div class="diag-ojo">No se puede auditar</div>
    </header>
    <section class="l-seccion">
      <div class="aviso aviso--lente" role="alert">
        <b>{props.titulo}</b>
        <DetalleMotivo motivo={props.motivo} />
      </div>
    </section>
    <Acciones alPegar={props.alPegar} />
  </div>
)

const Acciones = (props: { readonly alPegar: () => void }) => {
  const estado = useContext(ContextoEstado)
  return (
    <section class="l-seccion audit-acciones">
      <button type="button" class="boton" onClick={() => props.alPegar()}>
        Traer otra declaración
      </button>
      <button
        type="button"
        class="boton"
        onClick={() => estado.acciones.quitarDeclaracion()}
      >
        Quitar la declaración
      </button>
    </section>
  )
}

// ─── La casilla que se aparta ───────────────────────────────────────────────

const Diagnostico = (props: {
  readonly auditada: Auditada
  readonly raiz: DivergenciaRaiz
  readonly indice: number
  readonly alPegar: () => void
}) => {
  const estado = useContext(ContextoEstado)
  const raices = () => props.auditada.resultado.divergenciasRaiz.length
  const fila = createMemo(
    () => estado.indices()?.porNodo.get(props.raiz.nodo.id) ?? null
  )
  const nombre = () =>
    fila()?.etiqueta ?? textoDelMotor(props.raiz.nodo.etiqueta)
  const formula = createMemo(() => estado.formula())
  const dif = () => frenteALaLey(fila(), props.raiz.diferencia)
  const ojo = () =>
    raices() === 1
      ? "Primera casilla que se aparta de la ley"
      : `${ORDINALES[props.indice] ?? `La ${props.indice + 1}.ª`} de ${raices()} casillas que se apartan de la ley`

  return (
    <>
      <header class="l-cab">
        <div class="diag-ojo">{ojo()}</div>
        <div class="l-nombre diag-nombre">
          <span>{nombre()}</span>
          <Show when={props.raiz.nodo.casillaModelo100}>
            {(c) => (
              <Termino clave="casilla" clase="cas">
                casilla {c()}
              </Termino>
            )}
          </Show>
        </div>
      </header>
      <section class="l-seccion">
        <dl class="frente">
          <div>
            <dt class="quien">Según la ley</dt>
            <dd class="nota">con tus datos</dd>
            <dd class="res">{formatearEuros(dif().ley)}</dd>
          </div>
          <div class="ext">
            <dt class="quien">{props.auditada.nombre}</dt>
            <dd class="nota">declarada, sin fórmula ni ley</dd>
            <dd class="res">{formatearEuros(dif().declarado)}</dd>
          </div>
        </dl>
        <p class="l-nota">
          La declaración dice {conEuro(formatearEuros(abs(dif().deMas)))}{" "}
          {dif().deMas > 0n ? "más" : "menos"} que la ley.
          <Show when={props.raiz.arrastrePrevioCentimos !== 0n}>
            {" "}
            De esa diferencia,{" "}
            {conEuro(
              formatearEuros(dif().sentido * props.raiz.arrastrePrevioCentimos)
            )}{" "}
            la arrastra una casilla anterior y{" "}
            {conEuro(
              formatearEuros(dif().sentido * props.raiz.deltaResidualCentimos)
            )}{" "}
            nacen en esta.
          </Show>
        </p>
      </section>
      <Seccion titulo="Por qué">
        <div class="hipotesis">
          <For each={props.raiz.hipotesis}>
            {(h, i) => (
              <article class="hipo">
                <h4>
                  <Show when={props.raiz.hipotesis.length > 1}>
                    <span class="hipo-n">{i() + 1}</span>
                  </Show>
                  {textoDelMotor(h.titulo)}
                </h4>
                <p>{textoDelMotor(h.explicacion)}</p>
                <Show when={h.hechosARevisar.length > 0}>
                  <ul class="hipo-revisar" aria-label="Qué revisar">
                    <For each={h.hechosARevisar}>
                      {(hecho) => <li>{textoDelMotor(hecho)}</li>}
                    </For>
                  </ul>
                </Show>
                <Show when={h.impactoEstimadoCentimos}>
                  {(impacto) => (
                    <p class="l-nota">
                      Con esta hipótesis, el motor estima un efecto de{" "}
                      {conEuro(formatearEuros(impacto()))} en esta casilla.
                    </p>
                  )}
                </Show>
                <Citas
                  origen={origenDeHipotesis(props.raiz.nodo.id, h.codigo)}
                  citas={h.procedenciaLegal}
                />
              </article>
            )}
          </For>
        </div>
      </Seccion>
      <Seccion titulo="Lo que arrastra">
        <Cascada auditada={props.auditada} />
      </Seccion>
      <Efecto auditada={props.auditada} />
      <Show when={estado.vigente()?.grafo.porId[props.raiz.nodo.id]}>
        {(nodo) => (
          <CuerpoNodo
            nodo={nodo()}
            formula={formula()}
            simbolo={
              fila()?.simbolo ?? nodo().id.split(".").at(-1)!.toUpperCase()
            }
            fila={fila()}
          />
        )}
      </Show>
      <Acciones alPegar={props.alPegar} />
    </>
  )
}

const abs = (n: bigint) => (n < 0n ? -n : n)

/**
 * Lo declarado frente a la ley tal como lo pinta la hoja: el resultado se lee
 * en el sentido de su rótulo (a devolver o a ingresar), el resto tal cual.
 * Así «417 € menos que la ley» dice lo mismo que la fila.
 */
const frenteALaLey = (
  fila: Fila | null,
  dif: {
    readonly calculadoCentimos: bigint
    readonly externoCentimos: bigint
  }
) => {
  const sentido =
    fila === null ? 1n : sentidoDeFila(fila, dif.calculadoCentimos)
  const ley = sentido * dif.calculadoCentimos
  const declarado = sentido * dif.externoCentimos
  return { sentido, ley, declarado, deMas: declarado - ley }
}

// ─── La cascada ─────────────────────────────────────────────────────────────

/**
 * Una celda por casilla contrastada, en el orden del cálculo. Es una barra
 * de herramientas: un solo tabulador, flechas para moverse.
 */
const Cascada = (props: { readonly auditada: Auditada }) => {
  const estado = useContext(ContextoEstado)
  const celdas: Array<HTMLButtonElement> = []
  const [activa, setActiva] = createSignal(0)
  const resumen = () => props.auditada.resultado.resumen
  const seleccionado = () => nodoDeSeleccion(estado.seleccion())
  const elegir = (casilla: CasillaContrastada) => {
    const fila = estado.indices()?.porNodo.get(casilla.nodo.id)
    if (fila !== undefined) estado.acciones.seleccionar(fila.clave, fila.grupo)
    else estado.acciones.seleccionar(`nodo:${casilla.nodo.id}`)
  }
  const mover = (ev: KeyboardEvent, i: number) => {
    const n = props.auditada.casillas.length
    const destino =
      ev.key === "ArrowRight"
        ? Math.min(n - 1, i + 1)
        : ev.key === "ArrowLeft"
          ? Math.max(0, i - 1)
          : ev.key === "Home"
            ? 0
            : ev.key === "End"
              ? n - 1
              : null
    if (destino === null) return
    ev.preventDefault()
    setActiva(destino)
    celdas[destino]?.focus()
  }
  return (
    <>
      <div
        class="codigo"
        role="toolbar"
        aria-label={`${resumen().nodosContrastados} casillas contrastadas en el orden del cálculo`}
      >
        <For each={props.auditada.casillas}>
          {(casilla, i) => (
            <button
              ref={(el) => (celdas[i()] = el)}
              type="button"
              class={[
                casilla.estado === "raiz"
                  ? "o"
                  : casilla.estado === "derivada"
                    ? "a"
                    : "",
                { sel: seleccionado() === casilla.nodo.id },
              ]}
              tabindex={activa() === i() ? 0 : -1}
              aria-label={`${textoDelMotor(casilla.nodo.etiqueta)}${casilla.nodo.casillaModelo100 === null ? "" : `, casilla ${casilla.nodo.casillaModelo100}`}: ${ESTADOS[casilla.estado]}`}
              title={`${casilla.nodo.casillaModelo100 ?? ""} ${textoDelMotor(casilla.nodo.etiqueta)}`}
              onFocus={() => setActiva(i())}
              onKeyDown={(ev) => mover(ev, i())}
              onClick={() => elegir(casilla)}
            />
          )}
        </For>
      </div>
      <p class="codigo-pie">
        <span class="o">
          <i />
          <b>{resumen().divergenciasRaiz}</b>{" "}
          {resumen().divergenciasRaiz === 1 ? "se aparta" : "se apartan"}
        </span>
        <span class="a">
          <i />
          <b>{resumen().divergenciasDerivadas}</b>{" "}
          {resumen().divergenciasDerivadas === 1 ? "arrastrada" : "arrastradas"}
        </span>
        <span>
          <i />
          <b>{resumen().coincidencias}</b>{" "}
          {resumen().coincidencias === 1 ? "igual" : "iguales"}
        </span>
        <span class="codigo-total">
          de {resumen().nodosContrastados} casillas
        </span>
      </p>
    </>
  )
}

// ─── Lo que cambia el resultado ─────────────────────────────────────────────

const sentidoDe = (centimos: bigint) =>
  centimos < 0n ? "a devolver" : centimos > 0n ? "a ingresar" : "sin saldo"

const Efecto = (props: { readonly auditada: Auditada }) => {
  const estado = useContext(ContextoEstado)
  const fila = createMemo(
    () => estado.filas().find((f) => f.clave === FILA_RESULTADO) ?? null
  )
  const externo = () =>
    props.auditada.porNodo.get(FILA_RESULTADO as IdNodoProcedencia)?.externo ??
    null
  const efecto = createMemo(() => {
    const f = fila()
    const e = externo()
    if (f === null || e === null) return null
    const ley = f.centimos
    const lectura = lecturaDelResultado(e, ley)
    const frase =
      lectura === null
        ? "de diferencia en el resultado"
        : lectura.clase === "devolucion"
          ? `${lectura.mejora ? "más" : "menos"} te devuelve esta declaración`
          : lectura.clase === "pago"
            ? `${lectura.mejora ? "menos" : "más"} te hace pagar esta declaración`
            : `${lectura.mejora ? "a tu favor" : "en tu contra"} con esta declaración`
    return {
      d: lectura?.centimos ?? 0n,
      ley,
      e,
      frase,
      clave: f.clave,
      grupo: f.grupo,
    }
  })
  return (
    <Show when={efecto()}>
      {(ef) => (
        <section class="l-seccion">
          <button
            type="button"
            class="efecto"
            onClick={() => estado.acciones.seleccionar(ef().clave, ef().grupo)}
          >
            <b>{conEuro(formatearEuros(abs(ef().d)))}</b>
            <span>{ef().frase}</span>
          </button>
          <p class="l-nota">
            Según la ley, {conEuro(formatearEuros(abs(ef().ley)))}{" "}
            {sentidoDe(ef().ley)}. Según {props.auditada.nombre},{" "}
            {conEuro(formatearEuros(abs(ef().e)))} {sentidoDe(ef().e)}, casilla
            0670.
            <Show
              when={
                props.auditada.resultado.resumen.veredicto ===
                "divergencia_empate_medio_centimo"
              }
            >
              {" "}
              Sólo las separa un desempate de medio céntimo.
            </Show>
          </p>
        </section>
      )}
    </Show>
  )
}

// ─── Nota en la lente de una casilla que no es raíz ─────────────────────────

const NotaDeCasilla = (props: {
  readonly auditada: Auditada
  readonly nodo: IdNodoProcedencia | null
  readonly alPegar: () => void
}) => {
  const estado = useContext(ContextoEstado)
  const resultado = (): ResultadoAuditoria => props.auditada.resultado
  const casilla = createMemo(() =>
    props.nodo === null
      ? null
      : (props.auditada.porNodo.get(props.nodo) ?? null)
  )
  const derivada = createMemo(() =>
    props.nodo === null
      ? null
      : (resultado().divergenciasDerivadas.find(
          (d) => d.nodo.id === props.nodo
        ) ?? null)
  )
  const coincide = () => resultado().resumen.veredicto === "coincide_exacto"
  const frente = (dif: Parameters<typeof frenteALaLey>[1]) =>
    frenteALaLey(
      props.nodo === null
        ? null
        : (estado.indices()?.porNodo.get(props.nodo) ?? null),
      dif
    )
  const irA = (id: IdNodoProcedencia) => {
    const fila = estado.indices()?.porNodo.get(id)
    if (fila !== undefined) estado.acciones.seleccionar(fila.clave, fila.grupo)
    else estado.acciones.seleccionar(`nodo:${id}`)
  }
  const nombreDe = (id: IdNodoProcedencia) =>
    estado.indices()?.porNodo.get(id)?.etiqueta ??
    textoDelMotor(estado.vigente()?.grafo.porId[id]?.etiqueta ?? id)

  return (
    <div class="nota-audit">
      <Switch>
        <Match when={coincide()}>
          <p class="nota-audit-tit">Coincide con la ley</p>
          <p class="l-nota">
            Con estos datos, las {resultado().resumen.nodosContrastados}{" "}
            casillas de {props.auditada.nombre} salen igual que las de la ley.
          </p>
          <Cascada auditada={props.auditada} />
          <Acciones alPegar={props.alPegar} />
        </Match>
        <Match when={casilla() === null}>
          <p class="l-nota">{props.auditada.nombre} no trae esta cifra.</p>
        </Match>
        <Match when={derivada()}>
          {(d) => (
            <>
              <p class="l-nota">
                {props.auditada.nombre} dice{" "}
                <b class="sello">
                  {conEuro(formatearEuros(frente(d().diferencia).declarado))}
                </b>
                , {conEuro(formatearEuros(abs(frente(d().diferencia).deMas)))}{" "}
                {frente(d().diferencia).deMas > 0n ? "más" : "menos"} que la
                ley.
              </p>
              <p class="arrastra">
                Cambia sólo porque cambia{" "}
                <For each={d().causadaPor}>
                  {(raiz, i) => (
                    <>
                      {i() > 0 ? " y " : ""}
                      <button
                        type="button"
                        class="chip chip--sello"
                        onClick={() => irA(raiz)}
                      >
                        {nombreDe(raiz)}
                      </button>
                    </>
                  )}
                </For>
                .
                <Show
                  when={
                    d().valorEsperadoPorArrastreCentimos ===
                    d().diferencia.externoCentimos
                  }
                >
                  {" "}
                  Con sus propias casillas, la cuenta de la declaración sale.
                </Show>
              </p>
            </>
          )}
        </Match>
        <Match when={casilla()?.estado === "igual"}>
          <p class="l-nota">
            {props.auditada.nombre} dice lo mismo que la ley.
          </p>
        </Match>
      </Switch>
    </div>
  )
}
