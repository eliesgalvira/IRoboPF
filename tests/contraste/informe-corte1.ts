import {
  CAMPOS_CONTRASTE,
  type ResultadoCaso,
  type Veredicto,
} from "./contrastar"
import type { Centimos, SuiteContraste } from "./modelo"

const euros = (centimos: Centimos | null): string => {
  if (centimos === null) return "—"
  const signo = centimos < 0 ? "−" : ""
  const absoluto = Math.abs(centimos)
  const enteros = Math.floor(absoluto / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".")
  return `${signo}${enteros},${String(absoluto % 100).padStart(2, "0")}`
}

const codigo = (texto: string) => `\`${texto}\``

const tabla = (
  cabecera: ReadonlyArray<string>,
  filas: ReadonlyArray<ReadonlyArray<string | number>>
) =>
  [
    `| ${cabecera.join(" | ")} |`,
    `| ${cabecera.map(() => "---").join(" | ")} |`,
    ...filas.map((fila) => `| ${fila.join(" | ")} |`),
  ].join("\n")

/** Paso del motor cuyo céntimo decide un medio céntimo, ya legible. */
export interface EmpateMotor {
  readonly paso: string
  readonly exacto: string | null
}

export interface DatosInformeCorte1 {
  readonly suite: SuiteContraste
  /** Contraste de `liquidarCorte1`. */
  readonly resultados: ReadonlyArray<ResultadoCaso>
  /** Empates que señala la traza de `liquidarCorte1`, por caso liquidado. */
  readonly empatesMotor: Readonly<Record<string, ReadonlyArray<EmpateMotor>>>
  readonly catalogo: { readonly identidad: string; readonly corte: string }
}

const VEREDICTOS: ReadonlyArray<readonly [Veredicto, string]> = [
  ["coincide", "Coincide al céntimo"],
  ["empate_pendiente", "Empate ½ c"],
  ["lectura_pendiente", "Lectura no fijada"],
  ["condicionado", "Condicionado"],
  ["discrepa", "Discrepa"],
  ["sin_cobertura", "Sin cobertura"],
  ["inexpresable", "Inexpresable"],
  ["no_soportado", "No soportado"],
  ["error_motor", "Error motor"],
]

const enCorte1 = (r: ResultadoCaso) => r.deducciones.length === 0

const contar = (rs: ReadonlyArray<ResultadoCaso>, v: Veredicto) =>
  rs.filter((r) => r.veredicto === v).length

/** Campos con importe en el oráculo y lectura en el motor. */
const comparados = (r: ResultadoCaso) =>
  r.campos.filter(
    (c) => c.estado !== "sin_oraculo" && c.estado !== "no_expuesto"
  ).length

/**
 * Casos que coinciden y en cuántos campos. Solo afirma los 15 si todos los
 * comparan; si no, da el reparto de campos comparados.
 */
const alCentimo = (resultados: ReadonlyArray<ResultadoCaso>) => {
  const total = CAMPOS_CONTRASTE.length
  const coinciden = resultados.filter((r) => r.veredicto === "coincide")
  const todos = coinciden.every((r) => comparados(r) === total)
  const reparto = Object.entries(
    Object.groupBy(coinciden, (r) => String(comparados(r)))
  )
    .toSorted(([a], [b]) => Number(b) - Number(a))
    .map(([n, rs]) => `${n} de ${total} en ${rs!.length}`)
    .join("; ")
  return [
    `- Al céntimo en ${todos ? `los ${total} campos` : "todos los campos comparados"}: ${coinciden.length} de ${resultados.length}.`,
    ...(todos || coinciden.length === 0
      ? []
      : [
          `- Campos comparados en los casos que coinciden (oráculo y motor con importe): ${reparto}.`,
        ]),
  ]
}

/** Causa del motor sin la cola de detalle: etiqueta y regla o motivo. */
const causa = (r: ResultadoCaso) =>
  (r.mensajeMotor ?? r.motivos.join(", ")).replace(/:.*$/s, "")

