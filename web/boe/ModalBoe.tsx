/**
 * La hoja del BOE: de dónde sale una cita, con su facsímil y sus huellas.
 * Se abre con una cita (`origen|índice`, ver `modelo/citas.ts`) y todo lo
 * que enseña sale de `ReferenciaLegalBoe` y del manifiesto sellado: ninguna
 * cita, huella ni URL se escribe aquí.
 *
 * Una cita sellada trae su facsímil, que se descarga, se comprueba con
 * SHA-256 en el navegador y se pinta desde esos mismos bytes. Una cita sin
 * sellar enseña sólo su precepto y su enlace oficial, sin marca de
 * verificación.
 *
 * Cerrar, volver atrás o cambiar de cita a mitad de una comprobación la
 * interrumpe: la descarga se aborta y su resultado ya no se pinta.
 */
import "./boe.css"

import type { JSX } from "@solidjs/web"
import { Exit } from "effect"
import {
  For,
  Match,
  Show,
  Switch,
  createEffect,
  createMemo,
  createSignal,
  createUniqueId,
  useContext,
} from "solid-js"

import type { IdNodoProcedencia } from "@/lib/dominio/irpf/auditoria/grafo-procedencia"
import {
  type ConstanteDePasaje,
  type ReferenciaLegalBoe,
  type UbicacionDePasaje,
  constantesDePasajeLegal,
  obtenerDocumentoLegal,
  ubicacionDePasajeLegal,
} from "@/lib/procedencia/consulta-pura"

import { leerOrigenDeHipotesis } from "../modelo/auditoria"
import { ORIGEN_RETENCIONES, citasDeOrigen } from "../modelo/citas"
import { conEuro, formatearEuros } from "../modelo/dinero"
import { tramosDeNodo } from "../modelo/escala"
import {
  normaCortaDeCita,
  normaDeCita,
  preceptoDeCita,
  textoDelMotor,
} from "../modelo/textos"
import { ContextoEstado } from "../estado/estado"
import { aria } from "../componentes/aria"
import { CuentaDelMotor } from "../componentes/Cuenta"
import { Termino } from "../componentes/Glosario"
import {
  IconoBien,
  IconoCerrar,
  IconoFuera,
  IconoGira,
  IconoMal,
} from "../componentes/iconos"
import { urlDeFacsimil, urlDeOriginal } from "./facsimiles"
import { marcarCifras, pintarFragmentoXml } from "./papel"
import {
  type Comprobacion,
  FalloDeComprobacion,
  comprobarFichero,
  comprobarUrl,
  lanzar,
} from "./verificacion"

const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
]

/** «2025-12-31» o «20251231» → «31 de diciembre de 2025». */
const fechaLarga = (fecha: string): string => {
  const m = /^(\d{4})-?(\d{2})-?(\d{2})$/.exec(fecha)
  const mes = m === null ? undefined : MESES[Number(m[2]) - 1]
  return m === null || mes === undefined
    ? fecha
    : `${Number(m[3])} de ${mes} de ${m[1]}`
}

const ENFOCABLES =
  'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])'

interface Abierta {
  readonly clave: string
  readonly origen: string
  readonly indice: number
  readonly citas: ReadonlyArray<ReferenciaLegalBoe>
  readonly cita: ReferenciaLegalBoe
}

