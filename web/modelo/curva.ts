/**
 * La curva del tipo efectivo según el salario, del servicio de dominio de la
 * progresividad en frío (`auditarProgresividadFrio`). La interfaz no rehace
 * ninguna cuenta: lee los desgloses del servicio y los pasa a céntimos.
 *
 * El perfil del servicio es un asalariado sin hijos ni otras rentas, con la
 * cotización del trabajador como gasto y el IRPF total redondeado una vez.
 * Las cifras del caso del ciudadano salen siempre de su liquidación, nunca
 * de esta curva.
 */
import Decimal from "decimal.js"
import { Cause, Effect, Exit } from "effect"

import type { Residencia } from "@/lib/catalogo/esquema"
import {
  type DesgloseLiquidado,
  type PuntoAuditoriaRangoSalarial,
  auditarProgresividadFrio,
  construirPuntosAuditoriaAnioAjustado,
} from "@/lib/dominio/auditoria/auditoria-progresividad-frio"
import type { AnioFiscal } from "@/lib/dominio/normativa/anio-fiscal"

/** Año con el que se compara la curva cuando la hoja no compara con otro. */
export const ANIO_COMPARADO = 2019 as AnioFiscal

export interface Rango {
  readonly minimo: bigint
  readonly maximo: bigint
  readonly paso: bigint
}

/**
 * Tramos del eje de salarios. Cada uno con unos 80 puntos: bastan para que
 * los cambios de pendiente del mínimo y de las reducciones se vean.
 */
const RANGOS: ReadonlyArray<Rango> = [
  { minimo: 1_200_000n, maximo: 9_000_000n, paso: 100_000n },
  { minimo: 1_200_000n, maximo: 15_000_000n, paso: 200_000n },
  { minimo: 1_200_000n, maximo: 30_000_000n, paso: 400_000n },
  { minimo: 1_200_000n, maximo: 60_000_000n, paso: 800_000n },
]

/** El primer rango que deja aire a la derecha de los ingresos del caso. */
export const rangoPara = (ingresos: bigint | null): Rango => {
  const objetivo = ingresos === null ? 0n : (ingresos * 11n) / 10n
  return RANGOS.find((r) => r.maximo >= objetivo) ?? RANGOS[RANGOS.length - 1]!
}

export interface PeticionCurva {
  readonly residencia: Residencia
  readonly ejercicio: AnioFiscal
  /** Año comparado en euros del ejercicio; null si no hay año anterior que comparar. */
  readonly comparado: AnioFiscal | null
  readonly rango: Rango
}

/**
 * Lo que la curva, que conserva el contrato del Excel histórico, no calcula
 * como la hoja en ese año y comunidad; ahí la diferencia no es de redondeo.
 */
export const diferenciasConLaHoja = (
  anio: AnioFiscal,
  residencia: Residencia
): ReadonlyArray<string> => [
  ...(anio <= 2014
    ? ["no aplica la deducción del art. 80 bis para rentas bajas"]
    : []),
  ...(anio === 2018
    ? ["cotiza con el tope de enero (45.014,40 €), sin la subida de agosto"]
    : []),
  ...(residencia === "ceuta" || residencia === "melilla"
    ? ["no aplica la deducción por rentas obtenidas en Ceuta o Melilla"]
    : []),
]

export const anioComparado = (
  ejercicio: AnioFiscal,
  elegidoEnLaHoja: AnioFiscal | null
): AnioFiscal | null => {
  if (elegidoEnLaHoja !== null && elegidoEnLaHoja < ejercicio)
    return elegidoEnLaHoja
  return ANIO_COMPARADO < ejercicio ? ANIO_COMPARADO : null
}

export const clavePeticion = (p: PeticionCurva): string =>
  `${p.residencia}|${p.ejercicio}|${p.comparado ?? "-"}|${p.rango.minimo}|${p.rango.maximo}|${p.rango.paso}`