/** Fundamento de cada regla que el Corte 1 declara pendiente. */
const FUERA_DE_CORTE: Readonly<Record<string, string>> = {}

const matriz = (
  resultados: ReadonlyArray<ResultadoCaso>,
  clave: (r: ResultadoCaso) => string,
  titulo: string
) => {
  const columnas = VEREDICTOS.filter(([v]) =>
    resultados.some((r) => r.veredicto === v)
  )
  const fila = (nombre: string, rs: ReadonlyArray<ResultadoCaso>) => [
    nombre,
    rs.length,
    ...columnas.map(([v]) => contar(rs, v)),
  ]
  const grupos = [...new Set(resultados.map(clave))].sort((a, b) =>
    a.localeCompare(b, "es")
  )
  return tabla(
    [titulo, "Casos", ...columnas.map(([, t]) => t)],
    [
      ...grupos.map((g) =>
        fila(
          g,
          resultados.filter((r) => clave(r) === g)
        )
      ),
      fila("**Total**", resultados),
    ]
  )
}

const veredictos = (resultados: ReadonlyArray<ResultadoCaso>) =>
  tabla(
    ["Veredicto", "Casos"],
    [
      ...VEREDICTOS.map(([v, t]) => [t, contar(resultados, v)]),
      ["**Total**", resultados.length],
    ]
  )

const porCampo = (resultados: ReadonlyArray<ResultadoCaso>) => {
  const liquidados = resultados.filter((r) => r.campos.length > 0)
  const estado = (campo: string, pred: (e: string) => boolean) =>
    liquidados.filter((r) =>
      pred(r.campos.find((c) => c.campo === campo)?.estado ?? "no_expuesto")
    ).length
  return tabla(
    [
      "Campo",
      "Coincide",
      "Empate ½ c (½ arriba)",
      "Otro desempate",
      "Discrepa",
      "Sin oráculo",
    ],
    CAMPOS_CONTRASTE.map((campo) => [
      codigo(campo),
      estado(campo, (e) => e === "coincide"),
      estado(campo, (e) => e === "empate_mitad_arriba"),
      estado(campo, (e) => e === "empate_otro_desempate"),
      estado(campo, (e) => e === "discrepa"),
      estado(campo, (e) => e === "sin_oraculo"),
    ])
  )
}

const sinCobertura = (resultados: ReadonlyArray<ResultadoCaso>) => {
  const casos = resultados.filter(
    (r) =>
      r.veredicto === "no_soportado" ||
      r.veredicto === "error_motor" ||
      r.veredicto === "inexpresable"
  )
  if (casos.length === 0) return "Ninguno."
  const causas = [...new Set(casos.map(causa))].sort()
  return [
    tabla(
      ["Causa", "Casos", "Fundamento", "Identificadores"],
      causas.map((c) => {
        const ids = casos.filter((r) => causa(r) === c).map((r) => r.id)
        return [codigo(c), ids.length, FUERA_DE_CORTE[c] ?? "—", ids.join(", ")]
      })
    ),
    "",
    tabla(
      ["Caso", "Ejercicio", "Territorio", "Categoría", "Mensaje del motor"],
      casos.map((r) => [
        r.id,
        r.ejercicio,
        r.territorio,
        r.categoria,
        (r.mensajeMotor ?? r.motivos.join(", ")).replaceAll("|", "\\|"),
      ])
    ),
  ].join("\n")
}

const empates = (datos: DatosInformeCorte1) => {
  const ids = [
    ...new Set([
      ...datos.suite.casos.filter((c) => c.empates.length > 0).map((c) => c.id),
      ...Object.entries(datos.empatesMotor)
        .filter(([, e]) => e.length > 0)
        .map(([id]) => id),
    ]),
  ].sort()
  return tabla(
    [
      "Caso",
      "Corte 1",
      "Empates del oráculo",
      "Empates en la traza del motor",
      "Veredicto",
    ],
    ids.map((id) => {
      const caso = datos.suite.casos.find((c) => c.id === id)!
      const r = datos.resultados.find((x) => x.id === id)!
      const banco = caso.empates
        .map((e) =>
          e._tag === "Escala"
            ? `${e.escala} (${e.sinRedondearEuros})`
            : `[${e.casilla}]`
        )
        .join("; ")
      const motor = (datos.empatesMotor[id] ?? [])
        .map((e) => `${e.paso} (${e.exacto ?? "—"})`)
        .join("; ")
      return [
        id,
        enCorte1(r) ? "sí" : "no",
        banco || "—",
        motor || (r.campos.length === 0 ? "no liquidado" : "—"),
        r.veredicto,
      ]
    })
  )
}

