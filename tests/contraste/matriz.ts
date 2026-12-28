import { MOTIVOS_INEXPRESABLE, SUSTITUCIONES } from "./adaptador"
import {
  CAMPOS_CONTRASTE,
  REGLAS,
  casilla,
  type CampoContrastado,
  type ResultadoCaso,
  type Veredicto,
} from "./contrastar"
import type { Centimos, DeduccionEnCuota, SuiteContraste } from "./modelo"

/** Desvío máximo que se etiqueta como compatible con cuantización por casilla (no demostrado). */
export const UMBRAL_CUANTIZACION_CENTIMOS = 3

export interface SuiteContrastada {
  readonly suite: SuiteContraste
  readonly resultados: ReadonlyArray<ResultadoCaso>
}

const VEREDICTOS: ReadonlyArray<{
  readonly clave: Veredicto
  readonly titulo: string
}> = [
  { clave: "coincide", titulo: "Coincide" },
  { clave: "sin_cobertura", titulo: "Sin cobertura" },
  { clave: "discrepa", titulo: "Discrepa" },
  { clave: "empate_pendiente", titulo: "Empate ½ c" },
  { clave: "lectura_pendiente", titulo: "Lectura no fijada" },
  { clave: "condicionado", titulo: "Condicionado" },
  { clave: "inexpresable", titulo: "Inexpresable" },
  { clave: "no_soportado", titulo: "No soportado" },
  { clave: "error_motor", titulo: "Error motor" },
]

const LEYENDA: Record<Veredicto, string> = {
  coincide:
    "todos los campos expuestos por el motor igualan el oráculo, con al menos uno contrastado.",
  sin_cobertura:
    "ningún campo expuesto por el motor tiene importe en el oráculo; no cuenta como acierto.",
  discrepa:
    "al menos un campo expuesto difiere del oráculo (fuera de empates y escenarios).",
  empate_pendiente:
    "solo depende de un medio céntimo cuyo desempate no fija el Modelo 100, y el motor da uno de los importes admisibles.",
  lectura_pendiente:
    "depende de una lectura de la norma que su texto no fija (en 2018, si cada cuantía de la DA 47.ª.1 LIRPF se lleva antes al céntimo), y el oráculo da el importe de una de ellas.",
  condicionado:
    "la cuota depende de un hecho que el enunciado no fija y el motor coincide con uno de los escenarios.",
  inexpresable:
    "el contrato `CasoFiscalAnual` no puede recibir algún hecho del caso.",
  no_soportado:
    "el motor declara `ResultadoNoSoportado` para ese ejercicio o territorio.",
  error_motor:
    "el motor lanza un defecto (excepción) en lugar de devolver un resultado.",
}

const DEDUCCIONES: Record<DeduccionEnCuota, string> = {
  autonomica: "autonómica",
  autonomica_dada_en_hechos: "autonómica dada en los hechos",
  autonomica_por_escenario: "autonómica según escenario",
  ceuta_melilla_art_68_4: "Ceuta y Melilla (art. 68.4)",
}

const enPrimerCorte = (r: ResultadoCaso) => r.deducciones.length === 0

export const euros = (centimos: Centimos | null): string => {
  if (centimos === null) return "—"
  const signo = centimos < 0 ? "−" : ""
  const absoluto = Math.abs(centimos)
  const enteros = Math.floor(absoluto / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".")
  return `${signo}${enteros},${String(absoluto % 100).padStart(2, "0")}`
}

export const codigo = (texto: string) => `\`${texto}\``

export const tabla = (
  cabecera: ReadonlyArray<string>,
  filas: ReadonlyArray<ReadonlyArray<string | number>>
) =>
  [
    `| ${cabecera.join(" | ")} |`,
    `| ${cabecera.map(() => "---").join(" | ")} |`,
    ...filas.map((fila) => `| ${fila.join(" | ")} |`),
  ].join("\n")

const contar = (
  resultados: ReadonlyArray<ResultadoCaso>,
  veredicto: Veredicto
) => resultados.filter((r) => r.veredicto === veredicto).length