export const ModalBoe = () => {
  const estado = useContext(ContextoEstado)
  let hoja: HTMLElement | undefined
  let previo: Element | null = null

  // Un memo: el efecto de abrir y cerrar corre al abrirse o cerrarse la hoja,
  // no al pasar de una cita a otra (un efecto vuelve a aplicar aunque su
  // cálculo dé lo mismo).
  const abierta = createMemo(() => estado.ui.boe !== null)
  const actual = createMemo((): Abierta | null => {
    const clave = estado.ui.boe
    const l = estado.vigente()
    if (clave === null || l === null) return null
    const corte = clave.lastIndexOf("|")
    const origen = clave.slice(0, corte)
    const indice = Number(clave.slice(corte + 1))
    if (corte < 0 || !Number.isInteger(indice)) return null
    const citas = citasDeOrigen(
      origen,
      l.grafo,
      l.precargas,
      estado.auditoria()
    )
    const cita = citas[indice]
    return cita === undefined ? null : { clave, origen, indice, citas, cita }
  })
  // Mientras la hoja se desliza al cerrarse sigue enseñando la última cita.
  const mostrada = createMemo<Abierta | null>(
    (previa) => actual() ?? (abierta() ? null : (previa ?? null))
  )

  createEffect(abierta, (abre) => {
    if (abre) {
      previo = document.activeElement
      requestAnimationFrame(() => hoja?.focus())
      const tecla = (ev: KeyboardEvent) => {
        if (ev.key === "Escape") {
          ev.preventDefault()
          estado.acciones.cerrarBoe()
          return
        }
        if (ev.key !== "Tab" || hoja === undefined) return
        const foco = Array.from(
          hoja.querySelectorAll<HTMLElement>(ENFOCABLES)
        ).filter((el) => el.offsetParent !== null)
        const primero = foco[0]
        const ultimo = foco.at(-1)
        if (primero === undefined || ultimo === undefined) return
        const activo = document.activeElement
        if (ev.shiftKey && (activo === primero || activo === hoja)) {
          ev.preventDefault()
          ultimo.focus()
        } else if (!ev.shiftKey && activo === ultimo) {
          ev.preventDefault()
          primero.focus()
        } else if (!hoja.contains(activo)) {
          ev.preventDefault()
          primero.focus()
        }
      }
      document.addEventListener("keydown", tecla)
      return () => document.removeEventListener("keydown", tecla)
    }
    if (previo instanceof HTMLElement && previo.isConnected) previo.focus()
    previo = null
    return undefined
  })

  return (
    <>
      <div
        class={["velo", { abierto: abierta() }]}
        onClick={() => estado.acciones.cerrarBoe()}
      />
      <aside
        ref={(el) => (hoja = el)}
        class={["boe", { abierto: abierta() }]}
        role="dialog"
        aria-modal="true"
        aria-label="Procedencia en el BOE"
        aria-hidden={aria(!abierta())}
        inert={!abierta()}
        tabindex="-1"
      >
        <button
          type="button"
          class="boe-cerrar"
          aria-label="Cerrar"
          onClick={() => estado.acciones.cerrarBoe()}
        >
          <IconoCerrar />
        </button>
        <Show when={mostrada()} keyed>
          {(a) => <Contenido abierta={a} activa={abierta()} />}
        </Show>
      </aside>
    </>
  )
}

// ─── La hoja ────────────────────────────────────────────────────────────────

/** El nodo del que sale la cita: el de la hipótesis, si la cita es de una. */
const nodoDeOrigen = (origen: string) =>
  (leerOrigenDeHipotesis(origen)?.nodo ?? origen) as IdNodoProcedencia

