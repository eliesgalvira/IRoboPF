// Catálogo de perfiles de actividad: atributos fiscales que deciden el IVA
// soportado, la retención y la obligación de pago fraccionado. Sin códigos
// IAE: ninguno está verificado en la custodia.
import { RIRPF_A110_1_B, RIRPF_A110_1_C } from "./datos-modulos"
import {
  LIRPF_A99_OBLIGADOS,
  RIRPF_A109_DISPENSA,
} from "./datos-pagos-a-cuenta"
import {
  LIVA_EXENCION_SANITARIA,
  LIVA_SIN_DERECHO_A_DEDUCIR,
} from "./datos-rendimiento"
import type { EvidenciaId } from "./evidencia"
import type { Naturaleza } from "./modelo-130"
import type { RegimenIva } from "./rendimiento-neto"

export interface PerfilActividad {
  readonly id:
    | "sanitaria-exenta-iva"
    | "profesional-sujeta-iva"
    | "empresarial-sujeta-iva"
    | "empresarial-modulos"
    | "agricola-modulos"
  readonly descripcion: string
  readonly naturaleza: Naturaleza
  readonly regimenIva: RegimenIva
  // `segun-pagador`: retienen las entidades y quienes pagan en el ejercicio
  // de una actividad (art. 99.2 LIRPF); un cliente particular no retiene.
  readonly retencion: "segun-pagador" | "sin-retencion-por-la-actividad"
  // `dispensable`: sin pago fraccionado si ≥ 70 % de los ingresos tuvo
  // retención (art. 109.2 RIRPF).
  readonly pagoFraccionado: "dispensable" | "obligatorio"
  readonly fundamentos: ReadonlyArray<EvidenciaId>
  readonly notas: ReadonlyArray<string>
}

export const SANITARIA_EXENTA_IVA: PerfilActividad = {
  id: "sanitaria-exenta-iva",
  descripcion:
    "Actividad sanitaria exenta de IVA (asistencia a personas físicas)",
  naturaleza: "profesional",
  regimenIva: "exenta-sin-deduccion",
  retencion: "segun-pagador",
  pagoFraccionado: "dispensable",
  fundamentos: [
    LIVA_EXENCION_SANITARIA.id,
    LIVA_SIN_DERECHO_A_DEDUCIR.id,
    LIRPF_A99_OBLIGADOS.id,
    RIRPF_A109_DISPENSA.id,
  ],
  notas: [
    "La exención del art. 20.Uno.3.º LIVA se aplica sea quien sea el destinatario: también al facturar a una entidad o a una empresa.",
    "Sin derecho a deducir (art. 94.Uno.1.º a) LIVA), el IVA soportado se suma al gasto y al valor amortizable.",
    "Clientes particulares: sin retención. Entidades y empresas: 15 %, o 7 % en el año de inicio y los dos siguientes.",
    "Operaciones no sanitarias (venta de productos, formación) no están exentas por este artículo; la prorrata no está modelada.",
  ],
}

export const PROFESIONAL_SUJETA_IVA: PerfilActividad = {
  id: "profesional-sujeta-iva",
  descripcion: "Actividad profesional sujeta y no exenta de IVA",
  naturaleza: "profesional",
  regimenIva: "con-deduccion-plena",
  retencion: "segun-pagador",
  pagoFraccionado: "dispensable",
  fundamentos: [LIRPF_A99_OBLIGADOS.id, RIRPF_A109_DISPENSA.id],
  notas: [
    "IVA soportado deducible en el impuesto: no es gasto del IRPF.",
    "Prorrata y regímenes especiales del IVA fuera de alcance.",
  ],
}

export const EMPRESARIAL_SUJETA_IVA: PerfilActividad = {
  id: "empresarial-sujeta-iva",
  descripcion:
    "Actividad empresarial en estimación directa, régimen general del IVA",
  naturaleza: "empresarial",
  regimenIva: "con-deduccion-plena",
  retencion: "sin-retencion-por-la-actividad",
  pagoFraccionado: "obligatorio",
  fundamentos: [RIRPF_A109_DISPENSA.id],
  notas: [
    "La dispensa del art. 109.2 RIRPF solo alcanza a actividades profesionales.",
    "Recargo de equivalencia, módulos y retenciones empresariales (arrendamientos, agrarias) fuera de alcance.",
  ],
}

export const EMPRESARIAL_MODULOS: PerfilActividad = {
  id: "empresarial-modulos",
  descripcion: "Actividad empresarial en estimación objetiva (módulos Anexo II)",
  naturaleza: "empresarial",
  regimenIva: "con-deduccion-plena",
  retencion: "sin-retencion-por-la-actividad",
  pagoFraccionado: "obligatorio",
  fundamentos: [RIRPF_A110_1_B.id],
  notas: [
    "Pago fraccionado trimestral por modelo 131 (art. 110.1.b RIRPF: 4 %, 3 % o 2 % según personal asalariado).",
  ],
}

export const AGRICOLA_MODULOS: PerfilActividad = {
  id: "agricola-modulos",
  descripcion: "Actividad agrícola en estimación objetiva (módulos Anexo I)",
  naturaleza: "empresarial",
  regimenIva: "con-deduccion-plena",
  retencion: "segun-pagador",
  pagoFraccionado: "obligatorio",
  fundamentos: [RIRPF_A110_1_C.id],
  notas: [
    "Pago fraccionado trimestral por modelo 131 (art. 110.1.c RIRPF: 2 % de los ingresos del trimestre).",
  ],
}

export const PERFILES_ACTIVIDAD: ReadonlyArray<PerfilActividad> = [
  SANITARIA_EXENTA_IVA,
  PROFESIONAL_SUJETA_IVA,
  EMPRESARIAL_SUJETA_IVA,
  EMPRESARIAL_MODULOS,
  AGRICOLA_MODULOS,
]
