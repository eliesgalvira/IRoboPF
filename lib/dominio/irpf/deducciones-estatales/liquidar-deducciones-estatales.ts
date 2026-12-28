import Decimal from "decimal.js"
import { Effect, Schema } from "effect"

import { calcularAlquilerVivienda } from "./alquiler-vivienda"
import { calcularDonativos } from "./donativos"
import { calcularEficienciaEnergetica } from "./eficiencia-energetica"
import { calcularEmpresasNuevaCreacion } from "./empresas-nueva-creacion"
import { EntradaDeduccionesEstatales } from "./entrada"
import { autoconsumo2026, type EvidenciaBoe } from "./evidencias"
import {
  aplicarComprobacionPatrimonialArt70,
  calcularAutoconsumo2026,
  calcularCuentaAhorroEmpresa,
  calcularInversionEmpresarial,
  calcularPatrimonioHistorico,
} from "./otras-deducciones-estatales"
import { evidenciasSuelo } from "./reparto"
import {
  CERO,
  desdeCentimos,
  type ArrastreRehabilitacion,
  type ClaveDeduccion,
  type GrupoAplicacion,
  type ResultadoDeduccion,
} from "./resultado"
import {
  estadoConjunto,
  paso,
  type EstadoVerificacion,
  type Interpretacion,
  type PasoDeduccion,
  type Vigencia,
} from "./traza"
import { calcularVehiculosElectricos } from "./vehiculos-electricos"
import { calcularViviendaHabitual } from "./vivienda-habitual"

// Aplicación de las deducciones estatales sobre las cuotas íntegras (arts. 67
// y 77 LIRPF). Cada gravamen resta sus deducciones en el orden legal y no baja
// de cero.

export type GrupoGravamen = GrupoAplicacion | "articulo-77-1"

export interface TramoAplicado {
  readonly grupo: GrupoGravamen
  readonly deducibleCentimos: number
  readonly aplicadoCentimos: number
  /** Lo que no cabe en la cuota. Las deducciones de este módulo no lo arrastran. */
  readonly noAplicadoCentimos: number
}

export interface Gravamen {
  readonly cuotaIntegraCentimos: number
  readonly tramos: ReadonlyArray<TramoAplicado>
  readonly cuotaResultanteCentimos: number
}

export interface NoModelada {
  readonly referencia: string
  readonly motivo: string
  readonly evidencia: EvidenciaBoe | null
}

export type LiquidacionDeduccionesEstatales =
  | {
      readonly _tag: "Aplicada"
      readonly ejercicio: number
      readonly deducciones: ReadonlyArray<ResultadoDeduccion>
      readonly estatal: Gravamen
      readonly autonomica: Gravamen
      readonly pasos: ReadonlyArray<PasoDeduccion>
      readonly arrastreRehabilitacion: ArrastreRehabilitacion | null
      readonly noModeladas: ReadonlyArray<NoModelada>
      readonly estado: EstadoVerificacion
    }
  | {
      /** Alguna deducción no queda determinada por la norma: no hay cuota. */
      readonly _tag: "Incompleta"
      readonly ejercicio: number
      readonly deducciones: ReadonlyArray<ResultadoDeduccion>
      readonly causas: ReadonlyArray<{
        readonly clave: ClaveDeduccion
        readonly causa: string
      }>
      readonly noModeladas: ReadonlyArray<NoModelada>
    }

export const noModeladas = (ejercicio: number): ReadonlyArray<NoModelada> => [
  {
    referencia: "Art. 68.4 LIRPF",
    motivo:
      "Rentas obtenidas en Ceuta y Melilla: las calcula F7 y entran en `ceutaYMelilla`.",
    evidencia: null,
  },
  ...(ejercicio === 2026
    ? [
        {
          referencia: "DA 62.ª LIRPF (RDL 7/2026)",
          motivo:
            "Autoconsumo eléctrico renovable en 2026: modelado por modalidad única; la concurrencia simultánea del 10 % y 20 % sobre la misma base queda `Pendiente` por ambigüedad normativa.",
          evidencia: autoconsumo2026,
        },
      ]
    : []),
]

