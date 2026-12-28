/**
 * Un hecho editable en su sitio: botón giratorio (`spinbutton`) que se
 * arrastra, se mueve con las flechas (Mayúsculas multiplica por diez) o se
 * escribe. Intro abre la edición, Intro la confirma, Escape la descarta y
 * salir del campo la confirma. El campo de edición ocupa el mismo hueco: la
 * fila no se mueve. Con el dedo no se arrastra (el gesto es desplazar la
 * página): tocar elige la fila y otro toque abre el teclado numérico.
 */
import { Show, createSignal, onSettled, useContext } from "solid-js"

import { type Campo, esPrecarga, leerCampo } from "../modelo/caso"
import {
  conEuro,
  decimalDeCentimos,
  formatearEuros,
  leerImporte,
  textoEditable,
} from "../modelo/dinero"
import { ContextoEstado } from "../estado/estado"

/** Paso de cada hecho, en céntimos (o personas). */
const PASOS: Readonly<Record<Campo, bigint>> = {
  salario: 10_000n,
  cotizacion: 1_000n,
  retenciones: 1_000n,
  "actividad.ingresos": 10_000n,
  "actividad.gastos": 10_000n,
  "actividad.reta": 1_000n,
  "alquiler.ingresos": 5_000n,
  "alquiler.gastos": 5_000n,
  "ahorro.intereses": 1_000n,
  "ahorro.dividendos": 1_000n,
  plan: 10_000n,
  hijos: 1n,
}
const MAXIMO_EUROS = 100_000_000_00n
const MAXIMO_HIJOS = 6n
const PIXELES_POR_PASO = 3
const UMBRAL_ARRASTRE = 4

const acotar = (valor: bigint, maximo: bigint) =>
  valor < 0n ? 0n : valor > maximo ? maximo : valor
const alPaso = (valor: bigint, paso: bigint) =>
  ((valor + paso / 2n) / paso) * paso

interface Props {
  readonly campo: Campo
  /** Valor que enseña la liquidación vigente. */
  readonly valor: bigint
  readonly etiqueta: string
  readonly clase: string
  readonly enfocable: boolean
  /** Pulsación sin arrastre: devuelve `true` si ya la ha atendido quien la contiene. */
  readonly alPulsar?: () => boolean
}