const Contenido = (props: {
  readonly abierta: Abierta
  readonly activa: boolean
}) => {
  const estado = useContext(ContextoEstado)
  // El estado del facsímil vive con la cita: cambiar de cita lo descarta.
  const [facsimil, setFacsimil] = createSignal<EstadoComprobacion>({
    _tag: "Comprobando",
  })
  const cita = () => props.abierta.cita
  const sellada = () => cita().idPasaje !== null && cita().facsimil !== null
  const constantes = createMemo(() => {
    const id = cita().idPasaje
    return id === null ? [] : constantesDePasajeLegal(id)
  })
  const literales = createMemo(() => [
    ...new Set(constantes().map((c) => c.literal)),
  ])
  const ubicacion = createMemo(() => {
    const id = cita().idPasaje
    return id === null ? null : ubicacionDePasajeLegal(id)
  })
  const regla = createMemo(() => {
    const l = estado.vigente()
    if (l === null || props.abierta.origen === ORIGEN_RETENCIONES) return null
    return (
      tramosDeNodo(l.liquidacion, nodoDeOrigen(props.abierta.origen))?.regla ??
      null
    )
  })
  /** El pasaje XML con su estructura (párrafos y tablas), de los bytes ya comprobados. */
  const literalXml = createMemo(() => {
    const f = facsimil()
    const u = ubicacion()
    if (f._tag !== "Comprobada" || !f.comprobacion.coincide) return null
    if (u?.tipo !== "fragmento-xml") return null
    const pasaje = f.contenido.slice(u.inicio, u.fin)
    return pintarFragmentoXml(
      pasaje,
      { inicio: 0, fin: pasaje.byteLength },
      literales()
    )
  })
  return (
    <>
      <div class="boe-col boe-izq">
        <div class="boe-cab">
          <Cifra origen={props.abierta.origen} />
        </div>
        <div class="boe-otras">
          <h3 class="titulo boe-apoya">Se apoya en</h3>
          <ul class="huella">
            <For each={props.abierta.citas}>
              {(c, i) => (
                <li>
                  <button
                    type="button"
                    aria-current={aria(i() === props.abierta.indice)}
                    onClick={() => {
                      if (i() !== props.abierta.indice)
                        estado.acciones.abrirBoe(props.abierta.origen, i())
                    }}
                  >
                    <b>{preceptoDeCita(c)}</b>
                    <small>{normaCortaDeCita(c)}</small>
                  </button>
                </li>
              )}
            </For>
          </ul>
        </div>
      </div>
      <div class="boe-col boe-centro">
        <Show
          when={sellada() ? cita().facsimil : null}
          fallback={<PapelSinSellar cita={cita()} />}
        >
          {(f) => (
            <Facsimil
              estado={facsimil()}
              alCambiar={setFacsimil}
              fichero={f().fichero}
              sha256={f().sha256}
              tipo={f().tipo}
              ubicacion={ubicacion()}
              literales={literales()}
              activa={props.activa}
            />
          )}
        </Show>
      </div>
      <div class="boe-col boe-der">
        <div class="boe-norma">{normaCortaDeCita(cita())}</div>
        <h2 class="boe-tit">{preceptoDeCita(cita())}</h2>
        <Vigencia cita={cita()} />
        <Show
          when={
            normaDeCita(cita()) !== normaCortaDeCita(cita())
              ? normaDeCita(cita())
              : null
          }
        >
          {(titulo) => (
            <details class="boe-titulo">
              <summary>Título oficial de la norma</summary>
              <p>{titulo()}</p>
            </details>
          )}
        </Show>
        <Show when={sellada() ? cita().literal : null}>
          {(literal) => (
            <figure class="ley boe-literal">
              <Show
                when={literalXml()}
                fallback={
                  <blockquote cite={cita().urlOficial} lang="es">
                    «
                    <For each={marcarCifras(literal(), literales())}>
                      {(t) => (t.marca ? <mark>{t.texto}</mark> : t.texto)}
                    </For>
                    »
                  </blockquote>
                }
              >
                {(papel) => (
                  <blockquote
                    class="boe-literal-xml"
                    cite={cita().urlOficial}
                    lang="es"
                  >
                    {papel()}
                  </blockquote>
                )}
              </Show>
            </figure>
          )}
        </Show>
        <Show when={sellada() || regla() !== null}>
          <h3 class="titulo">Verificación</h3>
          <div class="verif">
            <Show when={sellada() ? cita().facsimil : null}>
              {(f) => (
                <EstadoFacsimil sha256={f().sha256} estado={facsimil()} />
              )}
            </Show>
            <Show when={sellada() ? cita().sha256Documento : null}>
              {(sha) => <Original sha256={sha()} activa={props.activa} />}
            </Show>
            <Show when={regla()}>{(id) => <ReglaDelMotor id={id()} />}</Show>
          </div>
        </Show>
        <Show when={!sellada()}>
          <p class="l-nota boe-sin-sello">
            Esta cita no tiene pasaje sellado en el repositorio: el texto
            oficial está en boe.es.
          </p>
        </Show>
        <Show when={constantes().length > 0}>
          <Cifras constantes={constantes()} origen={props.abierta.origen} />
        </Show>
        <div class="boe-acc">
          <a
            class="boton"
            href={cita().urlOficial}
            target="_blank"
            rel="noopener noreferrer"
          >
            Abrir en boe.es
            <IconoFuera />
          </a>
        </div>
      </div>
    </>
  )
}