const estatalDe = (r: ResultadoDeduccion, grupo: GrupoAplicacion): number =>
  r._tag === "Calculada" && r.grupo === grupo ? r.estatal.centimos : 0

const autonomicaDe = (r: ResultadoDeduccion): number =>
  r._tag === "Calculada" ? r.autonomica.centimos : 0

/** Resta los tramos en orden: cada uno absorbe lo que deja el anterior. */
const aplicarTramos = (
  cuotaIntegraCentimos: number,
  deducibles: ReadonlyArray<{
    readonly grupo: GrupoGravamen
    readonly centimos: number
  }>
): Gravamen => {
  const { restante, tramos } = deducibles.reduce<{
    readonly restante: number
    readonly tramos: ReadonlyArray<TramoAplicado>
  }>(
    (estado, { grupo, centimos }) => {
      const aplicado = Math.min(estado.restante, centimos)
      return {
        restante: estado.restante - aplicado,
        tramos: [
          ...estado.tramos,
          {
            grupo,
            deducibleCentimos: centimos,
            aplicadoCentimos: aplicado,
            noAplicadoCentimos: centimos - aplicado,
          },
        ],
      }
    },
    { restante: cuotaIntegraCentimos, tramos: [] }
  )
  return { cuotaIntegraCentimos, tramos, cuotaResultanteCentimos: restante }
}

const euros = (centimos: number): string => desdeCentimos(centimos).toFixed(2)

const formulaTramo = (antes: number, tramo: TramoAplicado): string =>
  `max(0, ${euros(antes)} − ${euros(tramo.deducibleCentimos)}) = ${euros(antes - tramo.aplicadoCentimos)}`

const interpretacionesBases = (
  entrada: EntradaDeduccionesEstatales
): ReadonlyArray<Interpretacion> =>
  entrada.bases.imponibleGeneralCentimos < 0 ||
  entrada.bases.liquidableGeneralCentimos < 0
    ? [
        {
          id: "bases-generales-negativas",
          regla:
            "Base imponible = general + ahorro, con la general negativa sumada tal cual; base liquidable del art. 69.1 = max(0, general) + ahorro.",
          motivo:
            "Los arts. 68.7, 68.6 y 69.1 citan «la base imponible» y «la base liquidable» sin decir cómo cuenta una parte general negativa.",
        },
      ]
    : []