const fueraDeCorte1 = (resultados: ReadonlyArray<ResultadoCaso>) =>
  tabla(
    [
      "Caso",
      "Ejercicio",
      "Territorio",
      "Deducciones",
      "Hasta cuota íntegra",
      "Veredicto",
      "Cuota líquida (oráculo)",
      "Motor",
    ],
    resultados
      .filter((r) => !enCorte1(r))
      .map((r) => {
        const liquida = r.campos.find((c) => c.campo === "cuota_liquida_total")
        return [
          r.id,
          r.ejercicio,
          r.territorio,
          r.deducciones.join(", "),
          r.veredictoHastaCuotaIntegra,
          r.veredicto,
          liquida === undefined
            ? "—"
            : liquida.esperado === null
              ? `escenarios: ${(liquida.admisibles ?? []).map(euros).join(" / ")}`
              : euros(liquida.esperado),
          euros(liquida?.obtenido ?? null),
        ]
      })
  )

/** Cada campo que discrepa como divergencia de origen, con su clasificación y traza. */
const discrepancias = (datos: DatosInformeCorte1) => {
  const filas = datos.resultados.flatMap((r) =>
    r.campos
      .filter((c) => c.estado === "discrepa" && !c.arrastre)
      .map((c) => [
        r.id,
        codigo(c.campo),
        c.casilla ?? "—",
        euros(c.esperado),
        euros(c.obtenido),
        euros(c.delta),
        c.clasificacion === undefined
          ? "—"
          : `${codigo(c.clasificacion)}${
              c.evidenciaRedondeo === undefined
                ? ""
                : ` (${c.evidenciaRedondeo.medioCentimoExacto} → ${c.evidenciaRedondeo.dobleEuros})`
            }`,
        (datos.empatesMotor[r.id] ?? [])
          .map((e) => `${e.paso} (${e.exacto ?? "—"})`)
          .join("; ") || "—",
      ])
  )
  return filas.length === 0
    ? "Ninguna."
    : tabla(
        [
          "Caso",
          "Campo",
          "Casilla",
          "Oráculo",
          "Motor",
          "Δ",
          "Clasificación",
          "Empates en la traza del motor",
        ],
        filas
      )
}

/**
 * De dónde salen los empates pendientes. Un oráculo que no declara ninguno
 * (Open) no puede ser su origen: entonces todos vienen de la traza del motor,
 * que recalcula hacia abajo cada medio céntimo exacto (`alternativas`).
 */
const origenEmpates = (suite: SuiteContraste, pendientes: number) =>
  suite.casos.some((c) => c.empates.length > 0)
    ? `Empates de medio céntimo que declara el oráculo: ${pendientes}`
    : `Empates de medio céntimo pendientes: ${pendientes}, todos de la traza del motor (\`alternativas\`); el oráculo no declara ninguno`