// ─── La cifra de la que sale la cita ────────────────────────────────────────

const Cifra = (props: { readonly origen: string }) => {
  const estado = useContext(ContextoEstado)
  const datos = createMemo(() => {
    const l = estado.vigente()
    if (l === null) return null
    if (props.origen === ORIGEN_RETENCIONES) {
      const r = l.precargas.retencion
      return r?._tag === "Simulada"
        ? {
            ojo: null,
            nombre: "Retenciones del trabajo simuladas",
            centimos: r.centimos,
            cuenta: null,
          }
        : null
    }
    const hipotesis = leerOrigenDeHipotesis(props.origen)
    const id = nodoDeOrigen(props.origen)
    const nodo = l.grafo.porId[id]
    if (nodo === undefined) return null
    return {
      ojo: hipotesis === null ? null : "Hipótesis de la auditoría sobre",
      nombre:
        estado.indices()?.porNodo.get(id)?.etiqueta ??
        textoDelMotor(nodo.etiqueta),
      centimos: nodo.cifra.centimos,
      cuenta: {
        formula: nodo.cifra.formula,
        tramos: tramosDeNodo(l.liquidacion, id),
      },
    }
  })
  return (
    <Show when={datos()}>
      {(d) => (
        <>
          <Show when={d().ojo}>
            {(ojo) => <div class="diag-ojo boe-ojo">{ojo()}</div>}
          </Show>
          <div class="l-nombre">{d().nombre}</div>
          <div class="boe-cifra">{conEuro(formatearEuros(d().centimos))}</div>
          <Show when={d().cuenta}>
            {(cuenta) => (
              <CuentaDelMotor
                class="boe-cuenta"
                formula={cuenta().formula}
                tramos={cuenta().tramos}
              />
            )}
          </Show>
        </>
      )}
    </Show>
  )
}

const Vigencia = (props: { readonly cita: ReferenciaLegalBoe }) => (
  <p class="boe-vigencia">
    En vigor desde el {fechaLarga(props.cita.vigencia.desde)}
    <Show when={props.cita.vigencia.hasta}>
      {(hasta) => <> hasta el {fechaLarga(hasta())}</>}
    </Show>
    <Show when={props.cita.vigencia.vigenteEn}>
      {(en) => <>, en su redacción vigente el {fechaLarga(en())}</>}
    </Show>
    .
  </p>
)

// ─── El facsímil, comprobado y pintado desde los mismos bytes ───────────────

type EstadoComprobacion =
  | { readonly _tag: "Comprobando" }
  | {
      readonly _tag: "Comprobada"
      readonly comprobacion: Comprobacion
      readonly contenido: ArrayBuffer
    }
  | { readonly _tag: "Fallida"; readonly detalle: string }

const detalleDeFallo = (salida: Exit.Exit<unknown, FalloDeComprobacion>) =>
  Exit.isFailure(salida)
    ? salida.cause.reasons
        .map((r) =>
          r._tag === "Fail" && r.error instanceof FalloDeComprobacion
            ? r.error.detalle
            : String(r)
        )
        .join(", ")
    : ""