export const aplicarDeduccionesEstatales = (
  entrada: EntradaDeduccionesEstatales
): LiquidacionDeduccionesEstatales => {
  const { ejercicio, bases } = entrada
  const baseImponible = desdeCentimos(
    bases.imponibleGeneralCentimos + bases.imponibleAhorroCentimos
  )
  const baseLiquidable = Decimal.max(
    CERO,
    desdeCentimos(bases.liquidableGeneralCentimos)
  ).plus(desdeCentimos(bases.liquidableAhorroCentimos))

  const viviendaRes =
    entrada.viviendaHabitual === null
      ? null
      : calcularViviendaHabitual(ejercicio, entrada.viviendaHabitual)
  const patrimonioRes =
    entrada.patrimonioHistorico == null
      ? null
      : calcularPatrimonioHistorico(
          ejercicio,
          baseLiquidable,
          entrada.patrimonioHistorico
        )
  const cuentaAhorroRes =
    entrada.cuentaAhorroEmpresa == null
      ? null
      : calcularCuentaAhorroEmpresa(ejercicio, entrada.cuentaAhorroEmpresa)
  const empresasRes =
    entrada.empresasNuevaCreacion.length === 0
      ? null
      : calcularEmpresasNuevaCreacion(ejercicio, entrada.empresasNuevaCreacion)

  const cuotaIntegraTotalBig =
    BigInt(entrada.cuotasIntegras.estatalCentimos) +
    BigInt(entrada.cuotasIntegras.autonomicaCentimos)
  const totalDeduccionBig = (r: ResultadoDeduccion | null): bigint =>
    r?._tag === "Calculada"
      ? BigInt(r.estatal.centimos) + BigInt(r.autonomica.centimos)
      : 0n
  // Art. 69.2 LIRPF: la cuota íntegra total se minora en vivienda habitual
  // (DT 18.ª / art. 68.1 hasta 2012), empresas de nueva creación (art. 68.1)
  // y patrimonio histórico (art. 68.5) antes de aplicar el límite del 25 % / 50 %.
  const cuotaMinoradaArt692Big =
    cuotaIntegraTotalBig -
    totalDeduccionBig(viviendaRes) -
    totalDeduccionBig(empresasRes) -
    totalDeduccionBig(patrimonioRes)
  const cuotaMinoradaArt692 =
    cuotaMinoradaArt692Big > 0n ? Number(cuotaMinoradaArt692Big) : 0
  const inversionEmpresarialRes =
    entrada.inversionEmpresarial == null
      ? null
      : calcularInversionEmpresarial(
          ejercicio,
          cuotaMinoradaArt692,
          entrada.inversionEmpresarial
        )
  const autoconsumoRes =
    entrada.autoconsumo2026 == null
      ? null
      : calcularAutoconsumo2026(ejercicio, entrada.autoconsumo2026)

  const deduccionesPrevias: ReadonlyArray<ResultadoDeduccion> = [
    ...(viviendaRes === null ? [] : [viviendaRes]),
    ...(entrada.alquilerViviendaHabitual === null
      ? []
      : [
          calcularAlquilerVivienda(
            ejercicio,
            baseImponible,
            entrada.alquilerViviendaHabitual
          ),
        ]),
    ...(entrada.donativos === null
      ? []
      : [calcularDonativos(ejercicio, baseLiquidable, entrada.donativos)]),
    ...(empresasRes === null ? [] : [empresasRes]),
    ...(patrimonioRes === null ? [] : [patrimonioRes]),
    ...(cuentaAhorroRes === null ? [] : [cuentaAhorroRes]),
    ...(inversionEmpresarialRes === null ? [] : [inversionEmpresarialRes]),
    ...(entrada.eficienciaEnergetica === null
      ? []
      : [
          calcularEficienciaEnergetica(ejercicio, entrada.eficienciaEnergetica),
        ]),
    ...(entrada.vehiculosElectricos === null
      ? []
      : [calcularVehiculosElectricos(ejercicio, entrada.vehiculosElectricos)]),
    ...(autoconsumoRes === null ? [] : [autoconsumoRes]),
  ]

  const basesSujetasArt70 =
    (entrada.viviendaHabitual?.inversiones.reduce(
      (s, i) => s + i.cantidadesCentimos,
      0
    ) ?? 0) +
    (ejercicio <= 2014
      ? (entrada.cuentaAhorroEmpresa?.aportacionesCentimos ?? 0)
      : 0) +
    entrada.empresasNuevaCreacion.reduce((s, e) => s + e.importeCentimos, 0)

  const deducciones =
    entrada.comprobacionPatrimonial == null
      ? deduccionesPrevias
      : aplicarComprobacionPatrimonialArt70({
          ejercicio,
          comprobacion: entrada.comprobacionPatrimonial,
          basesInversionSujetasCentimos: basesSujetasArt70,
          deducciones: deduccionesPrevias,
        })
  const sinModelar = noModeladas(ejercicio)

  const pendientes = deducciones.flatMap((r) =>
    r._tag === "Pendiente" ? [{ clave: r.clave, causa: r.causa }] : []
  )
  if (pendientes.length > 0) {
    return {
      _tag: "Incompleta",
      ejercicio,
      deducciones,
      causas: pendientes,
      noModeladas: sinModelar,
    }
  }

  const ceutaEstatal = entrada.ceutaYMelilla?.estatalCentimos ?? 0
  const ceutaAutonomica = entrada.ceutaYMelilla?.autonomicaCentimos ?? 0
  const sumaEstatal = (grupo: GrupoAplicacion) =>
    deducciones.reduce((t, r) => t + estatalDe(r, grupo), 0)
  const estatal = aplicarTramos(entrada.cuotasIntegras.estatalCentimos, [
    {
      grupo: "articulo-67-1",
      centimos:
        sumaEstatal("articulo-67-1") +
        ceutaEstatal +
        entrada.ajenas.articulo68EstatalCentimos,
    },
    {
      grupo: "disposiciones-adicionales",
      centimos: sumaEstatal("disposiciones-adicionales"),
    },
  ])
  const autonomica = aplicarTramos(entrada.cuotasIntegras.autonomicaCentimos, [
    {
      grupo: "articulo-77-1",
      centimos:
        deducciones.reduce((t, r) => t + autonomicaDe(r), 0) +
        ceutaAutonomica +
        entrada.ajenas.articulo68AutonomicaCentimos +
        entrada.ajenas.autonomicasCentimos,
    },
  ])

  const suelo = evidenciasSuelo(ejercicio)
  const vigencia: Vigencia = {
    ejercicio,
    redaccion: "Arts. 67 y 77 LIRPF vigentes a 31 de diciembre del ejercicio",
    efectosDesde: null,
    efectosHasta: null,
    historial: [],
  }
  const ordenDisposiciones = deducciones.flatMap((r) =>
    r.pasos.filter((p) => p.id.endsWith(".orden")).flatMap((p) => p.evidencias)
  )
  const interpretaciones = interpretacionesBases(entrada)
  const [tramo671, tramoDisposiciones] = estatal.tramos
  const [tramo771] = autonomica.tramos
  const pasos: ReadonlyArray<PasoDeduccion> = [
    paso({
      id: "cuota-estatal.articulo-67-1",
      descripcion:
        "Cuota íntegra estatal menos las deducciones del art. 68 y sus regímenes transitorios (art. 67)",
      formula: formulaTramo(estatal.cuotaIntegraCentimos, tramo671),
      resultado: euros(
        estatal.cuotaIntegraCentimos - tramo671.aplicadoCentimos
      ),
      evidencias: [suelo.estatal],
      interpretaciones,
      vigencia,
    }),
    paso({
      id: "cuota-estatal.disposiciones-adicionales",
      descripcion:
        "Después, las deducciones de las DA 50.ª y 58.ª, sin bajar de cero",
      formula: formulaTramo(
        estatal.cuotaIntegraCentimos - tramo671.aplicadoCentimos,
        tramoDisposiciones
      ),
      resultado: euros(estatal.cuotaResultanteCentimos),
      evidencias: [suelo.estatal, ...ordenDisposiciones],
      interpretaciones,
      vigencia,
    }),
    paso({
      id: "cuota-autonomica.articulo-77-1",
      descripcion:
        "Cuota íntegra autonómica menos el tramo autonómico de las deducciones del art. 68 y las autonómicas (art. 77)",
      formula: formulaTramo(autonomica.cuotaIntegraCentimos, tramo771),
      resultado: euros(autonomica.cuotaResultanteCentimos),
      evidencias: [suelo.autonomica],
      interpretaciones,
      vigencia,
    }),
  ]

  const eficiencia = deducciones.find(
    (r) => r.clave === "eficiencia-energetica"
  )
  return {
    _tag: "Aplicada",
    ejercicio,
    deducciones,
    estatal,
    autonomica,
    pasos,
    arrastreRehabilitacion:
      eficiencia?._tag === "Calculada" ? eficiencia.arrastre : null,
    noModeladas: sinModelar,
    estado: estadoConjunto([...deducciones.flatMap((r) => r.pasos), ...pasos]),
  }
}

/** Decodifica la entrada y aplica las deducciones. */
export const liquidarDeduccionesEstatales = (entrada: unknown) =>
  Schema.decodeUnknownEffect(EntradaDeduccionesEstatales)(entrada).pipe(
    Effect.map(aplicarDeduccionesEstatales)
  )