export const informeCorte1 = (datos: DatosInformeCorte1): string => {
  const resultados = datos.resultados.filter(enCorte1)
  const coinciden = contar(resultados, "coincide")
  const empatesCorte1 = resultados.filter(
    (r) => r.veredicto === "empate_pendiente"
  )
  const empatesAlBanco = empatesCorte1.filter((r) =>
    r.campos.every((c) => c.estado !== "empate_otro_desempate")
  )
  const lecturas = resultados.filter((r) => r.veredicto === "lectura_pendiente")
  const lecturasPrincipal = lecturas.filter((r) =>
    r.campos.every(
      (c) => c.estado !== "lectura_no_fijada" || c.obtenido === c.esperado
    )
  )
  const discrepanciasRedondeoOpen = resultados.filter((r) => {
    const origenes = r.campos.filter(
      (c) => c.estado === "discrepa" && !c.arrastre
    )
    return (
      origenes.length > 0 &&
      origenes.every((c) => c.clasificacion !== undefined)
    )
  }).length
  return [
    `# Corte 1 unificado: \`liquidarCorte1\` frente a \`${datos.suite.nombre}\``,
    "",
    `- Motor: \`liquidarCorte1\`, puro y determinista, con el catálogo C1 como única fuente (identidad SHA-256 \`${datos.catalogo.identidad}\`, corte ${datos.catalogo.corte}).`,
    `- Suite: \`${datos.suite.nombre}\` (oráculo ${datos.suite.oraculo.tipo}, papel ${datos.suite.oraculo.rol}). Corte 1 = casos sin deducciones en cuota: ${resultados.length} de ${datos.resultados.length}.`,
    "- Regenerar: `bun tests/contraste/cli.ts corte1 --salida <ruta>`. Trinquetes: `tests/contraste/corte1-unificado.test.ts` (banco) y `tests/contraste/corte1-open.test.ts` (Open).",
    "",
    `## Veredictos de los ${resultados.length} casos del Corte 1`,
    "",
    veredictos(resultados),
    "",
    ...alCentimo(resultados),
    `- ${origenEmpates(datos.suite, empatesCorte1.length)}; en ${empatesAlBanco.length} el motor da el importe del oráculo (½ hacia arriba). Con ellos, ${coinciden + empatesAlBanco.length} de ${resultados.length} casos igualan al oráculo en todos los campos comparados, pero los empates no cuentan como acierto mientras el Modelo 100 no fije el desempate.`,
    ...(lecturas.length === 0
      ? []
      : [
          `- Dependen de una lectura de la norma que su texto no fija (la reducción mixta de 2018 con cada cuantía de la DA 47.ª.1 LIRPF al céntimo o sin redondeos intermedios): ${lecturas.length}; en ${lecturasPrincipal.length} el oráculo da el importe de la lectura principal, sin redondeos intermedios. Tampoco cuentan como acierto.`,
        ]),
    `- Discrepancias: ${contar(resultados, "discrepa")}${
      discrepanciasRedondeoOpen === 0
        ? ""
        : ` (${discrepanciasRedondeoOpen} reproducidas por una hipótesis de redondeo de Open, fuera de los aciertos)`
    }.`,
    "",
    "## Discrepancias",
    "",
    discrepancias({ ...datos, resultados }),
    "",
    "## Campos de los casos liquidados del Corte 1",
    "",
    porCampo(resultados),
    "",
    "## Por ejercicio",
    "",
    matriz(resultados, (r) => String(r.ejercicio), "Ejercicio"),
    "",
    "## Por territorio",
    "",
    matriz(resultados, (r) => r.territorio, "Territorio"),
    "",
    "## Por categoría",
    "",
    matriz(resultados, (r) => r.categoria, "Categoría"),
    "",
    "## Casos del Corte 1 sin cobertura",
    "",
    "El motor falla cerrado: devuelve el error tipado de la regla pendiente y nunca un importe inventado.",
    "",
    sinCobertura(resultados),
    "",
    "## Empates de medio céntimo",
    "",
    "La traza del motor marca cada paso cuyo céntimo decide el desempate al alza. Los del trabajo los recalcula hacia abajo: cuentan como empate en cada campo cuyo importe cambia, aunque el oráculo no los liste.",
    "",
    empates(datos),
    "",
    `## Fuera del Corte 1 (${datos.resultados.length - resultados.length} casos, informativo)`,
    "",
    "El Corte 1 aplica la deducción de Ceuta y Melilla del art. 68.4 y ninguna deducción autonómica: en los casos con deducción autonómica el motor solo puede coincidir con el escenario sin ella.",
    "",
    fueraDeCorte1(datos.resultados),
    "",
  ].join("\n")
}