const Facsimil = (props: {
  readonly estado: EstadoComprobacion
  readonly alCambiar: (e: EstadoComprobacion) => void
  readonly fichero: string
  readonly sha256: string
  readonly tipo: "recorte-pdf" | "fragmento-xml"
  readonly ubicacion: UbicacionDePasaje | null
  readonly literales: ReadonlyArray<string>
  readonly activa: boolean
}) => {
  createEffect(
    () =>
      props.activa ? { fichero: props.fichero, sha256: props.sha256 } : null,
    (facsimil) => {
      if (facsimil === null) return undefined
      const url = urlDeFacsimil(facsimil.fichero)
      if (url === null) {
        props.alCambiar({
          _tag: "Fallida",
          detalle: "el facsímil no viaja con este sitio",
        })
        return undefined
      }
      props.alCambiar({ _tag: "Comprobando" })
      return lanzar(comprobarUrl(url, facsimil.sha256), (salida) =>
        props.alCambiar(
          Exit.isSuccess(salida)
            ? {
                _tag: "Comprobada",
                comprobacion: salida.value,
                contenido: salida.value.contenido,
              }
            : { _tag: "Fallida", detalle: detalleDeFallo(salida) }
        )
      )
    }
  )
  const e = () => props.estado
  const bytesVerificados = () => {
    const x = e()
    return x._tag === "Comprobada" && x.comprobacion.coincide
      ? x.contenido
      : null
  }
  return (
    <>
      <Switch>
        <Match when={bytesVerificados()}>
          {(bytes) =>
            props.tipo === "recorte-pdf" ? (
              <Recorte bytes={bytes()} ubicacion={props.ubicacion} />
            ) : (
              <PapelXml
                bytes={bytes()}
                ubicacion={props.ubicacion}
                literales={props.literales}
              />
            )
          }
        </Match>
        <Match when={e()._tag === "Comprobando"}>
          <div class="boe-pag boe-pag--espera" aria-hidden="true" />
        </Match>
        <Match when={true}>
          <div class="boe-pag boe-pag--texto boe-pag--fallo">
            <p>
              El facsímil no se enseña: no se pudo comprobar que sea el sellado.
            </p>
          </div>
        </Match>
      </Switch>
      <p class="boe-leyenda">
        <Leyenda ubicacion={props.ubicacion} />
      </p>
    </>
  )
}

const Leyenda = (props: { readonly ubicacion: UbicacionDePasaje | null }) => (
  <Switch>
    <Match
      when={
        props.ubicacion?.tipo === "recorte-pdf"
          ? props.ubicacion.paginaImpresa
          : null
      }
    >
      {(pagina) => <>Facsímil del PDF oficial, página {pagina()}</>}
    </Match>
    <Match
      when={
        props.ubicacion?.tipo === "fragmento-xml"
          ? props.ubicacion.version
          : null
      }
    >
      {(version) => (
        <>
          Texto consolidado del BOE, {version().idNorma}, versión en vigor desde
          el {fechaLarga(version().fechaVigencia)}
        </>
      )}
    </Match>
  </Switch>
)

const Recorte = (props: {
  readonly bytes: ArrayBuffer
  readonly ubicacion: UbicacionDePasaje | null
}) => {
  const [src, setSrc] = createSignal<string | null>(null)
  createEffect(
    () => props.bytes,
    (bytes) => {
      const url = URL.createObjectURL(new Blob([bytes], { type: "image/png" }))
      setSrc(url)
      return () => URL.revokeObjectURL(url)
    }
  )
  const caja = () => {
    const u = props.ubicacion
    if (u?.tipo !== "recorte-pdf") return null
    const ancho = u.encuadre.x1 - u.encuadre.x0
    const alto = u.encuadre.y1 - u.encuadre.y0
    if (ancho <= 0 || alto <= 0) return null
    return {
      left: `${((u.caja.x0 - u.encuadre.x0) / ancho) * 100}%`,
      top: `${((u.caja.y0 - u.encuadre.y0) / alto) * 100}%`,
      width: `${((u.caja.x1 - u.caja.x0) / ancho) * 100}%`,
      height: `${((u.caja.y1 - u.caja.y0) / alto) * 100}%`,
    }
  }
  return (
    <div class="boe-pag">
      <Show when={src()}>
        {(s) => (
          <img
            src={s()}
            alt="Recorte del PDF oficial del BOE con el pasaje citado"
          />
        )}
      </Show>
      <Show when={caja()}>
        {(c) => <span class="m usa" style={c()} aria-hidden="true" />}
      </Show>
    </div>
  )
}

