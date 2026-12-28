/** Pie de página: dónde se calcula, con qué normativa y a quién se debe la divulgación. */
import { Show, useContext } from "solid-js"

import { ContextoEstado } from "../estado/estado"
import { Termino } from "./Glosario"

const fechaCivil = (iso: string) => {
  const [anio, mes, dia] = iso.split("-")
  return anio !== undefined && mes !== undefined && dia !== undefined
    ? `${dia}-${mes}-${anio}`
    : iso
}

export const Pie = () => {
  const estado = useContext(ContextoEstado)
  return (
    <footer class="pie">
      <span>
        <i class="punto" aria-hidden="true" />
        <Termino clave="local">Solo en este navegador</Termino>
      </span>
      <Show when={estado.vigente()?.grafo}>
        {(grafo) => (
          <span>
            Normativa a {fechaCivil(grafo().catalogoCorte)}{" "}
            <Termino clave="normativa">
              <code>{grafo().catalogoIdentidad.slice(0, 8)}</code>
            </Termino>
          </span>
        )}
      </Show>
      <span class="empuje">
        Buena parte del trabajo de divulgación y de las gráficas se apoya en el
        trabajo de{" "}
        <a href="https://x.com/Jongonzlz" target="_blank" rel="noreferrer">
          @jongonzlz
        </a>
      </span>
    </footer>
  )
}
