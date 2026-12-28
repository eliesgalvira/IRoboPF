/**
 * Exportación local de auditoría en formato XLSX directamente desde la salida
 * única de `liquidarAnualUnificada`.
 *
 * - Sin recálculos ni recomputaciones: lee únicamente `LiquidacionAnualUnificada`.
 * - Aritmética exacta en `BigInt` para formateo monetario y signo (nunca `centimos / 100`).
 * - Conserva año, residencia, casillas del Modelo 100, signos, céntimos enteros,
 *   fuentes normativas (catálogo K + BOE + procedencia sellada) y estado provisional.
 * - Solo auditoría local; no realiza transmisión ni constituye presentación oficial ante la AEAT.
 */
import ExcelJS from "exceljs"
import { Effect, Option } from "effect"

import type { LiquidacionAnualUnificada } from "../dominio/irpf/liquidar-anual-unificada"
import { VINCULOS_PROCEDENCIA } from "../procedencia/vinculo-catalogo"

export const AVISO_AUDITORIA_LOCAL =
  "Documento local de auditoría generado por IRoboPF; no constituye autoliquidación ni presentación oficial ante la AEAT."

export const HOJAS_AUDITORIA_UNIFICADA = {
  resumen: "RESUMEN",
  modelo100: "MODELO_100",
  traza: "TRAZA_CALCULO",
  fuentes: "FUENTES_Y_PROCEDENCIA",
} as const

/** Formatea céntimos enteros firmados a texto decimal exacto (`-1889.00`) usando BigInt. */
export const formatearCentimosExacto = (centimos: number): string => {
  const valor = BigInt(Math.trunc(centimos))
  const negativo = valor < 0n
  const abs = negativo ? -valor : valor
  const euros = abs / 100n
  const resto = abs % 100n
  return `${negativo ? "-" : ""}${euros.toString()}.${resto.toString().padStart(2, "0")}`
}

export type SignoImporte = "positivo" | "negativo" | "cero"

export const signoDeCentimos = (centimos: number): SignoImporte =>
  centimos > 0 ? "positivo" : centimos < 0 ? "negativo" : "cero"

const estilizarCabecera = (hoja: ExcelJS.Worksheet) => {
  hoja.getRow(1).font = { bold: true }
  hoja.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFF3F4F6" },
  }
  for (const columna of hoja.columns) {
    const cabecera =
      typeof columna.header === "string" ? columna.header : "Columna"
    columna.width = Math.max(cabecera.length + 4, 18)
  }
}