const PapelXml = (props: {
  readonly bytes: ArrayBuffer
  readonly ubicacion: UbicacionDePasaje | null
  readonly literales: ReadonlyArray<string>
}) => {
  const papel = createMemo(() => {
    const u = props.ubicacion
    return pintarFragmentoXml(
      props.bytes,
      u?.tipo === "fragmento-xml" ? { inicio: u.inicio, fin: u.fin } : null,
      props.literales
    )
  })
  return (
    <Show
      when={papel()}
      fallback={
        <div class="boe-pag boe-pag--texto boe-pag--fallo">
          <p>El fragmento sellado no se puede leer como texto legal.</p>
        </div>
      }
    >
      {(p) => (
        <div class="boe-pag boe-pag--texto" lang="es">
          {p()}
        </div>
      )}
    </Show>
  )
}

const PapelSinSellar = (props: { readonly cita: ReferenciaLegalBoe }) => (
  <>
    <div class="boe-pag boe-pag--texto" lang="es">
      <h4>
        {normaDeCita(props.cita)}, {preceptoDeCita(props.cita)}
      </h4>
      <Show when={props.cita.literal}>{(l) => <p>{l()}</p>}</Show>
    </div>
    <p class="boe-leyenda">
      {props.cita.literal === null
        ? "Sin facsímil sellado"
        : "Texto que cita el motor, sin facsímil sellado"}
    </p>
  </>
)

// ─── Verificación ───────────────────────────────────────────────────────────

/**
 * El identificador de la escala en el catálogo del motor: no se lee, se
 * copia para buscarlo en el catálogo o citarlo en una revisión.
 */
const ReglaDelMotor = (props: { readonly id: string }) => {
  const [copiada, setCopiada] = createSignal(false)
  const copiar = () => {
    navigator.clipboard.writeText(props.id).then(
      () => setCopiada(true),
      () => setCopiada(false)
    )
  }
  return (
    <details class="verif-regla">
      <summary>Regla del motor</summary>
      <p>
        La escala del catálogo normativo con la que el motor hace esta cuenta:
        la norma, el artículo y la redacción de la que salen sus tramos.
      </p>
      <code class="regla-id">{props.id}</code>
      <button type="button" class="boton boton--fino" onClick={copiar}>
        {copiada() ? "Copiado" : "Copiar el identificador"}
      </button>
    </details>
  )
}

const Huella = (props: { readonly hex: string }) => (
  <code class="huella-hex">
    {props.hex.slice(0, 32)}
    <wbr />
    {props.hex.slice(32)}
  </code>
)

const Fila = (props: {
  readonly id?: string
  readonly estado: "espera" | "bien" | "mal" | "gira"
  readonly titulo: JSX.Element
  readonly children: JSX.Element
}) => (
  <div class="verif-f" id={props.id}>
    <span class={["ic", props.estado]} aria-hidden="true">
      <Switch>
        <Match when={props.estado === "bien"}>
          <IconoBien />
        </Match>
        <Match when={props.estado === "mal"}>
          <IconoMal />
        </Match>
        <Match when={props.estado === "gira"}>
          <IconoGira />
        </Match>
      </Switch>
    </span>
    <b>{props.titulo}</b>
    <span>{props.children}</span>
  </div>
)

const EstadoFacsimil = (props: {
  readonly sha256: string
  readonly estado: EstadoComprobacion
}) => {
  const e = () => props.estado
  return (
    <Fila
      estado={
        e()._tag === "Comprobando"
          ? "gira"
          : e()._tag === "Comprobada" &&
              (e() as { comprobacion: Comprobacion }).comprobacion.coincide
            ? "bien"
            : "mal"
      }
      titulo="Facsímil del pasaje"
    >
      <Termino clave="huella" clase="huella-t">
        Huella sellada
      </Termino>
      <Huella hex={props.sha256} />
      <small aria-live="polite">
        <ResultadoDe estado={e()} />
      </small>
    </Fila>
  )
}