const matrizPor = (
  resultados: ReadonlyArray<ResultadoCaso>,
  clave: (r: ResultadoCaso) => string,
  titulo: string
) => {
  const grupos = [...new Set(resultados.map(clave))].sort((a, b) =>
    a.localeCompare(b, "es")
  )
  return tabla(
    [titulo, "Casos", ...VEREDICTOS.map((v) => v.titulo)],
    [
      ...grupos.map((grupo) => {
        const delGrupo = resultados.filter((r) => clave(r) === grupo)
        return [
          grupo,
          delGrupo.length,
          ...VEREDICTOS.map((v) => contar(delGrupo, v.clave)),
        ]
      }),
      [
        "**Total**",
        resultados.length,
        ...VEREDICTOS.map((v) => contar(resultados, v.clave)),
      ],
    ]
  )
}

const esCuantizacion = (c: CampoContrastado) =>
  c.delta !== null && Math.abs(c.delta) <= UMBRAL_CUANTIZACION_CENTIMOS

const resumen = (resultados: ReadonlyArray<ResultadoCaso>) =>
  tabla(
    ["Veredicto", "Casos", "Significado"],
    VEREDICTOS.map((v) => [
      v.titulo,
      contar(resultados, v.clave),
      LEYENDA[v.clave],
    ])
  )

const TRABAJO_PUBLICADO = new Set(["gasto_art19_f", "reduccion_art20"])

const lecturaRapida = (resultados: ReadonlyArray<ResultadoCaso>) => {
  const liquidados = resultados.filter((r) => r.campos.length > 0)
  const soloPublicacion = liquidados.filter(
    (r) =>
      r.veredicto === "discrepa" &&
      r.origenes.every((o) => TRABAJO_PUBLICADO.has(o))
  )
  return [
    `- Casos que el motor llega a liquidar: ${liquidados.length} de ${resultados.length}.`,
    `- De ellos, ${soloPublicacion.length} solo divergen en el gasto o la reducción del trabajo publicados sin rendimientos del trabajo (TR-06, TR-07); sus bases y cuotas expuestas coinciden o caen en un empate de medio céntimo: ${soloPublicacion.map((r) => r.id).join(", ") || "ninguno"}.`,
  ].join("\n")
}

const seccionReglas = (resultados: ReadonlyArray<ResultadoCaso>) => {
  const filas = CAMPOS_CONTRASTE.flatMap((campo) => {
    const conOrigen = resultados.filter((r) => r.origenes.includes(campo))
    if (conOrigen.length === 0) return []
    const cuantizacion = conOrigen.filter((r) =>
      r.campos.some((c) => c.campo === campo && esCuantizacion(c))
    )
    return [
      [
        REGLAS[campo],
        codigo(campo),
        conOrigen.length,
        cuantizacion.length,
        conOrigen.map((r) => r.id).join(", "),
      ],
    ]
  })
  return filas.length === 0
    ? "Ninguna divergencia."
    : tabla(
        [
          "Regla",
          "Campo de origen",
          "Casos",
          `De ellos |Δ| ≤ ${UMBRAL_CUANTIZACION_CENTIMOS} c`,
          "Casos",
        ],
        filas
      )
}

const seccionCasillas = (
  suite: SuiteContraste,
  resultados: ReadonlyArray<ResultadoCaso>
) => {
  const evaluados = resultados.filter((r) => r.campos.length > 0)
  const conEstado = (
    campo: (typeof CAMPOS_CONTRASTE)[number],
    filtro: (c: CampoContrastado) => boolean
  ) =>
    evaluados.filter((r) => filtro(r.campos.find((c) => c.campo === campo)!))
      .length
  return tabla(
    [
      "Campo",
      "Casilla 2025",
      "Coincide",
      "Discrepa (origen)",
      "Discrepa (arrastre)",
      "Empate ½ c",
      "Escenario",
      "Sin oráculo",
      "No expuesto",
    ],
    CAMPOS_CONTRASTE.map((campo) => [
      codigo(campo),
      casilla(campo, suite.modelo100["2025"]) ?? "—",
      conEstado(campo, (c) => c.estado === "coincide"),
      conEstado(campo, (c) => c.estado === "discrepa" && !c.arrastre),
      conEstado(campo, (c) => c.estado === "discrepa" && c.arrastre),
      conEstado(campo, (c) => c.estado.startsWith("empate")),
      conEstado(campo, (c) => c.estado === "escenario"),
      conEstado(campo, (c) => c.estado === "sin_oraculo"),
      conEstado(campo, (c) => c.estado === "no_expuesto"),
    ])
  )
}

