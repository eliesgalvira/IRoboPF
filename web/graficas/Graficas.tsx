/**
 * La vista de gráficas: el tipo efectivo según el salario, del coste laboral
 * al neto y la base en cada escala. Las cifras del caso salen de la
 * liquidación de la hoja; la curva, del servicio de progresividad en frío.
 * Toda cifra abre su procedencia en una hoja lateral.
 */
import "./graficas.css"

import { Exit } from "effect"
import { Show, createMemo, createSignal, useContext } from "solid-js"

import type { AnioFiscal } from "@/lib/dominio/normativa/anio-fiscal"

import { DetalleMotivo } from "../componentes/Hoja"
import { ContextoEstado } from "../estado/estado"
import { type Caso, ejercicioDe, residenciaDe, salarioDe } from "../modelo/caso"
import { comparar } from "../modelo/comparar"
import {
  type EstadoCurva,
  type PeticionCurva,
  anioComparado,
  calcularCurva,
  clavePeticion,
  perfilEn,
  rangoPara,
} from "../modelo/curva"
import { FILA_CIERRE } from "../modelo/hoja"
import { tituloMotivo } from "../modelo/textos"
import { CosteLaboral } from "./CosteLaboral"
import {
  type ComparacionDelCaso,
  ContextoGraficas,
  type DatosCaso,
  type Graficas as G,
} from "./contexto"
import { enCache } from "./enCache"
import { Escalas } from "./Escalas"
import { type Explicada, Explicacion } from "./Explicacion"
import { TipoEfectivo } from "./TipoEfectivo"

// Cachés de la pestaña: volver a la vista o a un caso ya visto no recalcula.
const curvas = new Map<string, EstadoCurva>()
const perfiles = new Map<string, EstadoCurva>()
const comparaciones = new Map<string, ComparacionDelCaso>()

const idsDeCaso = new WeakMap<Caso, number>()
let siguienteId = 0
const idDeCaso = (caso: Caso) => {
  const id = idsDeCaso.get(caso)
  if (id !== undefined) return id
  idsDeCaso.set(caso, ++siguienteId)
  return siguienteId
}