export interface Desglose {
  readonly salario: bigint
  readonly cotizacionEmpresa: bigint
  readonly costeLaboral: bigint
  readonly cotizacionTrabajador: bigint
  /** Cuota anual del IRPF, redondeada al céntimo por el servicio. */
  readonly irpf: bigint
  /** IRPF antes de redondear, si el servicio lo da. */
  readonly irpfExacto: Decimal | null
  /**
   * Lo que paga quien no está obligado a declarar (un pagador por debajo del
   * umbral): su retención, con el límite del art. 85.3 RIRPF. Igual a `irpf`
   * por encima del umbral.
   */
  readonly irpfSinDeclarar: bigint | null
  readonly neto: bigint
}

export interface PuntoCurva {
  readonly salario: bigint
  readonly actual: Desglose
  /** El año comparado: salario llevado a euros de aquel año y desglose devuelto a euros de hoy. */
  readonly comparado: {
    readonly salarioNominal: bigint
    readonly ajustado: Desglose
  } | null
}

export interface Curva {
  readonly peticion: PeticionCurva
  /** Factor del IPC entre el año comparado y el ejercicio, con los decimales del servicio. */
  readonly factorIpc: Decimal | null
  readonly puntos: ReadonlyArray<PuntoCurva>
}

export type EstadoCurva =
  | { readonly _tag: "Lista"; readonly curva: Curva }
  | {
      readonly _tag: "NoDisponible"
      readonly peticion: PeticionCurva
      /** Lo que dice el motor, tal cual. */
      readonly motivo: string
    }

/**
 * El IRPF del perfil es la cuota anual tras la deducción de la DA 61.ª, la
 * misma cuenta que la cuota resultante de la hoja. El «IRPF final» del
 * simulador además la limita a la retención máxima de la nómina (art. 85.3
 * RIRPF), que solo es el impuesto de quien no está obligado a declarar: se
 * guarda aparte para decirlo donde muerde.
 */
const desglose = (d: DesgloseLiquidado): Desglose => {
  const salario = BigInt(d.salarioBrutoAnualCentimos)
  const cotizacionTrabajador = BigInt(d.cotizacionTrabajadorCentimos)
  const anual = d.irpfCuotaTrasDeduccionSmiCentimos
  const irpf = BigInt(anual ?? d.irpfFinalCentimos)
  const exacto =
    anual === undefined
      ? d.irpfFinalPrecisoEuros
      : d.irpfCuotaTrasDeduccionSmiPrecisoEuros
  return {
    salario,
    cotizacionEmpresa: BigInt(d.cotizacionEmpresarialCentimos),
    costeLaboral: BigInt(d.costeLaboralCentimos),
    cotizacionTrabajador,
    irpf,
    irpfExacto: exacto === undefined ? null : new Decimal(exacto),
    irpfSinDeclarar:
      d.irpfConObligacionDeclararCentimos === undefined
        ? null
        : BigInt(d.irpfConObligacionDeclararCentimos),
    neto: salario - cotizacionTrabajador - irpf,
  }
}

const punto = (
  p: PuntoAuditoriaRangoSalarial,
  conComparado: boolean
): PuntoCurva => ({
  salario: BigInt(p.salarioBrutoAnualCentimos),
  actual: desglose(p.comparacion.referencia),
  comparado: conComparado
    ? {
        salarioNominal: BigInt(
          p.comparacion.comparado.salarioBrutoNominalAnualCentimos
        ),
        ajustado: desglose(p.comparacion.comparado.ajustado),
      }
    : null,
})

const textoDelDefecto = (defecto: unknown): string => {
  if (defecto instanceof Error) return defecto.message
  if (defecto !== null && typeof defecto === "object") {
    const conMotivo = defecto as { motivo?: unknown }
    if (typeof conMotivo.motivo === "string") return conMotivo.motivo
  }
  return String(defecto)
}

/**
 * Los puntos del perfil entre `minimo` y `maximo`. El servicio añade los
 * salarios donde cambia una regla (umbral de obligación de declarar,
 * deducción por SMI). Nunca falla: un ejercicio o una comunidad que el
 * servicio no modela vuelve como `NoDisponible` con su motivo.
 */
