// Montaje de la aplicación para las pruebas de componentes: promesas de Testing Library y un
// temporizador del DOM entre teclas, sin Effect.
// @effect-diagnostics effect/asyncFunction:off
// @effect-diagnostics effect/newPromise:off
// @effect-diagnostics effect/globalTimers:off
/**
 * Monta la aplicación entera con el motor real sobre el DOM de la prueba,
 * con el estado que dice el fragmento de la URL. Devuelve cómo desmontarla
 * y liberar el motor.
 */
import { fireEvent, render } from "@solidjs/testing-library"

import { crearMotorIrpf } from "@/lib/dominio/irpf/index"

import { App } from "./App"

export const montar = (fragmento: string) => {
  window.location.hash = fragmento
  const motor = crearMotorIrpf()
  const vista = render(() => <App motor={motor} />)
  return async () => {
    vista.unmount()
    await motor.dispose()
  }
}

/**
 * Pulsa una tecla varias veces, cada pulsación en su propia tarea como en el
 * navegador: entre una y otra se aplican las escrituras de la anterior.
 */
export const pulsar = async (el: HTMLElement, tecla: string, veces = 1) => {
  for (let i = 0; i < veces; i++) {
    fireEvent.keyDown(el, { key: tecla })
    await new Promise((siguiente) => setTimeout(siguiente, 0))
  }
}
