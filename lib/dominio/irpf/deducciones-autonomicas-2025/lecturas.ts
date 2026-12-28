/**
 * Qué lee una regla de su solicitud. Un dato que la regla no lee no cambia el importe, y aceptarlo en
 * silencio daría por bueno un cálculo que lo ignora: una ayuda que no se resta, un titular con el que
 * no se reparte.
 */
import type { PersonaSolicitud2025, Solicitud } from "./solicitud"

/**
 * Los dos primeros los lee el evaluador. Los demás describen a la persona o la vivienda: una regla
 * deja de preguntar en cuanto uno le basta, así que no leerlos no indica nada.
 */
const SIN_CONTROL: ReadonlySet<string> = new Set([
  "codigo",
  "requisitosAcreditados",
  "edad",
  "orden",
  "discapacidad",
  "discapacidadPsiquica",
  "participacion",
] satisfies ReadonlyArray<
  keyof Solicitud | keyof PersonaSolicitud2025 | "participacion"
>)

/**
 * Lo mismo que no decir nada: ninguna ayuda, los titulares que ya valían sin decirlo, una sola
 * unidad, una condición negada.
 */
const esNeutro = (
  campo: string,
  valor: unknown,
  titularesHeredados: number
): boolean =>
  valor === false ||
  (campo === "titularesConDerecho"
    ? valor === titularesHeredados
    : campo === "unidades"
      ? valor === 1n
      : campo === "ayudasCentimos" && valor === 0n)

const esObjeto = (valor: unknown): valor is object =>
  typeof valor === "object" && valor !== null

/** Una solicitud que apunta sus lecturas y sabe qué campos con contenido quedaron sin leer. */
export const conLecturas = <T extends Pick<Solicitud, "titularesConDerecho">>(
  solicitud: T
): { readonly leida: T; readonly sinLeer: () => ReadonlyArray<string> } => {
  const leidos = new Set<string>()
  /** `ruta` es la de su lista: basta con que la regla lea el campo en uno de sus elementos. */
  const espejo = <O extends object>(objeto: O, ruta: string): O =>
    new Proxy(objeto, {
      get: (o, campo, receptor) => {
        const valor: unknown = Reflect.get(o, campo, receptor)
        if (typeof campo !== "string") return valor
        leidos.add(ruta + campo)
        return Array.isArray(valor)
          ? valor.map((v: unknown) =>
              esObjeto(v) ? espejo(v, `${ruta}${campo}[].`) : v
            )
          : esObjeto(valor)
            ? espejo(valor, `${ruta}${campo}.`)
            : valor
      },
    })
  const pendientes = (objeto: object, ruta: string): ReadonlyArray<string> =>
    Object.entries(objeto).flatMap(([campo, valor]: [string, unknown]) => {
      if (
        valor === undefined ||
        SIN_CONTROL.has(campo) ||
        esNeutro(
          campo,
          valor,
          ruta === "" ? 1 : (solicitud.titularesConDerecho ?? 1)
        )
      )
        return []
      const dentro = Array.isArray(valor)
        ? valor
            .filter(esObjeto)
            .flatMap((v) => pendientes(v, `${ruta}${campo}[].`))
        : esObjeto(valor)
          ? pendientes(valor, `${ruta}${campo}.`)
          : []
      if (leidos.has(ruta + campo)) return dentro
      return esObjeto(valor) && !Array.isArray(valor) && dentro.length === 0
        ? []
        : [ruta + campo]
    })
  return {
    leida: espejo(solicitud, ""),
    sinLeer: () => [...new Set(pendientes(solicitud, ""))],
  }
}