export const calcularCurva = Effect.fn("graficas.calcularCurva")(function* (
  peticion: PeticionCurva
) {
  const { rango } = peticion
  const comunes = {
    salarioBrutoAnualMinimoCentimos: Number(rango.minimo),
    salarioBrutoAnualMaximoCentimos: Number(rango.maximo),
    pasoCentimos: Number(rango.paso),
    comunidadAutonoma: peticion.residencia,
  }
  if (peticion.comparado === null) {
    const salida = yield* Effect.exit(
      construirPuntosAuditoriaAnioAjustado({
        ...comunes,
        anio: peticion.ejercicio,
        anioReferencia: peticion.ejercicio,
      })
    )
    if (Exit.isFailure(salida))
      return {
        _tag: "NoDisponible",
        peticion,
        motivo: textoDelDefecto(Cause.squash(salida.cause)),
      } satisfies EstadoCurva as EstadoCurva
    return {
      _tag: "Lista",
      curva: {
        peticion,
        factorIpc: null,
        puntos: salida.value.map((p) => punto(p, false)),
      },
    } satisfies EstadoCurva as EstadoCurva
  }
  const salida = yield* Effect.exit(
    auditarProgresividadFrio(
      {
        ...comunes,
        perfil: "legacy-progresividad-frio",
        anioComparado: peticion.comparado,
        anioReferencia: peticion.ejercicio,
      },
      { modo: "canonico" }
    )
  )
  if (Exit.isFailure(salida))
    return {
      _tag: "NoDisponible",
      peticion,
      motivo: textoDelDefecto(Cause.squash(salida.cause)),
    } satisfies EstadoCurva as EstadoCurva
  const puntos = salida.value.auditoria.puntos
  return {
    _tag: "Lista",
    curva: {
      peticion,
      factorIpc:
        puntos[0] === undefined
          ? null
          : new Decimal(puntos[0].comparacion.factorIpc),
      puntos: puntos.map((p) => punto(p, true)),
    },
  } satisfies EstadoCurva as EstadoCurva
})

/** El perfil en unos ingresos concretos: un rango de un solo punto. */
export const perfilEn = (
  peticion: Omit<PeticionCurva, "rango">,
  ingresos: bigint
) =>
  calcularCurva({
    ...peticion,
    rango: { minimo: ingresos, maximo: ingresos, paso: 100n },
  })

// ─── Lecturas de un punto ────────────────────────────────────────────────────

/** Tipo efectivo en por ciento: IRPF entre salario bruto, sin redondear. */
export const tipoEfectivo = (d: Desglose): Decimal =>
  d.salario === 0n
    ? new Decimal(0)
    : new Decimal(d.irpf.toString()).div(d.salario.toString()).mul(100)

/** IRPF de hoy menos IRPF del año comparado en euros de hoy, en céntimos. */
export const diferenciaIrpf = (p: PuntoCurva): bigint | null =>
  p.comparado === null ? null : p.actual.irpf - p.comparado.ajustado.irpf

/**
 * Los puntos de la curva con el del caso intercalado en su sitio, para que
 * el cursor pueda pararse justo en los ingresos del caso.
 */
export const conPunto = (
  puntos: ReadonlyArray<PuntoCurva>,
  extra: PuntoCurva | null
): ReadonlyArray<PuntoCurva> => {
  if (extra === null || puntos.some((p) => p.salario === extra.salario))
    return puntos
  const antes = puntos.filter((p) => p.salario < extra.salario)
  const despues = puntos.filter((p) => p.salario > extra.salario)
  // Fuera del rango no se intercala: la curva no se alarga por un punto suelto.
  if (antes.length === 0 || despues.length === 0) return puntos
  return [...antes, extra, ...despues]
}

/**
 * Las dos cuentas redondean distinto: el servicio redondea el IRPF total una
 * vez y la liquidación del modelo 100 redondea casilla a casilla (cuotas
 * íntegras, líquidas y resultante). Entre las dos no caben más de unos pocos
 * céntimos; la prueba de paridad lo mide en todo el rango.
 */
export const TOLERANCIA_REDONDEO = 5n

/** El caso paga lo mismo que el perfil con sus mismos ingresos. */
export const caeEnLaCurva = (cuotaCaso: bigint, perfil: Desglose): boolean => {
  const d = cuotaCaso - perfil.irpf
  return (d < 0n ? -d : d) <= TOLERANCIA_REDONDEO
}