export const Graficas = () => {
  const estado = useContext(ContextoEstado)
  const [explicada, setExplicada] = createSignal<Explicada | null>(null)
  const [apertura, setApertura] = createSignal(0)
  let origen: HTMLElement | null = null

  const datos = createMemo((): DatosCaso | null => {
    const l = estado.vigente()
    if (l === null) return null
    const d = estado.derivadas()
    const efectivo = d?.efectivo ?? null
    const ejercicio = ejercicioDe(l.caso)
    const cmp = estado.ui.cmp
    return {
      l,
      ejercicio,
      residencia: residenciaDe(l.caso),
      salario: salarioDe(l.casoEfectivo),
      ingresos:
        efectivo?._tag === "Calculada"
          ? efectivo.ingresos.reduce((s, p) => s + p.centimos, 0n)
          : null,
      efectivo,
      neto: d?.neto ?? null,
      comparado: anioComparado(
        ejercicio,
        cmp?._tag === "Ejercicio" ? cmp.anio : null
      ),
    }
  })

  const curva = enCache(
    curvas,
    6,
    () => {
      const d = datos()
      if (d === null) return null
      const peticion: PeticionCurva = {
        residencia: d.residencia,
        ejercicio: d.ejercicio,
        comparado: d.comparado,
        rango: rangoPara(d.ingresos),
      }
      return { clave: clavePeticion(peticion), entrada: peticion }
    },
    (peticion: PeticionCurva, senal) =>
      estado.motor.runtime
        .runPromiseExit(calcularCurva(peticion), { signal: senal })
        .then((salida) => (Exit.isSuccess(salida) ? salida.value : null))
  )

  const perfilCaso = enCache(
    perfiles,
    24,
    () => {
      const d = datos()
      if (d === null || d.ingresos === null || d.ingresos <= 0n) return null
      const peticion: PeticionCurva = {
        residencia: d.residencia,
        ejercicio: d.ejercicio,
        comparado: d.comparado,
        rango: { minimo: d.ingresos, maximo: d.ingresos, paso: 100n },
      }
      return { clave: clavePeticion(peticion), entrada: peticion }
    },
    (peticion, senal) =>
      estado.motor.runtime
        .runPromiseExit(perfilEn(peticion, peticion.rango.minimo), {
          signal: senal,
        })
        .then((salida) => (Exit.isSuccess(salida) ? salida.value : null))
  )

  const comparacionCaso = enCache(
    comparaciones,
    8,
    () => {
      const d = datos()
      if (d === null || d.comparado === null) return null
      return {
        clave: `${idDeCaso(d.l.caso)}|${d.comparado}`,
        entrada: { caso: d.l.caso, anio: d.comparado },
      }
    },
    ({ caso, anio }: { caso: Caso; anio: AnioFiscal }, senal) =>
      estado.motor.runtime
        .runPromiseExit(comparar(caso, { _tag: "Ejercicio", anio }), {
          signal: senal,
        })
        .then((salida) =>
          Exit.isSuccess(salida) ? { caso, comparacion: salida.value } : null
        )
  )

  const abrir = (e: Explicada, desde: HTMLElement | null) => {
    if (desde !== null) origen = desde
    setExplicada(e)
    if (desde !== null) setApertura((n) => n + 1)
  }
  const cerrar = () => {
    setExplicada(null)
    origen?.focus()
    origen = null
  }

  const contexto: Omit<G, "datos"> = {
    curva,
    perfilCaso,
    comparacionCaso,
    explicada,
    abrir,
    abrirLente: (seleccion, desde) => {
      estado.acciones.seleccionar(seleccion)
      abrir({ _tag: "Lente" }, desde)
    },
    abrirPerfil: (punto, serie, desde) => {
      const c = curva.valor()
      if (c?._tag !== "Lista") return
      abrir({ _tag: "Perfil", curva: c.curva, punto, serie }, desde)
    },
    seguirPerfil: (punto) => {
      const e = explicada()
      if (e?._tag !== "Perfil" || e.punto.salario === punto.salario) return
      setExplicada({ ...e, punto })
    },
  }

  return (
    <main class="graficas" aria-label="Gráficas">
      {/* La hoja no ha podido liquidar el caso tal como está: lo que se ve es lo último que sí. */}
      <Show when={datos() === null ? null : estado.fallo()}>
        {(m) => (
          <div class="aviso aviso--lente g-desfasadas" role="status">
            <b>{tituloMotivo(m().codigo)}</b>
            <DetalleMotivo motivo={m()} />
            <span>Las gráficas son las de la última liquidación correcta.</span>
          </div>
        )}
      </Show>
      <Show
        when={datos()}
        fallback={
          <section class="tarjeta g-fallo" role="status">
            <Show when={estado.fallo()}>
              {(m) => (
                <div class="aviso aviso--lente">
                  <b>{tituloMotivo(m().codigo)}</b>
                  <DetalleMotivo motivo={m()} />
                </div>
              )}
            </Show>
          </section>
        }
      >
        {(d) => (
          <ContextoGraficas value={{ ...contexto, datos: d }}>
            <TipoEfectivo />
            <div class="g-col">
              <CosteLaboral />
              <Escalas />
            </div>
            <Explicacion
              explicada={explicada()}
              apertura={apertura()}
              cerrar={cerrar}
              puedeLlevarSalario={d().salario !== null}
              llevarSalario={(salario) => {
                estado.acciones.cambiarCampo("salario", salario)
                estado.acciones.seleccionar("derivada:efectivo")
                estado.acciones.cambiarVista("hoja")
              }}
              abrirComparacion={(anio) => {
                estado.acciones.comparar({ _tag: "Ejercicio", anio })
                estado.acciones.seleccionar(FILA_CIERRE)
                estado.acciones.cambiarVista("hoja")
              }}
            />
          </ContextoGraficas>
        )}
      </Show>
    </main>
  )
}
