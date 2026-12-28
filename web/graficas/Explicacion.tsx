/**
 * La procedencia de una cifra de las gráficas, en una hoja lateral sobre la
 * columna derecha. No es otro sistema de procedencia:
 *
 * - Una cifra del caso abre la misma lente de la hoja (fórmula, cuenta del
 *   motor, tramos, ley y destinos) con la cifra ya elegida.
 * - Una cifra de la curva es del perfil del servicio de progresividad: se
 *   enseña su fórmula con las entradas del servicio y se ofrece llevar ese
 *   salario a la hoja, donde está la procedencia completa.
 *
 * No es modal: las gráficas siguen vivas y otra cifra cambia su contenido.
 * Escape o el botón la cierran y el foco vuelve a la cifra que la abrió.
 */
import Decimal from "decimal.js"
import type { JSX } from "@solidjs/web"
import {
  For,
  Match,
  Show,
  Switch,
  createEffect,
  createMemo,
  useContext,
} from "solid-js"

import type { Residencia } from "@/lib/catalogo/esquema"
import type { AnioFiscal } from "@/lib/dominio/normativa/anio-fiscal"
import { IPC_PREVISTO } from "@/lib/dominio/normativa/datos/ipc-2012-2026"

import { IconoCerrar, IconoDerecha } from "../componentes/iconos"
import { type Ficha, Formula } from "../componentes/Formula"
import { Lente } from "../componentes/Lente"
import { ContextoEstado } from "../estado/estado"
import { type Deflactor, deflactor } from "../modelo/comparar"
import type { CotizacionEmpresa } from "../modelo/coste"
import {
  type Curva,
  type Desglose,
  type PuntoCurva,
  diferenciaIrpf,
  diferenciasConLaHoja,
  tipoEfectivo,
} from "../modelo/curva"
import {
  centimosDeDecimal,
  conEuro,
  formatearEuros,
  formatearExacto,
  formatearPorcentaje,
} from "../modelo/dinero"
import { FILA_CIERRE } from "../modelo/hoja"
import { COMUNIDADES } from "../modelo/textos"

export type SeriePerfil = "actual" | "comparado" | "diferencia"

export type Explicada =
  /** La lente de la hoja con la selección ya hecha. */
  | { readonly _tag: "Lente" }
  | {
      readonly _tag: "Perfil"
      readonly curva: Curva
      readonly punto: PuntoCurva
      readonly serie: SeriePerfil
    }
  | {
      readonly _tag: "Empresa"
      readonly empresa: CotizacionEmpresa
      readonly coste: bigint
    }
  | {
      /** El caso no se liquida con la norma de otro año, y por qué. */
      readonly _tag: "SinComparar"
      readonly anio: AnioFiscal
      readonly motivo: string
    }
  | {
      readonly _tag: "CasoComparado"
      readonly anio: AnioFiscal
      readonly ejercicio: AnioFiscal
      readonly cuota: bigint
      readonly cuotaComparada: bigint
      readonly cuotaComparadaOriginal: bigint
      readonly ingresos: bigint
      readonly deflactor: Deflactor | null
    }

const Seccion = (props: {
  readonly titulo: string
  readonly children: JSX.Element
}) => (
  <section class="l-seccion">
    <h3 class="titulo">{props.titulo}</h3>
    {props.children}
  </section>
)

const Cabecera = (props: {
  readonly id: string
  readonly nombre: string
  readonly cifra: string
  readonly euros: boolean
  readonly descripcion: string
}) => (
  <header class="l-cab">
    <h2 id={props.id} class="l-nombre">
      {props.nombre}
    </h2>
    <div class="l-cifra">
      {props.cifra}
      <Show when={props.euros}>
        <small>€</small>
      </Show>
    </div>
    <p class="l-exp">{props.descripcion}</p>
  </header>
)

