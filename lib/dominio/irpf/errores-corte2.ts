import { Schema } from "effect"

/** Etapa propia del Corte 2 en la que se detiene el cálculo. */
export const EtapaCorte2 = Schema.Literals([
  "hechos",
  "actividad",
  "reta",
  "reducciones-actividad",
  "pagos-a-cuenta",
  "cuota-diferencial",
])
export type EtapaCorte2 = typeof EtapaCorte2.Type

/**
 * La actividad económica exige una regla que el Corte 2 todavía no aplica.
 * Ningún importe que dependa de ella se calcula ni se aproxima.
 */
export class ReglaPendienteCorte2 extends Schema.TaggedErrorClass<ReglaPendienteCorte2>()(
  "ReglaPendienteCorte2",
  {
    etapa: EtapaCorte2,
    regla: Schema.Literals([
      "AtribucionRentas",
      "ActividadCeutaMelilla",
      "ReduccionDependienteConTrabajo",
      "ReduccionRentasBajasConTrabajo",
      "RegularizacionRetaFueraDeEjercicio",
      "SupuestoFueraDelModuloAutonomos",
      "SupuestoCuotaDiferencialNoSoportado",
    ]),
    detalle: Schema.String,
  }
) {}

/**
 * La ley y los hechos declarados no fijan un único importe de la actividad
 * o de los pagos a cuenta: faltan datos, se contradicen, o una lectura que
 * la norma deja abierta cambia el resultado.
 */
export class LiquidacionCorte2NoDeterminada extends Schema.TaggedErrorClass<LiquidacionCorte2NoDeterminada>()(
  "LiquidacionCorte2NoDeterminada",
  {
    etapa: EtapaCorte2,
    motivo: Schema.Literals([
      "DatosIncompletos",
      "HechosContradictorios",
      "ImporteConFraccionDeCentimo",
      "RedondeoEncadenado",
      "RentasDistintasDeLaActividad",
      "RentasDistintasDelTrabajo",
      "EntradaCuotaDiferencialInvalida",
    ]),
    detalle: Schema.String,
  }
) {}