const seccionDeducciones = (resultados: ReadonlyArray<ResultadoCaso>) => {
  const conDeducciones = resultados.filter((r) => !enPrimerCorte(r))
  if (conDeducciones.length === 0) return "Ninguno."
  return tabla(
    [
      "Caso",
      "Ejercicio",
      "Territorio",
      "Deducción",
      "Hasta cuota íntegra",
      "Con deducciones",
      "Cuota líquida (oráculo)",
      "Motor",
    ],
    conDeducciones.map((r) => {
      const liquida = r.campos.find((c) => c.campo === "cuota_liquida_total")
      return [
        r.id,
        r.ejercicio,
        r.territorio,
        r.deducciones.map((d) => DEDUCCIONES[d]).join(", "),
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
}

const seccionInexpresables = (resultados: ReadonlyArray<ResultadoCaso>) =>
  tabla(
    [
      "Motivo",
      "Casos",
      "De ellos primer corte",
      "Defectos",
      "Descripción",
      "Casos",
    ],
    Object.entries(MOTIVOS_INEXPRESABLE)
      .map(([motivo, { descripcion, defectos }]) => {
        const casos = resultados.filter((r) =>
          r.motivos.includes(motivo as keyof typeof MOTIVOS_INEXPRESABLE)
        )
        return [
          codigo(motivo),
          casos.length,
          casos.filter(enPrimerCorte).length,
          defectos.length === 0 ? "—" : defectos.join(", "),
          descripcion,
          casos.map((r) => r.id).join(", "),
        ] as const
      })
      .filter((fila) => fila[1] > 0)
      .toSorted((a, b) => b[1] - a[1])
  )

const seccionSustituciones = (resultados: ReadonlyArray<ResultadoCaso>) =>
  tabla(
    ["Sustitución", "Casos", "Condición"],
    Object.entries(SUSTITUCIONES).map(([clave, descripcion]) => [
      codigo(clave),
      resultados.filter((r) =>
        r.sustituciones.includes(clave as keyof typeof SUSTITUCIONES)
      ).length,
      descripcion,
    ])
  )

const corte = (r: ResultadoCaso) =>
  enPrimerCorte(r)
    ? "primer corte"
    : r.deducciones.map((d) => DEDUCCIONES[d]).join(", ")

const lecturaDefecto = (r: ResultadoCaso): string => {
  switch (r.veredicto) {
    case "inexpresable":
      return `no ejercitable: ${r.motivos.map(codigo).join(", ")}`
    case "no_soportado":
    case "error_motor":
      return `motor: ${r.mensajeMotor}`
    case "coincide":
      return "no reproducido: el motor coincide"
    case "sin_cobertura":
      return "no evaluado: el oráculo no fija ningún campo expuesto"
    default:
      return r.origenes.length === 0
        ? "sin divergencia de origen"
        : `orígenes: ${r.origenes.map(codigo).join(", ")}`
  }
}

const seccionDefectos = (resultados: ReadonlyArray<ResultadoCaso>) => {
  const conDefecto = resultados.filter((r) => r.defecto !== null)
  if (conDefecto.length === 0)
    return "La suite no materializa defectos verificados."
  return tabla(
    [
      "Defecto",
      "Caso",
      "Ejercicio",
      "Territorio",
      "Corte",
      "Veredicto",
      "Lectura",
    ],
    conDefecto
      .toSorted((a, b) => a.defecto!.localeCompare(b.defecto!))
      .map((r) => [
        r.defecto!,
        r.id,
        r.ejercicio,
        r.territorio,
        corte(r),
        r.veredicto,
        lecturaDefecto(r),
      ])
  )
}

const seccionEmpates = (
  suite: SuiteContraste,
  resultados: ReadonlyArray<ResultadoCaso>
) => {
  const conEmpate = suite.casos.filter((c) => c.empates.length > 0)
  if (conEmpate.length === 0)
    return "La suite no tiene empates de medio céntimo."
  const filas = conEmpate.flatMap((caso) => {
    const r = resultados.find((x) => x.id === caso.id)!
    const veredicto =
      r.origenes.length === 0
        ? r.veredicto
        : `${r.veredicto} (orígenes: ${r.origenes.map(codigo).join(", ")})`
    const escalas = caso.empates
      .map(
        (e) =>
          `${e._tag === "Escala" ? e.escala : `[${e.casilla}]`} (${e.sinRedondearEuros.toString().replace(".", ",")})`
      )
      .join("; ")
    const comun = [caso.id, caso.ejercicio, caso.territorio, corte(r), escalas]
    const afectados = r.campos.filter(
      (c) =>
        c.admisibles !== undefined &&
        c.escenario === undefined &&
        c.esperado !== null
    )
    if (afectados.length === 0)
      return [[...comun, "—", "—", "—", "—", veredicto]]
    return afectados.map((c) => [
      ...comun,
      codigo(c.campo),
      euros(c.esperado),
      (c.admisibles ?? []).map(euros).join(" / "),
      `${euros(c.obtenido)} (${c.estado})`,
      veredicto,
    ])
  })
  return tabla(
    [
      "Caso",
      "Ejercicio",
      "Territorio",
      "Corte",
      "Escala en medio céntimo",
      "Campo",
      "Oráculo (½ arriba)",
      "Admisibles",
      "Motor",
      "Veredicto del caso",
    ],
    filas
  )
}

const seccionNoSoportados = (resultados: ReadonlyArray<ResultadoCaso>) => {
  const casos = resultados.filter(
    (r) => r.veredicto === "no_soportado" || r.veredicto === "error_motor"
  )
  return casos.length === 0
    ? "Ninguno."
    : tabla(
        ["Caso", "Ejercicio", "Territorio", "Corte", "Mensaje"],
        casos.map((r) => [
          r.id,
          r.ejercicio,
          r.territorio,
          corte(r),
          r.mensajeMotor ?? "—",
        ])
      )
}

const detalleCaso = (r: ResultadoCaso) =>
  [
    `#### ${r.id} · ${r.ejercicio} · ${r.territorio} · ${r.categoria}${r.defecto === null ? "" : ` · ${r.defecto}`} · ${corte(r)}`,
    "",
    tabla(
      ["Campo", "Casilla", "Oráculo", "Motor", "Δ", "Tipo"],
      r.campos
        .filter((c) => c.estado === "discrepa")
        .map((c) => [
          codigo(c.campo),
          c.casilla ?? "—",
          c.esperado === null
            ? `escenarios: ${(c.admisibles ?? []).map(euros).join(" / ")}`
            : euros(c.esperado),
          euros(c.obtenido),
          euros(c.delta),
          c.arrastre
            ? "arrastre"
            : esCuantizacion(c)
              ? "origen (|Δ| pequeño)"
              : "origen",
        ])
    ),
  ].join("\n")

const seccionSuite = ({ suite, resultados }: SuiteContrastada) => {
  const primerCorte = resultados.filter(enPrimerCorte)
  const conDeducciones = resultados.filter((r) => !enPrimerCorte(r))
  const discrepantes = [...primerCorte, ...conDeducciones].filter(
    (r) => r.veredicto === "discrepa"
  )
  return [
    `## Suite ${codigo(suite.nombre)} · ${suite.oraculo.tipo} · ${suite.oraculo.rol}`,
    "",
    suite.oraculo.descripcion,
    "",
    `### Primer corte: escalas, mínimos, trabajo y ahorro (${primerCorte.length} casos)`,
    "",
    "Casos cuyo oráculo no aplica ninguna deducción en cuota: la cuota líquida es la íntegra.",
    "",
    resumen(primerCorte),
    "",
    lecturaRapida(primerCorte),
    "",
    "#### Por territorio",
    "",
    matrizPor(primerCorte, (r) => r.territorio, "Territorio"),
    "",
    "#### Por ejercicio",
    "",
    matrizPor(primerCorte, (r) => String(r.ejercicio), "Ejercicio"),
    "",
    "#### Por categoría",
    "",
    matrizPor(primerCorte, (r) => r.categoria, "Categoría"),
    "",
    "#### Por regla (divergencias de origen)",
    "",
    "Una divergencia es de origen cuando no diverge ninguna de sus dependencias directas en el procedimiento; si alguna diverge, se cuenta como arrastre. Un caso puede tener varios orígenes.",
    "",
    seccionReglas(primerCorte),
    "",
    "#### Por casilla",
    "",
    seccionCasillas(suite, primerCorte),
    "",
    `### Casos con deducciones en cuota, fuera del primer corte (${conDeducciones.length} casos)`,
    "",
    "Sus campos hasta la cuota íntegra siguen dentro del primer corte y se juzgan aparte.",
    "",
    seccionDeducciones(resultados),
    "",
    "### Cobertura: casos inexpresables por motivo",
    "",
    "Un caso puede acumular varios motivos.",
    "",
    seccionInexpresables(resultados),
    "",
    "### Sustituciones declaradas en los casos expresables",
    "",
    seccionSustituciones(resultados),
    "",
    "### Contraejemplos de defectos verificados",
    "",
    seccionDefectos(resultados),
    "",
    "### Empates de medio céntimo pendientes de criterio normativo",
    "",
    "El banco redondea cada medio céntimo hacia arriba; los impresos del Modelo 100 no fijan el desempate. Se muestran todos los importes admisibles y el caso nunca cuenta como acierto mientras no haya criterio.",
    "",
    seccionEmpates(suite, resultados),
    "",
    "### Motor no soportado o con error",
    "",
    seccionNoSoportados(resultados),
    "",
    "### Detalle de discrepancias",
    "",
    discrepantes.length === 0
      ? "Ninguna."
      : discrepantes.map(detalleCaso).join("\n\n"),
  ].join("\n")
}

export const informeMarkdown = (
  suites: ReadonlyArray<SuiteContrastada>,
  { motor }: { readonly motor: string }
): string => {
  const hayVerdad = suites.some((s) => s.suite.oraculo.rol === "verdad")
  return [
    "# Matriz de contraste fiscal independiente",
    "",
    `- Motor: ${codigo(motor)} (\`liquidarIrpfAnual\`, modo canónico).`,
    "- Regenerar: `bun run contraste -- --salida <ruta>`.",
    "",
    "## Oráculos",
    "",
    tabla(
      [
        "Suite",
        "Oráculo",
        "Papel",
        "Casos",
        "Primer corte",
        "Con deducciones",
        "Corte normativo",
      ],
      suites.map(({ suite, resultados }) => [
        codigo(suite.nombre),
        suite.oraculo.tipo,
        suite.oraculo.rol,
        resultados.length,
        resultados.filter(enPrimerCorte).length,
        resultados.filter((r) => !enPrimerCorte(r)).length,
        suite.procedencia.corte,
      ])
    ),
    "",
    hayVerdad
      ? "Las suites de Renta WEB Open fijan la nota del motor; las de regresión vigilan cambios frente a la norma verificada."
      : "Aún no hay suites de Renta WEB Open: este informe no fija la nota del motor. El banco normativo es regresión frente a la norma verificada.",
    "",
    "Campos sin lectura en la salida tipada del motor (`no_expuesto`): mínimos estatal y autonómico, y cuotas íntegra y líquida separadas por lado. La suma 545+546 se reconstruye de las cuatro cuotas del motor.",
    "",
    ...suites.flatMap((s) => [seccionSuite(s), ""]),
  ].join("\n")
}