const dato = (
  simbolo: string,
  etiqueta: string,
  valor: string | bigint,
  origen: "hecho" | "catalogo" = "hecho"
): Ficha =>
  typeof valor === "bigint"
    ? { k: "dato", simbolo, etiqueta, valor: "", centimos: valor, origen }
    : { k: "dato", simbolo, etiqueta, valor, centimos: null, origen }

const op = (s: string): Ficha => ({ k: "op", s })

const sinRedondear = (porCiento: Decimal) =>
  `Sin redondear, ${formatearExacto(porCiento.toDecimalPlaces(6))} %.`

/** IPC de diciembre de cada año del tramo, del mismo dato que usa el servicio. */
const TablaIpc = (props: { readonly d: Deflactor }) => (
  <table class="tabla-t">
    <caption class="oculto-visual">IPC de diciembre de cada año</caption>
    <tbody>
      <For each={props.d.tasas}>
        {(t) => (
          <tr>
            <td>
              IPC de diciembre de {t.anio}
              {IPC_PREVISTO.has(t.anio) ? " (previsión)" : ""}
            </td>
            <td>{formatearPorcentaje(t.tasa.mul(100))}</td>
          </tr>
        )}
      </For>
      <tr class="suma">
        <td>
          Factor de {props.d.desde} a {props.d.hasta}
        </td>
        <td>{props.d.factor.toFixed(12).replace(".", ",")}</td>
      </tr>
    </tbody>
  </table>
)

// ─── Un punto del perfil ────────────────────────────────────────────────────

const DesglosePerfil = (props: {
  readonly actual: Desglose
  readonly comparado: Desglose | null
  readonly ejercicio: AnioFiscal
  readonly anio: AnioFiscal | null
}) => {
  const filas = (d: Desglose) => [
    d.salario,
    d.cotizacionEmpresa,
    d.costeLaboral,
    d.cotizacionTrabajador,
    d.irpf,
    d.neto,
  ]
  const nombres = [
    "Salario bruto",
    "Cotización de la empresa",
    "Coste laboral",
    "Cotización del trabajador",
    "IRPF",
    "Neto",
  ]
  return (
    <table class="tabla-t g-tabla-desglose">
      <thead>
        <tr>
          <th scope="col">
            <span class="oculto-visual">Concepto</span>
          </th>
          <th scope="col">{props.ejercicio}</th>
          <Show when={props.comparado !== null && props.anio}>
            {(a) => (
              <th scope="col">
                {a()} en euros de {props.ejercicio}
              </th>
            )}
          </Show>
        </tr>
      </thead>
      <tbody>
        <For each={nombres}>
          {(nombre, i) => (
            <tr>
              <td>{nombre}</td>
              <td>{formatearEuros(filas(props.actual)[i()] ?? 0n)}</td>
              <Show when={props.comparado}>
                {(c) => <td>{formatearEuros(filas(c())[i()] ?? 0n)}</td>}
              </Show>
            </tr>
          )}
        </For>
      </tbody>
    </table>
  )
}

const NotaDiferencias = (props: {
  readonly anio: AnioFiscal
  readonly residencia: Residencia
}) => (
  <Show
    when={diferenciasConLaHoja(props.anio, props.residencia).join("; ") || null}
  >
    {(texto) => (
      <p class="l-nota">
        A diferencia de la hoja, la curva de {props.anio} {texto()}.
      </p>
    )}
  </Show>
)

