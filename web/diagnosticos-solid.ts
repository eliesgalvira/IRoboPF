/**
 * Las pruebas de la web fallan con cualquier aviso o error que el modo de
 * desarrollo de Solid emita: una lectura sin seguimiento, una escritura en
 * un ámbito con dueño, una limpieza perdida. Se recogen por el canal
 * estructurado de diagnósticos, no por la consola, y una prueba que termina
 * con alguno pendiente falla con su mensaje, sus dueños y su sitio en el
 * código. Los avisos informativos (`info`) no salen por la consola ni
 * señalan un defecto: no cuentan.
 */
import { type DiagnosticEvent, OBSERVE } from "solid-js"
import { afterEach, expect } from "vitest"

if (OBSERVE === undefined)
  throw new Error(
    "Las pruebas de la web necesitan el modo de desarrollo de Solid para ver sus diagnósticos"
  )

const pendientes: Array<DiagnosticEvent> = []
OBSERVE.diagnostics.subscribe((evento) => {
  if (evento.severity !== "info") pendientes.push(evento)
})

const describir = (e: DiagnosticEvent) =>
  [e.message, e.ownerPath?.join(" › "), e.loc]
    .filter((parte) => parte !== undefined)
    .join("\n  ")

afterEach(() => {
  expect(pendientes.splice(0).map(describir)).toEqual([])
})