export const construirLibroAuditoriaLiquidacionUnificada = (
  liquidacion: LiquidacionAnualUnificada
): ExcelJS.Workbook => {
  const libro = new ExcelJS.Workbook()
  libro.creator = "IRoboPF"

  const { modelo100, corte1, cierre } = liquidacion

  // 1. Hoja RESUMEN
  const hojaResumen = libro.addWorksheet(HOJAS_AUDITORIA_UNIFICADA.resumen)
  hojaResumen.columns = [
    { header: "Clave", key: "clave" },
    { header: "Valor", key: "valor" },
    { header: "Unidad_o_Detalle", key: "detalle" },
  ]
  const filasResumen: ReadonlyArray<readonly [string, string | number, string]> =
    [
      ["ejercicio", liquidacion.ejercicio, "anio_fiscal"],
      ["residencia", liquidacion.residencia, "territorio_regimen_comun"],
      ["estado_modelo_100", modelo100.estado, "definitivo_o_provisional"],
      [
        "orden_boe_modelo_100",
        modelo100.orden?.idBoe ?? "",
        modelo100.orden?.orden ?? "Pendiente de publicación oficial en el BOE",
      ],
      ["sha256_pdf_modelo_100", modelo100.sha256PdfBoe ?? "", "pdf_boe"],
      ["nota_provisional", modelo100.notaProvisional ?? "", "provisionalidad"],
      ["catalogo_identidad_sha256", corte1.catalogo.identidad, "catalogo_k"],
      ["catalogo_corte", corte1.catalogo.corte, "fecha_corte_normativo"],
      ["sentido_resultado", liquidacion.sentido, "a_ingresar_a_devolver_cero"],
      [
        "cuota_liquida_total_centimos",
        liquidacion.cuotaLiquidaTotalCentimos,
        formatearCentimosExacto(liquidacion.cuotaLiquidaTotalCentimos),
      ],
      [
        "total_pagos_a_cuenta_centimos",
        liquidacion.totalPagosACuentaCentimos,
        formatearCentimosExacto(liquidacion.totalPagosACuentaCentimos),
      ],
      [
        "cuota_diferencial_centimos",
        liquidacion.cuotaDiferencialCentimos,
        formatearCentimosExacto(liquidacion.cuotaDiferencialCentimos),
      ],
      [
        "resultado_declaracion_centimos",
        liquidacion.resultadoDeclaracionCentimos,
        formatearCentimosExacto(liquidacion.resultadoDeclaracionCentimos),
      ],
      [
        "resultado_signo",
        signoDeCentimos(liquidacion.resultadoDeclaracionCentimos),
        "signo_resultado_declaracion",
      ],
      [
        "limite_devolucion_art_103_centimos",
        liquidacion.limiteDevolucionArt103Centimos,
        formatearCentimosExacto(liquidacion.limiteDevolucionArt103Centimos),
      ],
      ["empates_medio_centimo", corte1.empates.length, "recuento_empates"],
      ["con_actividad_economica", liquidacion.corte2 !== null ? "si" : "no", "corte2"],
      ["aviso_local", AVISO_AUDITORIA_LOCAL, "sin_transmision_aeat"],
    ]
  for (const [clave, valor, detalle] of filasResumen) {
    hojaResumen.addRow({ clave, valor, detalle })
  }
  estilizarCabecera(hojaResumen)

  // 2. Hoja MODELO_100
  const hojaModelo = libro.addWorksheet(HOJAS_AUDITORIA_UNIFICADA.modelo100)
  hojaModelo.columns = [
    { header: "Orden", key: "orden" },
    { header: "Etapa", key: "etapa" },
    { header: "Concepto", key: "concepto" },
    { header: "Casilla", key: "casilla" },
    { header: "Descripcion", key: "descripcion" },
    { header: "Importe_EUR_Exacto", key: "euros" },
    { header: "Centimos", key: "centimos" },
    { header: "Signo", key: "signo" },
    { header: "Exacto_Previo", key: "exacto" },
    { header: "Empate_Medio_Centimo", key: "empate" },
    { header: "Estado_Modelo", key: "estado" },
    { header: "Fuente_BOE", key: "fuente" },
  ]
  for (const [indice, casilla] of modelo100.casillas.entries()) {
    hojaModelo.addRow({
      orden: indice + 1,
      etapa: casilla.etapa,
      concepto: casilla.concepto,
      casilla: casilla.numero ?? "",
      descripcion: casilla.etiqueta,
      euros: formatearCentimosExacto(casilla.centimos),
      centimos: casilla.centimos,
      signo: signoDeCentimos(casilla.centimos),
      exacto: casilla.exacto ?? "",
      empate: casilla.empateMedioCentimo ? "si" : "no",
      estado: casilla.estadoModelo,
      fuente: casilla.fuenteBoe ?? "",
    })
  }
  estilizarCabecera(hojaModelo)

  // 3. Hoja TRAZA_CALCULO
  const hojaTraza = libro.addWorksheet(HOJAS_AUDITORIA_UNIFICADA.traza)
  hojaTraza.columns = [
    { header: "Orden", key: "orden" },
    { header: "Etapa", key: "etapa" },
    { header: "Paso_ID", key: "id" },
    { header: "Gravamen", key: "gravamen" },
    { header: "Casilla", key: "casilla" },
    { header: "Importe_EUR_Exacto", key: "euros" },
    { header: "Centimos", key: "centimos" },
    { header: "Exacto_Previo", key: "exacto" },
    { header: "Empate_Medio_Centimo", key: "empate" },
    { header: "Operacion", key: "operacion" },
    { header: "Fuentes", key: "fuentes" },
  ]
  let ordenTraza = 0
  for (const paso of corte1.pasos) {
    ordenTraza += 1
    hojaTraza.addRow({
      orden: ordenTraza,
      etapa: paso.etapa,
      id: paso.id,
      gravamen: paso.gravamen ?? "",
      casilla: paso.casilla ?? "",
      euros:
        paso.centimos === null ? "" : formatearCentimosExacto(paso.centimos),
      centimos: paso.centimos ?? "",
      exacto: paso.exacto ?? "",
      empate: paso.empateMedioCentimo ? "si" : "no",
      operacion: paso.operacion,
      fuentes: paso.fuentes.join(" | "),
    })
  }
  for (const casillaCierre of cierre.casillas) {
    ordenTraza += 1
    const texto = casillaCierre.liquidado.toFixed(2)
    const negativo = texto.startsWith("-")
    const abs = negativo ? texto.slice(1) : texto
    const [enteros, decimales = "00"] = abs.split(".")
    const centimos = Number(
      (negativo ? -1n : 1n) *
        (BigInt(enteros) * 100n + BigInt(decimales.padEnd(2, "0")))
    )
    hojaTraza.addRow({
      orden: ordenTraza,
      etapa: "cierre_cuota_diferencial",
      id: casillaCierre.id,
      gravamen: "",
      casilla: Option.getOrElse(casillaCierre.numero, () => ""),
      euros: formatearCentimosExacto(centimos),
      centimos,
      exacto: casillaCierre.exacto.toString(),
      empate:
        casillaCierre.exacto.mul(200).isInteger() &&
        !casillaCierre.exacto.mul(100).isInteger()
          ? "si"
          : "no",
      operacion: casillaCierre.formula,
      fuentes: casillaCierre.procedencia.referencias
        .map((r) => `${r.idBoe}#${r.bloque} (${r.precepto})`)
        .join(" | "),
    })
  }
  estilizarCabecera(hojaTraza)

  // 4. Hoja FUENTES_Y_PROCEDENCIA
  const hojaFuentes = libro.addWorksheet(HOJAS_AUDITORIA_UNIFICADA.fuentes)
  hojaFuentes.columns = [
    { header: "Tipo", key: "tipo" },
    { header: "Identificador", key: "id" },
    { header: "Etapa", key: "etapa" },
    { header: "Estado", key: "estado" },
    { header: "Referencia_Oficial", key: "referencia" },
    { header: "SHA256", key: "sha256" },
  ]
  hojaFuentes.addRow({
    tipo: "catalogo_normativo",
    id: `catalogo-k-${corte1.catalogo.corte}`,
    etapa: "catalogo",
    estado: modelo100.estado,
    referencia: `Corte normativo ${corte1.catalogo.corte}`,
    sha256: corte1.catalogo.identidad,
  })
  hojaFuentes.addRow({
    tipo: "modelo_100",
    id: modelo100.orden?.idBoe ?? `modelo-100-${liquidacion.ejercicio}-provisional`,
    etapa: "modelo_100",
    estado: modelo100.estado,
    referencia:
      modelo100.orden?.orden ??
      modelo100.notaProvisional ??
      "Pendiente de publicación en el BOE",
    sha256: modelo100.sha256PdfBoe ?? "",
  })
  for (const vinculo of VINCULOS_PROCEDENCIA) {
    for (const doc of vinculo.documentosBoe) {
      hojaFuentes.addRow({
        tipo: "procedencia_boe_sellada",
        id: vinculo.pasoId,
        etapa: vinculo.etapa,
        estado: doc.edicion,
        referencia: `${doc.idOficial} · ${doc.url}`,
        sha256: doc.sha256,
      })
    }
  }
  estilizarCabecera(hojaFuentes)

  return libro
}