const ResultadoDe = (props: { readonly estado: EstadoComprobacion }) => (
  <Switch>
    <Match when={props.estado._tag === "Comprobando"}>
      Calculando la huella en tu navegador
    </Match>
    <Match
      when={
        props.estado._tag === "Comprobada" ? props.estado.comprobacion : null
      }
    >
      {(c) =>
        c().coincide ? (
          <>Calculada ahora en tu navegador: coincide</>
        ) : (
          <>
            Calculada ahora en tu navegador: no coincide, da{" "}
            <Huella hex={c().calculada} />
          </>
        )
      }
    </Match>
    <Match when={props.estado._tag === "Fallida" ? props.estado : null}>
      {(f) => <>No se pudo comprobar: {f().detalle}</>}
    </Match>
  </Switch>
)

/** El documento original: espejo opcional y fichero propio, nunca en el sitio. */
const Original = (props: {
  readonly sha256: string
  readonly activa: boolean
}) => {
  const id = createUniqueId()
  const documento = createMemo(() => obtenerDocumentoLegal(props.sha256))
  const [delEspejo, setDelEspejo] = createSignal<EstadoComprobacion | null>(
    null
  )
  const [propio, setPropio] = createSignal<
    | { readonly _tag: "Comprobando"; readonly nombre: string }
    | {
        readonly _tag: "Comprobado"
        readonly nombre: string
        readonly comprobacion: Comprobacion
      }
    | {
        readonly _tag: "Fallido"
        readonly nombre: string
        readonly detalle: string
      }
    | null
  >(null)
  let cancelarPropio: (() => void) | null = null
  let selector: HTMLInputElement | undefined

  createEffect(
    () => (props.activa ? props.sha256 : null),
    (sha256) => {
      if (sha256 === null) {
        cancelarPropio?.()
        cancelarPropio = null
        return undefined
      }
      const espejo = urlDeOriginal(sha256)
      if (espejo === null) return undefined
      setDelEspejo({ _tag: "Comprobando" })
      return lanzar(comprobarUrl(espejo, sha256), (salida) =>
        setDelEspejo(
          Exit.isSuccess(salida)
            ? {
                _tag: "Comprobada",
                comprobacion: salida.value,
                contenido: salida.value.contenido,
              }
            : { _tag: "Fallida", detalle: detalleDeFallo(salida) }
        )
      )
    }
  )

  const comprobarPropio = (fichero: File) => {
    cancelarPropio?.()
    setPropio({ _tag: "Comprobando", nombre: fichero.name })
    cancelarPropio = lanzar(
      comprobarFichero(fichero, props.sha256),
      (salida) => {
        cancelarPropio = null
        setPropio(
          Exit.isSuccess(salida)
            ? {
                _tag: "Comprobado",
                nombre: fichero.name,
                comprobacion: salida.value,
              }
            : {
                _tag: "Fallido",
                nombre: fichero.name,
                detalle: detalleDeFallo(salida),
              }
        )
      }
    )
  }

  const estadoFila = (): "espera" | "bien" | "mal" | "gira" => {
    const p = propio()
    const m = delEspejo()
    if (p?._tag === "Comprobando" || m?._tag === "Comprobando") return "gira"
    if (p?._tag === "Comprobado")
      return p.comprobacion.coincide ? "bien" : "mal"
    if (m?._tag === "Comprobada")
      return m.comprobacion.coincide ? "bien" : "mal"
    if (p?._tag === "Fallido" || m?._tag === "Fallida") return "mal"
    return "espera"
  }

  return (
    <Fila
      estado={estadoFila()}
      titulo={<>Documento {documento()?.idOficial ?? "original"}</>}
    >
      <Termino clave="huella" clase="huella-t">
        Huella sellada
      </Termino>
      <Huella hex={props.sha256} />
      <small aria-live="polite">
        <Switch
          fallback={
            <>
              El original
              {documento() === null
                ? ""
                : `, ${documento()!.formato.toUpperCase()} de ${documento()!.bytes.toLocaleString("es-ES")} bytes,`}{" "}
              no viaja con el sitio.
            </>
          }
        >
          <Match when={propio()}>
            {(p) => (
              <Switch>
                <Match when={p()._tag === "Comprobando"}>
                  Calculando la huella de {p().nombre}
                </Match>
                <Match
                  when={
                    p()._tag === "Comprobado"
                      ? (p() as { comprobacion: Comprobacion }).comprobacion
                      : null
                  }
                >
                  {(c) =>
                    c().coincide ? (
                      <>{p().nombre} es el original sellado</>
                    ) : (
                      <>
                        {p().nombre} no es el original sellado: su huella es{" "}
                        <Huella hex={c().calculada} />
                      </>
                    )
                  }
                </Match>
                <Match when={p()._tag === "Fallido"}>
                  No se pudo leer {p().nombre}
                </Match>
              </Switch>
            )}
          </Match>
          <Match when={delEspejo()}>
            {(m) => (
              <Switch>
                <Match when={m()._tag === "Comprobando"}>
                  Descargando el original del espejo
                </Match>
                <Match when={m()._tag === "Comprobada"}>
                  <ResultadoDe estado={m()} />
                </Match>
                <Match when={m()._tag === "Fallida"}>
                  El espejo no lo sirve: <ResultadoDe estado={m()} />
                </Match>
              </Switch>
            )}
          </Match>
        </Switch>
      </small>
      <input
        ref={(el) => (selector = el)}
        id={`${id}-fichero`}
        type="file"
        class="oculto"
        onChange={(ev) => {
          const elegido = ev.currentTarget.files?.[0]
          ev.currentTarget.value = ""
          if (elegido !== undefined) comprobarPropio(elegido)
        }}
      />
      <button
        type="button"
        class="boton boton--fino"
        onClick={() => selector?.click()}
      >
        Comprobar un fichero descargado de boe.es
      </button>
    </Fila>
  )
}

