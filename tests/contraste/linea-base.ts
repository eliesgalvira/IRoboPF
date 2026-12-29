import type {
  CampoContraste,
  EstadoCampo,
  ResultadoCaso,
  Veredicto,
} from "./contrastar"
import type { Centimos } from "./modelo"

/**
 * Fotografía comprometida del contraste: fallos conocidos incluidos. El test
 * falla ante cualquier cambio, también ante una mejora, para que la línea base
 * no mienta; tras revisar el cambio se regenera con `bun run contraste:linea-base`.
 */
export interface LineaBaseCaso {
  readonly veredicto: Veredicto
  readonly sustituciones: ReadonlyArray<string>
  readonly motivos: ReadonlyArray<string>
  readonly mensajeMotor: string | null
  readonly origenes: ReadonlyArray<CampoContraste>
  /** Campos con lectura en el motor: estado e importe obtenido. */
  readonly campos: Readonly<
    Partial<Record<CampoContraste, readonly [EstadoCampo, Centimos | null]>>
  >
}

export type LineaBase = Readonly<Record<string, LineaBaseCaso>>

export const lineaBase = (
  resultados: ReadonlyArray<ResultadoCaso>
): LineaBase =>
  Object.fromEntries(
    resultados.map((r) => [
      r.id,
      {
        veredicto: r.veredicto,
        sustituciones: r.sustituciones,
        motivos: r.motivos,
        mensajeMotor: r.mensajeMotor,
        origenes: r.origenes,
        campos: Object.fromEntries(
          r.campos
            .filter((c) => c.estado !== "no_expuesto")
            .map((c) => [c.campo, [c.estado, c.obtenido] as const])
        ),
      } satisfies LineaBaseCaso,
    ])
  )

/** Un caso por línea: el diff de una regeneración señala el caso que cambia. */
export const serializarLineaBase = (base: LineaBase): string =>
  `{\n${Object.entries(base)
    .map(([id, caso]) => `${JSON.stringify(id)}: ${JSON.stringify(caso)}`)
    .join(",\n")}\n}\n`

/** Cambios legibles entre la línea base comprometida y el contraste actual. */
export const diferenciasLineaBase = (
  anterior: LineaBase,
  actual: LineaBase
): string[] => {
  const ids = [
    ...new Set([...Object.keys(anterior), ...Object.keys(actual)]),
  ].sort()
  return ids.flatMap((id) => {
    const antes = anterior[id]
    const ahora = actual[id]
    if (antes === undefined) return [`${id}: caso nuevo (${ahora!.veredicto})`]
    if (ahora === undefined)
      return [`${id}: caso retirado (era ${antes.veredicto})`]
    if (JSON.stringify(antes) === JSON.stringify(ahora)) return []
    const campos = [
      ...new Set([...Object.keys(antes.campos), ...Object.keys(ahora.campos)]),
    ] as CampoContraste[]
    const cambiosCampo = campos.flatMap((campo) => {
      const a = antes.campos[campo]
      const b = ahora.campos[campo]
      return JSON.stringify(a) === JSON.stringify(b)
        ? []
        : [`${campo} ${a?.join(" ") ?? "—"} → ${b?.join(" ") ?? "—"}`]
    })
    return [
      `${id}: ${antes.veredicto} → ${ahora.veredicto}${cambiosCampo.length === 0 ? "" : `; ${cambiosCampo.join("; ")}`}`,
    ]
  })
}