export const exportarBufferXlsxLiquidacionUnificada = Effect.fn(
  "export.auditoriaLiquidacionUnificada.exportarBuffer"
)(function* (liquidacion: LiquidacionAnualUnificada) {
  const libro = construirLibroAuditoriaLiquidacionUnificada(liquidacion)
  const contenido = yield* Effect.promise(() => libro.xlsx.writeBuffer())
  return new Uint8Array(contenido)
})

export const construirBlobXlsxLiquidacionUnificada = Effect.fn(
  "export.auditoriaLiquidacionUnificada.construirBlob"
)(function* (liquidacion: LiquidacionAnualUnificada) {
  const bytes = yield* exportarBufferXlsxLiquidacionUnificada(liquidacion)
  return new Blob([bytes], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  })
})

export interface CasillaLeidaAuditoria {
  readonly etapa: string
  readonly concepto: string
  readonly casilla: string | null
  readonly euros: string
  readonly centimos: number
  readonly signo: string
  readonly estadoModelo: string
  readonly fuenteBoe: string | null
}

export interface AuditoriaLiquidacionLeida {
  readonly ejercicio: number
  readonly residencia: string
  readonly estadoModelo100: string
  readonly ordenBoe: string | null
  readonly notaProvisional: string | null
  readonly catalogoIdentidadSha256: string
  readonly sentidoResultado: string
  readonly cuotaLiquidaTotalCentimos: number
  readonly totalPagosACuentaCentimos: number
  readonly cuotaDiferencialCentimos: number
  readonly resultadoDeclaracionCentimos: number
  readonly resultadoSigno: string
  readonly casillas: ReadonlyArray<CasillaLeidaAuditoria>
  readonly fuentesCount: number
  readonly trazaCount: number
}