// ─── Las cifras del pasaje ──────────────────────────────────────────────────

/** Céntimos de un valor del manifiesto en euros («1500», «2112.75»). */
const centimosDeValor = (valor: string): bigint | null => {
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(valor)
  return m === null
    ? null
    : BigInt(m[1]!) * 100n + BigInt((m[2] ?? "").padEnd(2, "0"))
}

const Cifras = (props: {
  readonly constantes: ReadonlyArray<ConstanteDePasaje>
  readonly origen: string
}) => {
  const estado = useContext(ContextoEstado)
  const entradas = createMemo(() => {
    const l = estado.vigente()
    const hipotesis = leerOrigenDeHipotesis(props.origen)
    const id = (hipotesis?.nodo ?? props.origen) as IdNodoProcedencia
    return (l?.grafo.porId[id]?.cifra.entradas ?? []).filter(
      (e) => e.origen === "catalogo" && e.centimos !== null
    )
  })
  const filas = createMemo(() => {
    const vistas = new Set<string>()
    return props.constantes.flatMap((c) => {
      const clave = `${c.literal}|${c.linea}`
      if (vistas.has(clave)) return []
      vistas.add(clave)
      const centimos = centimosDeValor(c.valor)
      const usada =
        centimos === null
          ? null
          : (entradas().find((e) => e.centimos === centimos) ?? null)
      return [{ constante: c, usada }]
    })
  })
  return (
    <>
      <h3 class="titulo boe-cifras-tit">En el BOE y en tu cálculo</h3>
      <table class="cifras">
        <tbody>
          <For each={filas()}>
            {(f) => (
              <tr class={{ sin: f.usada === null }}>
                <td class="b">{f.constante.literal}</td>
                <td>
                  {f.usada === null
                    ? textoDelMotor(f.constante.linea)
                    : textoDelMotor(f.usada.etiqueta)}
                </td>
                <td>
                  {f.usada === null || f.usada.centimos === null
                    ? "–"
                    : formatearEuros(f.usada.centimos)}
                </td>
              </tr>
            )}
          </For>
        </tbody>
      </table>
    </>
  )
}
