/**
 * Formateadores puros y browser-safe a Markdown para liquidaciones y
 * auditorías con citas BOE y desglose por nodo de procedencia.
 */
import type { ResultadoConsultaLegal } from "../../../procedencia/consulta-pura"
import type { LiquidacionAnualUnificada } from "../liquidar-anual-unificada"
import type { ResultadoAuditoria } from "./auditar"
import {
  construirGrafoProcedencia,
  type GrafoProcedencia,
} from "./grafo-procedencia"

const formatearCasilla = (casilla: string | null): string =>
  casilla === null ? "—" : `[${casilla}]`

export const formatearLiquidacionMarkdown = (
  liquidacion: LiquidacionAnualUnificada,
  grafoOpcional?: GrafoProcedencia
): string => {
  const grafo = grafoOpcional ?? construirGrafoProcedencia(liquidacion)
  const resultadoNodo = grafo.porId["cierre.resultado_declaracion"]
  const lineas: Array<string> = [
    `# Liquidación IRPF ${liquidacion.ejercicio} · ${liquidacion.residencia}`,
    "",
    `- **Estado Modelo 100:** ${liquidacion.estadoModelo100}${
      liquidacion.modelo100.orden !== null
        ? ` (${liquidacion.modelo100.orden.orden}, ${liquidacion.modelo100.orden.idBoe})`
        : ""
    }`,
    `- **Catálogo normativo K:** \`${grafo.catalogoIdentidad}\` (corte ${grafo.catalogoCorte})`,
    `- **Sentido:** ${liquidacion.sentido}`,
    ...(resultadoNodo !== undefined
      ? [
          `- **Resultado de la declaración ${formatearCasilla(resultadoNodo.casillaModelo100)}:** ${resultadoNodo.cifra.euros} € (${resultadoNodo.cifra.centimos.toString()} céntimos) — ${resultadoNodo.cifra.procedenciaLegal[0].precepto} ([BOE](${resultadoNodo.cifra.procedenciaLegal[0].urlOficial}))`,
        ]
      : []),
    "",
    "## Desglose por nodo de procedencia (orden topológico)",
    "",
    "| Orden | Nodo | Casilla | Importe (EUR) | Empate 0,005 € | Fórmula | Referencia BOE |",
    "| ---: | :--- | :---: | ---: | :---: | :--- | :--- |",
  ]

  for (const nodo of grafo.nodos) {
    const ref = nodo.cifra.procedenciaLegal[0]
    const cita = `[${ref.idPasaje ?? ref.idDocumentoBoe}](${ref.urlOficial}) · ${ref.precepto}`
    lineas.push(
      `| ${nodo.ordenTopologico + 1} | \`${nodo.id}\` | ${formatearCasilla(nodo.casillaModelo100)} | ${nodo.cifra.euros} | ${nodo.cifra.empateMedioCentimo ? "sí" : "no"} | ${nodo.cifra.formula} | ${cita} |`
    )
  }

  return `${lineas.join("\n")}\n`
}