const textoCelda = (valor: ExcelJS.CellValue): string => {
  if (valor === null || valor === undefined) return ""
  if (typeof valor === "string") return valor
  if (typeof valor === "number" || typeof valor === "boolean") {
    return String(valor)
  }
  if (typeof valor === "object" && "text" in valor) return valor.text
  if (typeof valor === "object" && "result" in valor) {
    return textoCelda(valor.result)
  }
  return String(valor)
}

/** Reabre un fichero XLSX de auditoría unificada y extrae su contenido verificado. */
export const leerAuditoriaLiquidacionUnificada = Effect.fn(
  "export.auditoriaLiquidacionUnificada.leer"
)(function* (bytes: Uint8Array) {
  const libro = new ExcelJS.Workbook()
  yield* Effect.promise(() => libro.xlsx.load(bytes.buffer as ArrayBuffer))

  const hojaResumen = libro.getWorksheet(HOJAS_AUDITORIA_UNIFICADA.resumen)
  const hojaModelo = libro.getWorksheet(HOJAS_AUDITORIA_UNIFICADA.modelo100)
  const hojaTraza = libro.getWorksheet(HOJAS_AUDITORIA_UNIFICADA.traza)
  const hojaFuentes = libro.getWorksheet(HOJAS_AUDITORIA_UNIFICADA.fuentes)
  if (
    hojaResumen === undefined ||
    hojaModelo === undefined ||
    hojaTraza === undefined ||
    hojaFuentes === undefined
  ) {
    return yield* Effect.die(
      new Error("Libro de auditoría incompleto: faltan hojas obligatorias.")
    )
  }

  const mapaResumen = new Map<string, string>()
  for (let fila = 2; fila <= hojaResumen.rowCount; fila++) {
    const clave = textoCelda(hojaResumen.getRow(fila).getCell(1).value)
    const valor = textoCelda(hojaResumen.getRow(fila).getCell(2).value)
    if (clave !== "") mapaResumen.set(clave, valor)
  }

  const casillas: Array<CasillaLeidaAuditoria> = []
  for (let fila = 2; fila <= hojaModelo.rowCount; fila++) {
    const r = hojaModelo.getRow(fila)
    const concepto = textoCelda(r.getCell(3).value)
    if (concepto === "") continue
    const casillaTexto = textoCelda(r.getCell(4).value)
    const fuenteTexto = textoCelda(r.getCell(12).value)
    casillas.push({
      etapa: textoCelda(r.getCell(2).value),
      concepto,
      casilla: casillaTexto === "" ? null : casillaTexto,
      euros: textoCelda(r.getCell(6).value),
      centimos: Number(textoCelda(r.getCell(7).value)),
      signo: textoCelda(r.getCell(8).value),
      estadoModelo: textoCelda(r.getCell(11).value),
      fuenteBoe: fuenteTexto === "" ? null : fuenteTexto,
    })
  }

  const ordenBoe = mapaResumen.get("orden_boe_modelo_100") ?? ""
  const notaProvisional = mapaResumen.get("nota_provisional") ?? ""

  return {
    ejercicio: Number(mapaResumen.get("ejercicio")),
    residencia: mapaResumen.get("residencia") ?? "",
    estadoModelo100: mapaResumen.get("estado_modelo_100") ?? "",
    ordenBoe: ordenBoe === "" ? null : ordenBoe,
    notaProvisional: notaProvisional === "" ? null : notaProvisional,
    catalogoIdentidadSha256: mapaResumen.get("catalogo_identidad_sha256") ?? "",
    sentidoResultado: mapaResumen.get("sentido_resultado") ?? "",
    cuotaLiquidaTotalCentimos: Number(
      mapaResumen.get("cuota_liquida_total_centimos")
    ),
    totalPagosACuentaCentimos: Number(
      mapaResumen.get("total_pagos_a_cuenta_centimos")
    ),
    cuotaDiferencialCentimos: Number(
      mapaResumen.get("cuota_diferencial_centimos")
    ),
    resultadoDeclaracionCentimos: Number(
      mapaResumen.get("resultado_declaracion_centimos")
    ),
    resultadoSigno: mapaResumen.get("resultado_signo") ?? "",
    casillas,
    fuentesCount: Math.max(0, hojaFuentes.rowCount - 1),
    trazaCount: Math.max(0, hojaTraza.rowCount - 1),
  } satisfies AuditoriaLiquidacionLeida
})