const ExplicacionPerfil = (props: {
  readonly id: string
  readonly curva: Curva
  readonly punto: PuntoCurva
  readonly serie: SeriePerfil
}) => {
  const p = () => props.curva.peticion
  const anio = () => p().comparado
  const comunidad = () => COMUNIDADES[p().residencia]
  const actual = () => props.punto.actual
  const comparado = () => props.punto.comparado
  const salario = () => conEuro(formatearEuros(props.punto.salario))
  const d = () => {
    const a = anio()
    return a === null ? null : deflactor(a, p().ejercicio)
  }

  const cifra = () => {
    const c = comparado()
    switch (props.serie) {
      case "actual":
        return {
          nombre: `Tipo efectivo de ${p().ejercicio} con ${salario()}`,
          texto: formatearPorcentaje(tipoEfectivo(actual())),
          euros: false,
        }
      case "comparado":
        return {
          nombre: `Tipo efectivo con la norma de ${anio()} con ${salario()}`,
          texto:
            c === null ? "–" : formatearPorcentaje(tipoEfectivo(c.ajustado)),
          euros: false,
        }
      case "diferencia":
        return {
          nombre: `IRPF de ${p().ejercicio} frente a ${anio()} con ${salario()}`,
          texto: formatearEuros(diferenciaIrpf(props.punto) ?? 0n, {
            signo: "siempre",
          }),
          euros: true,
        }
    }
  }

  return (
    <>
      <Cabecera
        id={props.id}
        nombre={cifra().nombre}
        cifra={cifra().texto}
        euros={cifra().euros}
        descripcion={`Un asalariado sin hijos ni otras rentas en ${comunidad()}, con la cotización del trabajador como único gasto. Es la curva, no tu caso.`}
      />
      <Seccion titulo={`Tipo efectivo de ${p().ejercicio}`}>
        <Formula
          simbolo={`TIPO_${p().ejercicio}`}
          valor={formatearPorcentaje(tipoEfectivo(actual()))}
          valorComparado={null}
          fichas={[
            dato(`IRPF_${p().ejercicio}`, "IRPF del año", actual().irpf),
            op("÷"),
            dato("SALARIO", "Salario bruto", actual().salario),
          ]}
        />
        <p class="l-nota">{sinRedondear(tipoEfectivo(actual()))}</p>
        <Show
          when={
            actual().irpfExacto !== null &&
            !(actual().irpfExacto as Decimal).eq(
              new Decimal(actual().irpf.toString()).div(100)
            )
              ? actual().irpfExacto
              : null
          }
        >
          {(e) => (
            <p class="l-nota">
              El servicio redondea el IRPF total una vez: antes de redondear,{" "}
              {conEuro(formatearExacto(e()))}. La hoja redondea casilla a
              casilla, como el modelo 100, y puede diferir en algún céntimo.
            </p>
          )}
        </Show>
        <Show
          when={
            actual().irpfSinDeclarar !== null &&
            actual().irpfSinDeclarar! < actual().irpf
              ? actual().irpfSinDeclarar
              : null
          }
        >
          {(r) => (
            <p class="l-nota">
              Con un solo pagador y este salario no hay obligación de declarar
              (art. 96 LIRPF). Quien no declara se queda con lo retenido, que el
              art. 85.3 RIRPF limita: {conEuro(formatearEuros(r()))} en vez de
              la cuota anual.
            </p>
          )}
        </Show>
        <NotaDiferencias anio={p().ejercicio} residencia={p().residencia} />
      </Seccion>
      <Show when={comparado() !== null && anio() !== null ? comparado() : null}>
        {(c) => (
          <>
            <Seccion titulo={`Con la norma de ${anio()}`}>
              <Formula
                simbolo={`TIPO_${anio()}`}
                valor={formatearPorcentaje(tipoEfectivo(c().ajustado))}
                valorComparado={null}
                fichas={[
                  dato(
                    `IRPF_${anio()}`,
                    `IRPF con la norma de ${anio()}, en euros de ${p().ejercicio}`,
                    c().ajustado.irpf
                  ),
                  op("÷"),
                  dato("SALARIO", "Salario bruto", c().ajustado.salario),
                ]}
              />
              <p class="l-nota">
                El salario se lleva a euros de {anio()} dividiendo por el factor
                del IPC ({conEuro(formatearEuros(c().salarioNominal))}), se
                liquida con la norma de {anio()} y el IRPF vuelve a euros de{" "}
                {p().ejercicio} multiplicando por el mismo factor.
              </p>
              <Show when={d()}>{(dd) => <TablaIpc d={dd()} />}</Show>
              <NotaDiferencias anio={anio()!} residencia={p().residencia} />
            </Seccion>
            <Seccion titulo="Diferencia">
              <Formula
                simbolo="DIFERENCIA"
                valor={formatearEuros(diferenciaIrpf(props.punto) ?? 0n, {
                  signo: "siempre",
                })}
                valorComparado={null}
                fichas={[
                  dato(`IRPF_${p().ejercicio}`, "IRPF del año", actual().irpf),
                  op("−"),
                  dato(
                    `IRPF_${anio()}`,
                    `IRPF con la norma de ${anio()}`,
                    c().ajustado.irpf
                  ),
                ]}
              />
            </Seccion>
          </>
        )}
      </Show>
      <Seccion titulo="Desglose del perfil">
        <DesglosePerfil
          actual={actual()}
          comparado={comparado()?.ajustado ?? null}
          ejercicio={p().ejercicio}
          anio={anio()}
        />
      </Seccion>
    </>
  )
}