export const formatearAuditoriaMarkdown = (
  resultado: ResultadoAuditoria
): string => {
  const { resumen, divergenciasRaiz, divergenciasDerivadas, coincidencias } =
    resultado
  const lineas: Array<string> = [
    `# Auditoría IRPF ${resumen.ejercicio} · ${resumen.residencia}`,
    "",
    `- **Origen externo:** ${resumen.origenExterno}`,
    `- **Veredicto:** \`${resumen.veredicto}\``,
    `- **Nodos contrastados:** ${resumen.nodosContrastados} (coincidencias: ${resumen.coincidencias}, divergencias raíz: ${resumen.divergenciasRaiz}, divergencias derivadas en cascada: ${resumen.divergenciasDerivadas})`,
    `- **Resultado motor:** ${resumen.resultadoMotor.euros} € (${resumen.resultadoMotor.centimos.toString()} céntimos) — ${resumen.resultadoMotor.procedenciaLegal[0].precepto} ([BOE](${resumen.resultadoMotor.procedenciaLegal[0].urlOficial}))`,
    "",
  ]

  if (divergenciasRaiz.length === 0) {
    lineas.push(
      "## Resultado del contraste",
      "",
      "Coincidencia exacta al céntimo en todos los nodos contrastados (0 divergencias raíz, 0 divergencias en cascada).",
      ""
    )
  } else {
    lineas.push("## Divergencias raíz", "")
    for (const [indice, div] of divergenciasRaiz.entries()) {
      const ref = div.nodo.cifra.procedenciaLegal[0]
      lineas.push(
        `### ${indice + 1}. \`${div.nodo.id}\` ${formatearCasilla(div.nodo.casillaModelo100)} · ${div.nodo.etiqueta}`,
        "",
        `- **Motor:** ${div.diferencia.calculadoEuros} € (${div.diferencia.calculadoCentimos.toString()} céntimos)`,
        `- **Externo (${div.claveExterna}):** ${div.diferencia.externoEuros} € (${div.diferencia.externoCentimos.toString()} céntimos)`,
        `- **Delta:** ${div.diferencia.deltaEuros} € (${div.diferencia.deltaCentimos.toString()} céntimos; residual: ${div.deltaResidualEuros} €)`,
        `- **Fórmula:** ${div.nodo.cifra.formula}`,
        `- **Procedencia BOE:** ${ref.precepto} ([${ref.idPasaje ?? ref.idDocumentoBoe}](${ref.urlOficial}))${ref.ficha !== null ? ` · ficha \`${ref.ficha}\`` : ""}`,
        ...(div.afectaA.length > 0
          ? [
              `- **Arrastra en cascada a:** ${div.afectaA.map((id) => `\`${id}\``).join(", ")}`,
            ]
          : []),
        "",
        "**Hipótesis ordenadas:**",
        ""
      )
      for (const h of div.hipotesis) {
        const href = h.procedenciaLegal[0]
        lineas.push(
          `- **[P${h.prioridad} · \`${h.codigo}\`] ${h.titulo}:** ${h.explicacion} ([${href.idPasaje ?? href.idDocumentoBoe}](${href.urlOficial}))`
        )
      }
      lineas.push("")
    }
  }

  if (divergenciasDerivadas.length > 0) {
    lineas.push(
      "## Divergencias derivadas (cascada)",
      "",
      "| Nodo | Casilla | Motor (EUR) | Externo (EUR) | Delta (EUR) | Causada por |",
      "| :--- | :---: | ---: | ---: | ---: | :--- |"
    )
    for (const der of divergenciasDerivadas) {
      lineas.push(
        `| \`${der.nodo.id}\` | ${formatearCasilla(der.nodo.casillaModelo100)} | ${der.diferencia.calculadoEuros} | ${der.diferencia.externoEuros} | ${der.diferencia.deltaEuros} | ${der.causadaPor.map((id) => `\`${id}\``).join(", ")} |`
      )
    }
    lineas.push("")
  }

  if (coincidencias.length > 0) {
    lineas.push(
      "## Nodos coincidentes",
      "",
      "| Nodo | Casilla | Importe (EUR) | Clave externa |",
      "| :--- | :---: | ---: | :--- |"
    )
    for (const c of coincidencias) {
      lineas.push(
        `| \`${c.nodo.id}\` | ${formatearCasilla(c.nodo.casillaModelo100)} | ${c.diferencia.calculadoEuros} | \`${c.claveExterna}\` |`
      )
    }
    lineas.push("")
  }

  return `${lineas.join("\n")}\n`
}

export const formatearConsultaLegalMarkdown = (
  resultados: ReadonlyArray<ResultadoConsultaLegal>
): string => {
  const lineas: Array<string> = ["# Consulta de procedencia legal BOE", ""]
  for (const r of resultados) {
    const ref = r.referencia
    lineas.push(
      `## ${ref.idPasaje ?? ref.idDocumentoBoe} · ${ref.precepto}`,
      "",
      `- **Origen:** ${r.origen} (${r.coincidencia})`,
      `- **Norma:** ${ref.tituloNorma}`,
      `- **URL oficial:** ${ref.urlOficial}`,
      `- **Vigencia:** desde ${ref.vigencia.desde}${ref.vigencia.hasta !== null ? ` hasta ${ref.vigencia.hasta}` : ""}${ref.vigencia.vigenteEn !== null ? ` (vigente en ${ref.vigencia.vigenteEn})` : ""}`,
      `- **SHA-256 original:** \`${ref.sha256Documento ?? "no sellado"}\``,
      ...(ref.facsimil !== null
        ? [
            `- **Facsímil:** \`${ref.facsimil.id}\` (${ref.facsimil.tipo}, \`${ref.facsimil.fichero}\`, SHA-256 \`${ref.facsimil.sha256}\`)`,
          ]
        : []),
      ...(ref.ficha !== null ? [`- **Ficha sellada:** \`${ref.ficha}\``] : []),
      ...(ref.literal !== null ? ["", `> ${ref.literal}`] : []),
      ""
    )
  }
  return `${lineas.join("\n")}\n`
}