export const Cifra = (props: Props) => {
  const estado = useContext(ContextoEstado)
  const [borrador, setBorrador] = createSignal<string | null>(null)
  const [arrastrando, setArrastrando] = createSignal(false)
  let giratorio: HTMLSpanElement | undefined
  let volverFoco = false
  let escrito = false
  let toque = false
  let inicio: {
    x: number
    valor: bigint
    movido: boolean
    enviado: bigint
  } | null = null

  const personas = () => props.campo === "hijos"
  const maximo = () => (personas() ? MAXIMO_HIJOS : MAXIMO_EUROS)
  const paso = () => PASOS[props.campo]
  /**
   * El valor del que parte cada cambio. Un hecho precargado no está escrito
   * en el caso: se parte de la cifra que enseña la liquidación. Uno escrito
   * parte del último valor pedido, aunque su liquidación aún no haya llegado.
   */
  const actual = () =>
    esPrecarga(estado.caso(), props.campo)
      ? props.valor
      : (leerCampo(estado.caso(), props.campo) ?? props.valor)
  const texto = () =>
    personas() ? props.valor.toString() : formatearEuros(props.valor)
  const textoAccesible = () =>
    personas() ? props.valor.toString() : conEuro(formatearEuros(props.valor))

  const escribir = (valor: bigint) => {
    const nuevo = acotar(valor, maximo())
    if (nuevo !== actual()) estado.acciones.cambiarCampo(props.campo, nuevo)
  }
  const mover = (pasos: bigint) =>
    escribir(alPaso(actual() + pasos * paso(), paso()))

  const editar = (inicial: string | null) => {
    escrito = inicial !== null
    setBorrador(
      inicial ?? (personas() ? actual().toString() : textoEditable(actual()))
    )
  }
  const terminar = (confirmar: boolean) => {
    const texto = borrador()
    if (texto === null) return
    volverFoco = true
    setBorrador(null)
    if (!confirmar) return
    const valor = personas()
      ? /^\d+$/.test(texto.trim())
        ? BigInt(texto.trim())
        : null
      : leerImporte(texto)
    if (valor !== null) escribir(valor)
  }

  /**
   * El ref del campo de edición: lo enfoca en cuanto está en la página. El
   * campo nace y muere con su rama; si se descarta antes, no queda nada
   * pendiente.
   */
  const enfocarAlMontar = () => {
    let campo: HTMLInputElement | undefined
    onSettled(() => {
      if (campo === undefined) return
      campo.focus({ preventScroll: true })
      if (escrito)
        campo.setSelectionRange(campo.value.length, campo.value.length)
      else campo.select()
    })
    return (el: HTMLInputElement) => {
      campo = el
    }
  }

  const tecla = (ev: KeyboardEvent) => {
    // Lo que se teclea antes de que el campo tenga el foco no se pierde.
    const enCurso = borrador()
    if (enCurso !== null) {
      if (/^[\d,.]$/.test(ev.key)) setBorrador(enCurso + ev.key)
      else if (ev.key === "Enter" || ev.key === "Escape")
        terminar(ev.key === "Enter")
      else return
      ev.preventDefault()
      ev.stopPropagation()
      return
    }
    const multiplicador = ev.shiftKey ? 10n : 1n
    switch (ev.key) {
      case "ArrowUp":
      case "ArrowRight":
        mover(multiplicador)
        break
      case "ArrowDown":
      case "ArrowLeft":
        mover(-multiplicador)
        break
      case "PageUp":
        mover(10n)
        break
      case "PageDown":
        mover(-10n)
        break
      case "Home":
        escribir(0n)
        break
      case "Enter":
        editar(null)
        break
      default:
        if (/^\d$/.test(ev.key) && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
          editar(ev.key)
          break
        }
        return
    }
    ev.preventDefault()
    ev.stopPropagation()
  }

  return (
    <Show
      when={borrador() !== null}
      fallback={
        <span
          ref={(el) => {
            giratorio = el
            if (volverFoco) {
              volverFoco = false
              requestAnimationFrame(() => el.focus({ preventScroll: true }))
            }
          }}
          class={[props.clase, { arrastrando: arrastrando() }]}
          role="spinbutton"
          tabindex={props.enfocable ? 0 : -1}
          aria-label={props.etiqueta}
          aria-valuenow={
            personas()
              ? props.valor.toString()
              : decimalDeCentimos(props.valor).toFixed(2)
          }
          aria-valuetext={textoAccesible()}
          aria-valuemin="0"
          aria-valuemax={personas() ? MAXIMO_HIJOS.toString() : undefined}
          onKeyDown={tecla}
          onPointerDown={(ev) => {
            toque = ev.pointerType === "touch"
            if (toque || ev.button !== 0) return
            ev.preventDefault()
            ev.stopPropagation()
            giratorio?.focus({ preventScroll: true })
            giratorio?.setPointerCapture(ev.pointerId)
            const valor = actual()
            inicio = { x: ev.clientX, valor, movido: false, enviado: valor }
          }}
          onPointerMove={(ev) => {
            if (inicio === null) return
            const dx = ev.clientX - inicio.x
            if (!inicio.movido && Math.abs(dx) < UMBRAL_ARRASTRE) return
            inicio.movido = true
            setArrastrando(true)
            const pasos =
              BigInt(Math.round(dx / PIXELES_POR_PASO)) *
              (ev.shiftKey ? 10n : 1n)
            const nuevo = acotar(
              alPaso(inicio.valor + pasos * paso(), paso()),
              maximo()
            )
            if (nuevo === inicio.enviado) return
            inicio.enviado = nuevo
            estado.acciones.cambiarCampo(props.campo, nuevo)
          }}
          onPointerUp={(ev) => {
            if (inicio === null) return
            const movido = inicio.movido
            inicio = null
            giratorio?.releasePointerCapture(ev.pointerId)
            setArrastrando(false)
            if (!movido && props.alPulsar?.() !== true) editar(null)
          }}
          onPointerCancel={() => {
            inicio = null
            setArrastrando(false)
          }}
          onClick={(ev) => {
            ev.stopPropagation()
            if (!toque) return
            toque = false
            if (props.alPulsar?.() !== true) editar(null)
          }}
        >
          {texto()}
        </span>
      }
    >
      <input
        ref={enfocarAlMontar()}
        class="edita"
        inputmode={personas() ? "numeric" : "decimal"}
        aria-label={props.etiqueta}
        value={borrador() ?? ""}
        onInput={(ev) => setBorrador(ev.currentTarget.value)}
        onKeyDown={(ev) => {
          ev.stopPropagation()
          if (ev.key === "Enter") terminar(true)
          if (ev.key === "Escape") terminar(false)
        }}
        onBlur={() => terminar(true)}
        onClick={(ev) => ev.stopPropagation()}
        onPointerDown={(ev) => ev.stopPropagation()}
      />
    </Show>
  )
}
