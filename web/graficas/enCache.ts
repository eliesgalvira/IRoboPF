/**
 * Un cálculo caro que sigue a una clave sin bloquear la página.
 *
 * - Dueño: el componente que lo crea. Señal que lo mueve: la clave. Fin: la
 *   respuesta del cálculo o el cambio de clave, que aborta el anterior.
 * - Empieza después del primer pintado (un fotograma y una tarea), así la
 *   vista aparece entera antes de calcular.
 * - Mientras calcula se sigue viendo el último resultado: quien lo pinta
 *   rotula con los datos del propio resultado, nunca con la clave pedida, y
 *   si lo junta con cifras de otra fuente comprueba con esos datos que son
 *   de la misma petición.
 * - Una clave ya calculada responde al momento desde la caché, también al
 *   volver a la vista.
 */
// El arranque diferido es un temporizador del DOM, fuera de cualquier programa Effect.
// @effect-diagnostics effect/globalTimers:off
import { createEffect, createMemo, createSignal } from "solid-js"

export interface Pedido<E> {
  readonly clave: string
  readonly entrada: E
}

export const enCache = <E, V>(
  cache: Map<string, V>,
  /** Cuántas respuestas guarda la caché; la más antigua sale primero. */
  limite: number,
  pedido: () => Pedido<E> | null,
  calcular: (entrada: E, senal: AbortSignal) => Promise<V | null>
) => {
  const [version, setVersion] = createSignal(0)
  const vigente = createMemo(() => pedido(), {
    equals: (a, b) => a?.clave === b?.clave,
  })
  const actual = createMemo(() => {
    version()
    const p = vigente()
    return p === null ? null : cache.get(p.clave)
  })
  const ultimo = createMemo<V | null>((previo) => {
    const a = actual()
    return a === undefined ? (previo ?? null) : a
  })

  createEffect(
    () => vigente(),
    (p) => {
      if (p === null || cache.has(p.clave)) return
      const control = new AbortController()
      let reloj: ReturnType<typeof setTimeout> | undefined
      const fotograma = requestAnimationFrame(() => {
        reloj = setTimeout(() => {
          void calcular(p.entrada, control.signal).then((valor) => {
            if (control.signal.aborted || valor === null) return
            cache.set(p.clave, valor)
            for (const vieja of cache.keys()) {
              if (cache.size <= limite) break
              cache.delete(vieja)
            }
            setVersion((n) => n + 1)
          })
        })
      })
      return () => {
        cancelAnimationFrame(fotograma)
        clearTimeout(reloj)
        control.abort()
      }
    }
  )

  return {
    valor: ultimo,
    /** Hay una clave pedida que aún no tiene respuesta. */
    calculando: () => actual() === undefined,
  }
}
