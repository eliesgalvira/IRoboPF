import { Schema } from "effect"

/** Etapa de la liquidación del Corte 1 en la que se detiene el cálculo. */
export const EtapaCorte1 = Schema.Literals([
  "hechos",
  "trabajo",
  "integracion",
  "minimos",
  "cuota-general",
  "cuota-ahorro",
  "cuota-integra",
  "deduccion-ceuta-melilla",
  "deducciones-estatales",
  "deducciones-autonomicas",
  "cuota-liquida",
])
export type EtapaCorte1 = typeof EtapaCorte1.Type

/**
 * Los hechos exigen una regla que el Corte 1 todavía no aplica. Ningún
 * importe que dependa de ella se calcula ni se aproxima.
 */
export class ReglaPendienteCorte1 extends Schema.TaggedErrorClass<ReglaPendienteCorte1>()(
  "ReglaPendienteCorte1",
  {
    etapa: EtapaCorte1,
    regla: Schema.Literals([
      "ExencionReinversionRentaVitalicia",
      "RecompraValoresHomogeneos",
      "SaldosPendientesAnteriores2015",
      "ExencionViviendaHabitual",
      "ExencionDividendos",
      "CapitalesCedidosAEntidadVinculada",
      "RendimientosSegurosYCapitalizacion",
      "ReduccionRendimientosIrregulares",
      "DeduccionAutonomicaSinFormula2025",
    ]),
    detalle: Schema.String,
  }
) {}

/**
 * La ley y los hechos declarados no fijan un único importe: hechos
 * contradictorios, un dato que decide la regla y no consta, o una lectura
 * que la norma deja abierta y cambia el resultado.
 */
export class LiquidacionCorte1NoDeterminada extends Schema.TaggedErrorClass<LiquidacionCorte1NoDeterminada>()(
  "LiquidacionCorte1NoDeterminada",
  {
    etapa: EtapaCorte1,
    motivo: Schema.Literals([
      "HechosContradictorios",
      "DevengoFueraDelEjercicio",
      "TransmisionFueraDelPeriodo",
      "AntiguedadNoConsta",
      "FechaAdquisicionNoConsta",
      "RentasDistintasDelTrabajo",
      "SaldoPendienteFueraDePlazo",
      "RepartoRentasCeutaMelilla",
      "RentaCeutaMelillaSinClasificar",
      "DeduccionCeutaMelilla",
      "DeduccionesEstatalesIncompletas",
      "AnualidadesConMinimoPorDescendientes",
    ]),
    detalle: Schema.String,
  }
) {}