// ─── La cotización de la empresa ────────────────────────────────────────────

const ExplicacionEmpresa = (props: {
  readonly id: string
  readonly empresa: CotizacionEmpresa
  readonly coste: bigint
}) => {
  const tipo = (importe: Decimal) =>
    props.empresa.baseCotizacion.isZero()
      ? ""
      : formatearPorcentaje(importe.div(props.empresa.baseCotizacion).mul(100))
  const partes = () =>
    [
      {
        texto:
          "Contingencias comunes, desempleo, FOGASA, formación y accidentes de trabajo al 1,5 %",
        importe: props.empresa.ordinaria,
      },
      {
        texto: "Mecanismo de equidad intergeneracional",
        importe: props.empresa.mei,
      },
      {
        texto: "Cotización de solidaridad",
        importe: props.empresa.solidaridad,
      },
    ].filter((p) => !p.importe.isZero())
  return (
    <>
      <Cabecera
        id={props.id}
        nombre="Cotización de la empresa"
        cifra={formatearEuros(props.empresa.centimos)}
        euros
        descripcion="Lo que la empresa paga a la Seguridad Social por tu salario, además de él. No es IRPF ni pasa por tu declaración."
      />
      <Seccion titulo="Fórmula">
        <Formula
          simbolo="COSTE_LABORAL"
          valor={formatearEuros(props.coste)}
          valorComparado={null}
          fichas={[
            dato(
              "SALARIO",
              "Salario bruto",
              centimosDeDecimal(props.empresa.salario)
            ),
            op("+"),
            dato(
              "COTIZACION_EMPRESA",
              "Cotización de la empresa",
              props.empresa.centimos
            ),
          ]}
        />
      </Seccion>
      <Seccion titulo="Cuenta">
        <p class="l-nota">
          Tipos de la empresa sobre una base de cotización de{" "}
          {conEuro(formatearExacto(props.empresa.baseCotizacion))}, con la base
          máxima del año.
        </p>
        <table class="tabla-t">
          <tbody>
            <For each={partes()}>
              {(p) => (
                <tr>
                  <td>{p.texto}</td>
                  <td class="ley-n">{tipo(p.importe)}</td>
                  <td>{formatearExacto(p.importe)}</td>
                </tr>
              )}
            </For>
            <tr class="suma">
              <td>Cotización de la empresa</td>
              <td />
              <td>{formatearEuros(props.empresa.centimos)}</td>
            </tr>
          </tbody>
        </table>
      </Seccion>
      <Seccion titulo="Fuente">
        <Show
          when={props.empresa.fuente}
          fallback={
            <div class="ley ley--sin ley--tira">
              <div class="ley-pie">
                El repositorio no conserva sellada la orden de cotización de
                este año.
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
    </>
  )
}

// ─── Tu caso con la norma de otro año ───────────────────────────────────────

const ExplicacionCasoComparado = (props: {
  readonly id: string
  readonly e: Extract<Explicada, { _tag: "CasoComparado" }>
}) => {
  const estado = useContext(ContextoEstado)
  const filaCuota = () => estado.filas().find((f) => f.clave === FILA_CIERRE)
  const cuotaActual = (): Ficha => {
    const f = filaCuota()
    return f !== undefined && f.centimos === props.e.cuota
      ? { k: "fila", fila: f }
      : dato("CUOTA_RESULTANTE", "Cuota resultante", props.e.cuota)
  }
  const simboloComparado = () => `CUOTA_RESULTANTE_${props.e.anio}`
  const tipoComparado = () =>
    new Decimal(props.e.cuotaComparada.toString())
      .div(props.e.ingresos.toString())
      .mul(100)
  return (
    <>
      <Cabecera
        id={props.id}
        nombre={`Tu IRPF frente a la norma de ${props.e.anio}`}
        cifra={formatearEuros(props.e.cuota - props.e.cuotaComparada, {
          signo: "siempre",
        })}
        euros
        descripcion={`Tu caso entero liquidado con la norma de ${props.e.anio}, con tus importes en euros de aquel año y la cuota devuelta a euros de ${props.e.ejercicio}.`}
      />
      <Seccion titulo="Fórmula">
        <Formula
          simbolo="DIFERENCIA"
          valor={formatearEuros(props.e.cuota - props.e.cuotaComparada, {
            signo: "siempre",
          })}
          valorComparado={null}
          fichas={[
            cuotaActual(),
            op("−"),
            dato(
              simboloComparado(),
              `Cuota resultante con la norma de ${props.e.anio}, en euros de ${props.e.ejercicio}`,
              props.e.cuotaComparada
            ),
          ]}
        />
      </Seccion>
      <Show when={props.e.ingresos > 0n}>
        <Seccion titulo={`Tipo efectivo con la norma de ${props.e.anio}`}>
          <Formula
            simbolo={`TIPO_${props.e.anio}`}
            valor={formatearPorcentaje(tipoComparado())}
            valorComparado={null}
            fichas={[
              dato(
                simboloComparado(),
                "Cuota resultante comparada",
                props.e.cuotaComparada
              ),
              op("÷"),
              dato("INGRESOS", "Ingresos íntegros del caso", props.e.ingresos),
            ]}
          />
          <p class="l-nota">{sinRedondear(tipoComparado())}</p>
        </Seccion>
      </Show>
      <Show when={props.e.deflactor}>
        {(dd) => (
          <Seccion titulo="Euros de otro año">
            <p class="l-nota">
              La cuota con la norma de {props.e.anio} es{" "}
              {conEuro(formatearEuros(props.e.cuotaComparadaOriginal))} en euros
              de {props.e.anio}. Por el factor del IPC, en euros de{" "}
              {props.e.ejercicio}.
            </p>
            <TablaIpc d={dd()} />
          </Seccion>
        )}
      </Show>
    </>
  )
}

// ─── La hoja lateral ────────────────────────────────────────────────────────

export const Explicacion = (props: {
  readonly explicada: Explicada | null
  /** Contador que cambia con cada apertura: devuelve el foco a la hoja. */
  readonly apertura: number
  readonly cerrar: () => void
  readonly llevarSalario: (salario: bigint) => void
  readonly abrirComparacion: (anio: AnioFiscal) => void
  readonly puedeLlevarSalario: boolean
}) => {
  const estado = useContext(ContextoEstado)
  const id = "g-explicacion-titulo"
  let hoja: HTMLElement | undefined

  // Un memo: la hoja toma el foco con cada apertura, no cada vez que cambia
  // lo que explica (un efecto vuelve a aplicar aunque su cálculo dé lo mismo).
  const apertura = createMemo(() =>
    props.explicada === null ? null : props.apertura
  )
  createEffect(apertura, (abierta) => {
    if (abierta === null) return
    requestAnimationFrame(() => hoja?.focus({ preventScroll: true }))
  })

  return (
    <Show when={props.explicada}>
      {(e) => (
        <section
          ref={(el) => (hoja = el)}
          class="g-hoja"
          role="dialog"
          aria-modal="false"
          aria-labelledby={e()._tag === "Lente" ? undefined : id}
          aria-label={
            e()._tag === "Lente" ? "Procedencia de la cifra" : undefined
          }
          tabindex="-1"
          onKeyDown={(ev) => {
            // Escape cierra antes lo que esté abierto dentro: la hoja del BOE
            // o la explicación de un término.
            if (
              ev.key !== "Escape" ||
              estado.ui.boe !== null ||
              hoja?.querySelector('[aria-expanded="true"]') != null
            )
              return
            ev.stopPropagation()
            props.cerrar()
          }}
        >
          <button
            type="button"
            class="g-hoja-cerrar"
            aria-label="Cerrar"
            onClick={() => props.cerrar()}
          >
            <IconoCerrar />
          </button>
          <div class="g-hoja-cuerpo">
            <Switch>
              <Match when={e()._tag === "Lente"}>
                <Lente />
              </Match>
              <Match
                when={
                  e()._tag === "Perfil"
                    ? (e() as Extract<Explicada, { _tag: "Perfil" }>)
                    : null
                }
              >
                {(p) => (
                  <ExplicacionPerfil
                    id={id}
                    curva={p().curva}
                    punto={p().punto}
                    serie={p().serie}
                  />
                )}
              </Match>
              <Match
                when={
                  e()._tag === "Empresa"
                    ? (e() as Extract<Explicada, { _tag: "Empresa" }>)
                    : null
                }
              >
                {(p) => (
                  <ExplicacionEmpresa
                    id={id}
                    empresa={p().empresa}
                    coste={p().coste}
                  />
                )}
              </Match>
              <Match
                when={
                  e()._tag === "CasoComparado"
                    ? (e() as Extract<Explicada, { _tag: "CasoComparado" }>)
                    : null
                }
              >
                {(p) => <ExplicacionCasoComparado id={id} e={p()} />}
              </Match>
              <Match
                when={
                  e()._tag === "SinComparar"
                    ? (e() as Extract<Explicada, { _tag: "SinComparar" }>)
                    : null
                }
              >
                {(p) => (
                  <Cabecera
                    id={id}
                    nombre={`Sin comparar con la norma de ${p().anio}`}
                    cifra="–"
                    euros={false}
                    descripcion={p().motivo}
                  />
                )}
              </Match>
            </Switch>
          </div>
          <footer class="g-hoja-pie">
            <Switch>
              <Match
                when={
                  e()._tag === "Perfil"
                    ? (e() as Extract<Explicada, { _tag: "Perfil" }>)
                    : null
                }
              >
                {(p) => (
                  <Show
                    when={props.puedeLlevarSalario}
                    fallback={
                      <p class="l-nota">
                        Tu caso no tiene salario: la hoja no puede tomar este.
                      </p>
                    }
                  >
                    <button
                      type="button"
                      class="boton boton--primario"
                      onClick={() => props.llevarSalario(p().punto.salario)}
                    >
                      Llevar {conEuro(formatearEuros(p().punto.salario))} a la
                      hoja
                      <IconoDerecha />
                    </button>
                  </Show>
                )}
              </Match>
              <Match
                when={
                  e()._tag === "CasoComparado"
                    ? (e() as Extract<Explicada, { _tag: "CasoComparado" }>)
                    : null
                }
              >
                {(p) => (
                  <button
                    type="button"
                    class="boton boton--primario"
                    onClick={() => props.abrirComparacion(p().anio)}
                  >
                    Comparar con {p().anio} en la hoja
                    <IconoDerecha />
                  </button>
                )}
              </Match>
              <Match when={true}>
                <button
                  type="button"
                  class="boton boton--primario"
                  onClick={() => estado.acciones.cambiarVista("hoja")}
                >
                  Ver en la hoja
                  <IconoDerecha />
                </button>
              </Match>
            </Switch>
          </footer>
        </section>
      )}
    </Show>
  )
}
