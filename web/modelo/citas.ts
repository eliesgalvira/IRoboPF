/**
 * Citas legales que enseña la lente, todas de `ReferenciaLegalBoe`: las de un
 * nodo del grafo tal cual, y las de la simulación de retenciones pasadas por
 * `referenciaBoeConsolidada`. Ninguna se escribe aquí.
 *
 * Una cita se nombra con `origen|índice`, el valor que guarda la URL cuando
 * se abre en la hoja del BOE: `origen` es el id del nodo,
 * `precarga.retenciones` o una hipótesis de la auditoría
 * (`hipotesis:<nodo>:<código>`).
 */
import type { GrafoProcedencia } from "@/lib/dominio/irpf/auditoria/grafo-procedencia"
import type { SimulacionRetencionTrabajo } from "@/lib/dominio/irpf/cuota-diferencial/retencion-trabajo/simulador-retencion-trabajo"
import {
  type ReferenciaLegalBoe,
  referenciaBoeConsolidada,
} from "@/lib/procedencia/consulta-pura"

import { type Auditoria, leerOrigenDeHipotesis } from "./auditoria"
import type { Precargas } from "./motor"

export const ORIGEN_RETENCIONES = "precarga.retenciones"

/** Preceptos que sostienen los pasos de la simulación, sin repetir. */
export const citasDeRetencion = (
  simulacion: SimulacionRetencionTrabajo
): ReadonlyArray<ReferenciaLegalBoe> => {
  const vistas = new Set<string>()
  const citas: Array<ReferenciaLegalBoe> = []
  for (const paso of simulacion.traza) {
    for (const ref of paso.procedencia.referencias) {
      const clave = `${ref.idBoe}|${ref.bloque}|${ref.precepto}`
      if (vistas.has(clave)) continue
      vistas.add(clave)
      citas.push(
        referenciaBoeConsolidada({
          idDocumentoBoe: ref.idBoe,
          bloque: ref.bloque,
          precepto: ref.precepto,
          tituloNorma: ref.norma,
          desde: ref.efectosDesde,
          vigenteEn: `${simulacion.anio}-12-31`,
        })
      )
    }
  }
  return citas
}

export const citasDeOrigen = (
  origen: string,
  grafo: GrafoProcedencia,
  precargas: Precargas,
  auditoria: Auditoria | null
): ReadonlyArray<ReferenciaLegalBoe> => {
  const hipotesis = leerOrigenDeHipotesis(origen)
  if (hipotesis !== null) {
    if (auditoria?._tag !== "Auditada") return []
    return (
      auditoria.resultado.divergenciasRaiz
        .find((d) => d.nodo.id === hipotesis.nodo)
        ?.hipotesis.find((h) => h.codigo === hipotesis.codigo)
        ?.procedenciaLegal ?? []
    )
  }
  if (origen === ORIGEN_RETENCIONES) {
    return precargas.retencion?._tag === "Simulada"
      ? citasDeRetencion(precargas.retencion.simulacion)
      : []
  }
  return (
    grafo.porId[origen as keyof typeof grafo.porId]?.cifra.procedenciaLegal ??
    []
  )
}

/** La cita que nombra `origen|índice`, si existe en esta liquidación. */
export const resolverCita = (
  clave: string,
  grafo: GrafoProcedencia,
  precargas: Precargas,
  auditoria: Auditoria | null
): ReferenciaLegalBoe | null => {
  const corte = clave.lastIndexOf("|")
  if (corte < 0) return null
  const indice = Number(clave.slice(corte + 1))
  return Number.isInteger(indice)
    ? (citasDeOrigen(clave.slice(0, corte), grafo, precargas, auditoria)[
        indice
      ] ?? null)
    : null
}
