import Decimal from "decimal.js"
import { Effect, Schema } from "effect"

import {
  type AplicacionId,
  type ConceptoMinimo,
  type CuantiasMinimos,
  Gravamen,
  type Residencia,
} from "../../../catalogo/esquema"
import { centimosAEuros } from "../../dinero/importe-monetario"
import type { AnioFiscal } from "../../normativa/anio-fiscal"
import type { DiscapacidadFiscal } from "../caso-fiscal-anual"
import {
  type PeriodoCivil,
  validarPeriodosEnEjercicio,
} from "../cuota-general/anualidades-alimentos"
import {
  cuantizar,
  diasDesdeInicioDelAnio,
  esAnterior,
  euros,
  fechaDevengo,
  type Devengo,
  type FechaCivil,
  type Paso,
  type PasoCuantizado,
  type ReferenciaNormativa,
} from "../trabajo/traza-normativa"
import {
  type BasesLiquidables,
  centimosDe,
  type CuantiasMinimosResueltas,
  fechaCivilDevengo,
  type NormasComunesMinimos,
  type NormativaMinimos,
  REFERENCIAS_GRAVAMEN_AUTONOMICO,
  resolverNormativaMinimos,
} from "./normativa-minimos"

/**
 * Datos de un descendiente o ascendiente a la fecha de devengo (art. 61.3.ª)
 * o, si falleció en el ejercicio, a la fecha de su fallecimiento.
 */
interface FamiliarMinimo {
  /** Edad cumplida. «Superior a 65» y «mayor de 75» se leen como cumplidos. */
  readonly edad: number
  readonly discapacidad: DiscapacidadFiscal
  readonly rentasAnualesExcluidasExentasCentimos: number
  /**
   * Rentas brutas anuales del familiar en céntimos cuando una deducción
   * autonómica fija un umbral de renta bruta (p. ej. DL Cantabria 62/2008,
   * art. 2.2.b: ≤ 6.000 € brutos) distinto de la renta neta de los arts. 58/59.
   */
  readonly rentasBrutasAnualesCentimos?: number
  /** Presenta declaración por el IRPF con rentas superiores a 1.800 € (61.2.ª). */
  readonly presentaDeclaracionConRentasSuperioresA1800: boolean
  /**
   * Contribuyentes con igual derecho al mínimo por este familiar, incluido el
   * propio (61.1.ª). El reparto entre grados de parentesco distintos queda
   * fuera: se declara el número ya resuelto.
   */
  readonly titulares: number
}

export interface DescendienteMinimo extends FamiliarMinimo {
  readonly convive: boolean
  /**
   * Días efectivos de convivencia en el año natural (p. ej. requisito de > 183
   * días del DL Cantabria 62/2008, art. 2.2.a en mayores de 3 años).
   */
  readonly diasConvivencia?: number
  /**
   * Períodos efectivos de convivencia con el contribuyente dentro del período
   * impositivo (p. ej. custodia compartida, STS 1054/2026). Si se declara,
   * debe ser coherente con `convive` y no contener solapamientos internos.
   */
  readonly periodosConvivencia?: ReadonlyArray<PeriodoCivil>
  readonly fallecidoEnElEjercicio: boolean
  /** Adopción o acogimiento: ejercicio de inscripción en el Registro Civil. */
  readonly adopcionOAcogimiento: {
    readonly ejercicioInscripcion: number
  } | null
  /**
   * Ordena a los descendientes de igual edad cumplida. `null` si no consta:
   * entonces un empate que cambie el importe no se liquida.
   */
  readonly fechaNacimiento: FechaCivil | null
}

export interface AscendienteMinimo extends FamiliarMinimo {
  /** Días de convivencia con el contribuyente en el período que mide la 61.5.ª. */
  readonly diasConvivencia: number
  readonly fallecimiento: FechaCivil | null
}

export interface HechosMinimoPersonalFamiliar {
  readonly ejercicio: AnioFiscal
  readonly residencia: Residencia
  readonly devengo: Devengo
  readonly contribuyente: {
    readonly edad: number
    readonly discapacidad: DiscapacidadFiscal
  }
  readonly descendientes: ReadonlyArray<DescendienteMinimo>
  readonly ascendientes: ReadonlyArray<AscendienteMinimo>
  /** Bases liquidables del art. 50, antes del mínimo. */
  readonly basesLiquidables: BasesLiquidables
}

/** Cuantía del catálogo C1 que compone un sumando. */
export interface CuantiaCatalogo {
  readonly aplicacion: AplicacionId
  /** «generalMayor65»: mínimo general incrementado por edad (Illes Balears desde 2015). */
  readonly concepto: ConceptoMinimo | "generalMayor65"
}

/** Sumando del mínimo antes de cuantizar: el prorrateo deja fracciones de céntimo. */
export interface SumandoMinimo {
  readonly concepto: string
  readonly exacto: Decimal
  readonly operacion: string
  /** Cuantías del catálogo de las que sale; vacío en la cuantía fija de la 61.4.ª. */
  readonly cuantias: ReadonlyArray<CuantiaCatalogo>
  /** Normas comunes que deciden o modulan el sumando. */
  readonly referencias: ReadonlyArray<ReferenciaNormativa>
}

export interface Exclusion {
  readonly familiar: "descendiente" | "ascendiente"
  readonly indice: number
  readonly motivo: string
  readonly referencias: ReadonlyArray<ReferenciaNormativa>
}

export interface LecturaPendienteAplicada {
  readonly concepto: string
  readonly motivo: string
  readonly gravamen: Gravamen
}

export interface MinimoGravamen {
  readonly gravamen: Gravamen
  readonly cuantias: CuantiasMinimosResueltas
  readonly sumandos: ReadonlyArray<SumandoMinimo>
  readonly total: PasoCuantizado
  /** Art. 56.2: parte del mínimo en cada base y parte sin base que absorber. */
  readonly reparto: {
    readonly general: Paso
    readonly ahorro: Paso
    readonly sinAplicar: Paso
  }
}

export interface MinimoPersonalFamiliarCalculado {
  readonly hechos: HechosMinimoPersonalFamiliar
  /** Cuantías de C1 con la identidad del catálogo, su cierre y procedencia. */
  readonly normativa: NormativaMinimos
  readonly exclusiones: ReadonlyArray<Exclusion>
  readonly estatal: MinimoGravamen
  readonly autonomico: MinimoGravamen
  /** Entrada de `calcularCuotasAhorro` (F2): el reparto del art. 56.2 lo repite la cuota. */
  readonly minimoPersonalYFamiliarCentimos: {
    readonly estatal: number
    readonly autonomico: number
  }
  /** Reglas aplicadas sin fuente primaria cotejada. Vacío si todo el cálculo está verificado. */
  readonly pendientes: ReadonlyArray<LecturaPendienteAplicada>
}

/**
 * Dos o más descendientes vivos con la misma edad cumplida y sin fecha de
 * nacimiento que los ordene (o nacidos el mismo día) ocupan puestos del art.
 * 58.1 con cuantías distintas y tienen titulares distintos: el orden cambia
 * el importe y no se liquida.
 */
export class OrdenDescendientesNoDeterminado extends Schema.TaggedErrorClass<OrdenDescendientesNoDeterminado>()(
  "OrdenDescendientesNoDeterminado",
  {
    gravamen: Gravamen,
    edad: Schema.Number,
    /** Índices de entrada de los descendientes empatados. */
    descendientes: Schema.Array(Schema.Number),
  }
) {}

const ORDINALES = [
  ["primero", "descendientes.primero"],
  ["segundo", "descendientes.segundo"],
  ["tercero", "descendientes.tercero"],
  ["cuarto y siguientes", "descendientes.cuarto_y_siguientes"],
] as const satisfies ReadonlyArray<readonly [string, ConceptoMinimo]>

const conceptoOrdinal = (orden: number) => ORDINALES[Math.min(orden, 3)]![1]

const pendiente = (
  ejercicio: AnioFiscal,
  bloque: string,
  cita: string,
  motivo: string
): ReferenciaNormativa => ({
  norma: "BOE-A-2006-20764",
  cita,
  bloque,
  redaccion: ejercicio <= 2014 ? "BOE-A-2010-19703" : "BOE-A-2014-12327",
  vigenteDesde: ejercicio <= 2014 ? "2011-01-12" : "2015-01-01",
  ejercicios: { desde: ejercicio, hasta: ejercicio },
  verificacion: { estado: "pendiente_verificacion", motivo },
})

const MOTIVO_DISCAPACIDAD_FALLECIDO =
  "El art. 60.2 da el mínimo por discapacidad del familiar que genera derecho al mínimo por descendientes o ascendientes, y la 61.4.ª hace que el fallecido lo genere. Se aplica la cuantía íntegra con la discapacidad a la fecha del fallecimiento; esa lectura no está cotejada con doctrina administrativa."
const MOTIVO_FALLECIMIENTO_AUTONOMICO =
  "La norma autonómica sustituye las cuantías de este grupo, pero no regula el fallecimiento. El gravamen autonómico aplica la cuantía fija de la 61.4.ª estatal; ninguna fuente primaria del corte confirma que no deba usarse la cuantía autonómica."

const sumar = (sumandos: ReadonlyArray<SumandoMinimo>) =>
  sumandos.reduce((total, s) => total.plus(s.exacto), new Decimal(0))

const prorratear = (centimos: number, titulares: number) =>
  centimosAEuros(centimos).div(titulares)

const operacionProrrateo = (centimos: number, titulares: number) =>
  titulares === 1 ? euros(centimos) : `${euros(centimos)} / ${titulares}`

const tieneDiscapacidad = (discapacidad: DiscapacidadFiscal) =>
  discapacidad._tag !== "SinDiscapacidad"

const validarTitulares = (titulares: number, quien: string) => {
  if (!Number.isInteger(titulares) || titulares < 1) {
    throw new RangeError(
      `${quien}: los titulares del mínimo son un entero mayor o igual que 1, no ${titulares}`
    )
  }
}

interface FamiliarConDerecho<F> {
  readonly familiar: F
  readonly indice: number
}

type DescendienteConDerecho = FamiliarConDerecho<DescendienteMinimo>

interface Elegibilidad {
  /**
   * Vivos agrupados en el orden del art. 58.1: por edad cumplida y, a igual
   * edad, por fecha de nacimiento si consta para todos. Cada grupo es un
   * empate que la ley y los hechos no deshacen.
   */
  readonly vivos: ReadonlyArray<ReadonlyArray<DescendienteConDerecho>>
  /** Fallecidos en el ejercicio: cuantía fija de la 61.4.ª, sin puesto en el orden. */
  readonly fallecidos: ReadonlyArray<DescendienteConDerecho>
  readonly ascendientes: ReadonlyArray<FamiliarConDerecho<AscendienteMinimo>>
  readonly exclusiones: ReadonlyArray<Exclusion>
}

const compararFechas = (a: FechaCivil, b: FechaCivil) =>
  esAnterior(a, b) ? -1 : esAnterior(b, a) ? 1 : 0

/**
 * Orden de los descendientes vivos (art. 58.1). La ley no fija el criterio;
 * la AEAT los numera de mayor a menor por fecha de nacimiento (ayuda de Renta
 * 2025, apartado 8.3.3). La edad cumplida ordena a los de distinta edad; a
 * igual edad decide la fecha de nacimiento, si consta para todos ellos. El
 * resultado no depende del orden de entrada.
 */
const ordenarVivos = (
  vivos: ReadonlyArray<DescendienteConDerecho>
): ReadonlyArray<ReadonlyArray<DescendienteConDerecho>> => {
  const edades = [...new Set(vivos.map((d) => d.familiar.edad))].toSorted(
    (a, b) => b - a
  )
  return edades.flatMap((edad) => {
    const mismaEdad = vivos.filter((d) => d.familiar.edad === edad)
    const fechas = mismaEdad.map((d) => d.familiar.fechaNacimiento)
    if (fechas.some((fecha) => fecha === null)) return [mismaEdad]
    const ordenados = mismaEdad.toSorted((a, b) =>
      compararFechas(a.familiar.fechaNacimiento!, b.familiar.fechaNacimiento!)
    )
    const grupos: Array<Array<DescendienteConDerecho>> = []
    for (const d of ordenados) {
      const ultimo = grupos.at(-1)
      if (
        ultimo !== undefined &&
        compararFechas(
          ultimo[0]!.familiar.fechaNacimiento!,
          d.familiar.fechaNacimiento!
        ) === 0
      ) {
        ultimo.push(d)
      } else {
        grupos.push([d])
      }
    }
    return grupos
  })
}

const elegibilidad = (
  hechos: HechosMinimoPersonalFamiliar,
  comunes: NormasComunesMinimos
): Elegibilidad => {
  const { ejercicio } = hechos
  const ref = comunes.referencias
  const exclusiones: Array<Exclusion> = []
  const excluir = (
    familiar: Exclusion["familiar"],
    indice: number,
    motivo: string,
    referencias: ReadonlyArray<ReferenciaNormativa>
  ) => exclusiones.push({ familiar, indice, motivo, referencias })
  const umbralRentas = euros(comunes.umbralRentasFamiliarCentimos)

  const devengoIso = fechaCivilDevengo(hechos.ejercicio, hechos.devengo)
  const descendientes = hechos.descendientes.flatMap((d, indice) => {
    validarTitulares(d.titulares, `descendiente ${indice}`)
    if (d.periodosConvivencia !== undefined) {
      const errorPeriodos = validarPeriodosEnEjercicio(
        d.periodosConvivencia,
        devengoIso,
        `descendiente ${indice}.periodosConvivencia`
      )
      if (errorPeriodos !== null) {
        throw new RangeError(errorPeriodos)
      }
      if (d.convive && d.periodosConvivencia.length === 0) {
        throw new RangeError(
          `descendiente ${indice}: convive es true pero periodosConvivencia está vacío.`
        )
      }
      if (!d.convive && d.periodosConvivencia.length > 0) {
        throw new RangeError(
          `descendiente ${indice}: convive es false pero se declaran períodos de convivencia efectiva.`
        )
      }
    }
    if (d.edad >= 25 && !tieneDiscapacidad(d.discapacidad)) {
      excluir(
        "descendiente",
        indice,
        `${d.edad} años y sin discapacidad: el art. 58.1 exige menos de 25 años o discapacidad`,
        [ref.descendientes]
      )
      return []
    }
    if (!d.convive) {
      excluir("descendiente", indice, "no convive con el contribuyente", [
        ref.descendientes,
      ])
      return []
    }
    if (
      d.rentasAnualesExcluidasExentasCentimos >
      comunes.umbralRentasFamiliarCentimos
    ) {
      excluir(
        "descendiente",
        indice,
        `rentas de ${euros(d.rentasAnualesExcluidasExentasCentimos)} €, superiores a ${umbralRentas} €`,
        [ref.descendientes]
      )
      return []
    }
    if (d.presentaDeclaracionConRentasSuperioresA1800) {
      excluir(
        "descendiente",
        indice,
        "presenta declaración con rentas superiores a 1.800 €",
        [ref.declaracion]
      )
      return []
    }
    return [{ familiar: d, indice }]
  })

  const periodoImpositivo = diasDesdeInicioDelAnio(
    fechaDevengo(ejercicio, hechos.devengo)
  )
  const ascendientes = hechos.ascendientes.flatMap((a, indice) => {
    validarTitulares(a.titulares, `ascendiente ${indice}`)
    if (a.edad < 65 && !tieneDiscapacidad(a.discapacidad)) {
      excluir(
        "ascendiente",
        indice,
        `${a.edad} años y sin discapacidad: el art. 59.1 exige más de 65 años o discapacidad`,
        [ref.ascendientes]
      )
      return []
    }
    if (
      a.fallecimiento !== null &&
      comunes.fallecimientoAscendienteCentimos === null
    ) {
      excluir(
        "ascendiente",
        indice,
        "falleció antes del devengo y la 61.4.ª de esta redacción solo cubre descendientes",
        [ref.devengo, ref.fallecimiento]
      )
      return []
    }
    const periodo =
      a.fallecimiento !== null &&
      comunes.convivenciaHastaFallecimientoAscendiente
        ? Math.min(periodoImpositivo, diasDesdeInicioDelAnio(a.fallecimiento))
        : periodoImpositivo
    if (a.diasConvivencia * 2 < periodo) {
      excluir(
        "ascendiente",
        indice,
        `convivió ${a.diasConvivencia} de ${periodo} días, menos de la mitad`,
        [ref.convivenciaAscendiente]
      )
      return []
    }
    if (
      a.rentasAnualesExcluidasExentasCentimos >
      comunes.umbralRentasFamiliarCentimos
    ) {
      excluir(
        "ascendiente",
        indice,
        `rentas de ${euros(a.rentasAnualesExcluidasExentasCentimos)} €, superiores a ${umbralRentas} €`,
        [ref.ascendientes]
      )
      return []
    }
    if (a.presentaDeclaracionConRentasSuperioresA1800) {
      excluir(
        "ascendiente",
        indice,
        "presenta declaración con rentas superiores a 1.800 €",
        [ref.declaracion]
      )
      return []
    }
    return [{ familiar: a, indice }]
  })

  return {
    vivos: ordenarVivos(
      descendientes.filter((d) => !d.familiar.fallecidoEnElEjercicio)
    ),
    fallecidos: descendientes.filter((d) => d.familiar.fallecidoEnElEjercicio),
    ascendientes,
    exclusiones,
  }
}

/**
 * Un empate cambia el importe si sus puestos tienen cuantías distintas y sus
 * descendientes, titulares distintos: intercambiar dos de ellos altera la
 * suma de cuantía / titulares. Si no, cualquier orden da lo mismo.
 */
const empateCambiaImporte = (
  grupo: ReadonlyArray<DescendienteConDerecho>,
  desde: number,
  cuantias: CuantiasMinimos
) =>
  new Set(grupo.map((_, k) => cuantias[conceptoOrdinal(desde + k)])).size > 1 &&
  new Set(grupo.map((d) => d.familiar.titulares)).size > 1

const comprobarOrden = Effect.fn("MinimoPersonalFamiliar.comprobarOrden")(
  function* (eleg: Elegibilidad, normativa: NormativaMinimos) {
    let desde = 0
    for (const grupo of eleg.vivos) {
      for (const { gravamen, regla } of [
        normativa.estatal,
        normativa.autonomico,
      ]) {
        if (empateCambiaImporte(grupo, desde, regla.cuantias)) {
          return yield* new OrdenDescendientesNoDeterminado({
            gravamen,
            edad: grupo[0]!.familiar.edad,
            descendientes: grupo.map((d) => d.indice),
          })
        }
      }
      desde += grupo.length
    }
  }
)

const calcularGravamen = (
  hechos: HechosMinimoPersonalFamiliar,
  normativa: NormativaMinimos,
  eleg: Elegibilidad,
  gravamen: Gravamen,
  pendientes: Array<LecturaPendienteAplicada>
): MinimoGravamen => {
  const resueltas =
    gravamen === "estatal" ? normativa.estatal : normativa.autonomico
  const { regla, aplicacion } = resueltas
  const { cuantias } = regla
  const comunes = normativa.normasComunes
  const ref = comunes.referencias
  const sumandos: Array<SumandoMinimo> = []
  const anotar = (concepto: string, motivo: string) =>
    pendientes.push({ concepto, motivo, gravamen })
  const catalogo = (
    ...conceptos: ReadonlyArray<CuantiaCatalogo["concepto"]>
  ): ReadonlyArray<CuantiaCatalogo> =>
    conceptos.map((concepto) => ({ aplicacion, concepto }))
  const de = (concepto: ConceptoMinimo) => centimosDe(cuantias[concepto])
  const prorrateo = (titulares: number) =>
    titulares === 1 ? [] : [ref.prorrateo]
  // Grupos cuyas cuantías autonómicas difieren de las estatales: la 61.4.ª
  // estatal en ellos queda pendiente de fuente.
  const grupoPropio = (prefijo: "descendientes." | "ascendientes.") =>
    gravamen === "autonomico" &&
    Object.entries(cuantias).some(
      ([concepto, valor]) =>
        concepto.startsWith(prefijo) &&
        valor !== normativa.estatal.regla.cuantias[concepto as ConceptoMinimo]
    )

  // Art. 57: mínimo del contribuyente. Con 65 años, el general por edad del
  // catálogo sustituye al general si la norma lo incrementa.
  const { edad } = hechos.contribuyente
  const generalPorEdad = edad >= 65 ? regla.generalMayor65 : null
  sumandos.push({
    concepto: "contribuyente",
    exacto: centimosAEuros(
      generalPorEdad === null
        ? de("contribuyente.general")
        : centimosDe(generalPorEdad)
    ),
    operacion: euros(
      generalPorEdad === null
        ? de("contribuyente.general")
        : centimosDe(generalPorEdad)
    ),
    cuantias: catalogo(
      generalPorEdad === null ? "contribuyente.general" : "generalMayor65"
    ),
    referencias: [],
  })
  if (edad >= 65) {
    sumandos.push({
      concepto: "contribuyente mayor de 65",
      exacto: centimosAEuros(de("contribuyente.adicional_mayor65")),
      operacion: `${edad} años: ${euros(de("contribuyente.adicional_mayor65"))}`,
      cuantias: catalogo("contribuyente.adicional_mayor65"),
      referencias: [],
    })
  }
  if (edad >= 75) {
    sumandos.push({
      concepto: "contribuyente mayor de 75",
      exacto: centimosAEuros(de("contribuyente.adicional_mayor75")),
      operacion: `${edad} años: ${euros(de("contribuyente.adicional_mayor75"))}`,
      cuantias: catalogo("contribuyente.adicional_mayor75"),
      referencias: [],
    })
  }

  // Art. 60: discapacidad, del contribuyente sin prorrateo.
  const discapacidad = (
    quien: "contribuyente" | "descendiente" | "ascendiente",
    d: DiscapacidadFiscal,
    titulares: number,
    referencias: ReadonlyArray<ReferenciaNormativa>,
    concepto: string
  ) => {
    if (d._tag === "SinDiscapacidad") return
    const grado =
      d._tag === "Discapacidad65OMas"
        ? (`discapacidad.${quien}.grado65` as const)
        : (`discapacidad.${quien}.grado33` as const)
    const asistencia =
      d._tag === "Discapacidad65OMas" || d.necesitaAyudaOMovilidadReducida
        ? (`discapacidad.${quien}.asistencia` as const)
        : null
    const total = de(grado) + (asistencia === null ? 0 : de(asistencia))
    sumandos.push({
      concepto,
      exacto: prorratear(total, titulares),
      operacion: `(${euros(de(grado))} + asistencia ${euros(asistencia === null ? 0 : de(asistencia))})${titulares === 1 ? "" : ` / ${titulares}`}`,
      cuantias: catalogo(grado, ...(asistencia === null ? [] : [asistencia])),
      referencias: [...prorrateo(titulares), ...referencias],
    })
  }
  discapacidad(
    "contribuyente",
    hechos.contribuyente.discapacidad,
    1,
    [],
    "discapacidad del contribuyente"
  )

  const discapacidadFamiliar = (
    familiar: "descendiente" | "ascendiente",
    indice: number,
    f: FamiliarMinimo,
    fallecido: boolean
  ) => {
    if (fallecido && tieneDiscapacidad(f.discapacidad)) {
      anotar(
        `discapacidad del ${familiar} ${indice} fallecido`,
        MOTIVO_DISCAPACIDAD_FALLECIDO
      )
    }
    discapacidad(
      familiar,
      f.discapacidad,
      f.titulares,
      fallecido
        ? [
            pendiente(
              hechos.ejercicio,
              "a60",
              "Ley 35/2006, art. 60.2 con familiar fallecido",
              MOTIVO_DISCAPACIDAD_FALLECIDO
            ),
          ]
        : [],
      `discapacidad del ${familiar} ${indice}`
    )
  }

  // Art. 58.2: el incremento por menor de 3 años, adopción o acogimiento es
  // independiente del puesto y se conserva con el fallecimiento.
  const incrementoMenor3 = (d: DescendienteMinimo, indice: number) => {
    const adopcion = d.adopcionOAcogimiento
    const aplica =
      adopcion === null
        ? d.edad < 3
        : hechos.ejercicio - adopcion.ejercicioInscripcion >= 0 &&
          hechos.ejercicio - adopcion.ejercicioInscripcion <= 2
    if (!aplica) return
    const menor3 = de("descendientes.adicional_menor3")
    sumandos.push({
      concepto:
        adopcion === null
          ? `descendiente ${indice} menor de 3 años`
          : `descendiente ${indice} adoptado o acogido (inscripción ${adopcion.ejercicioInscripcion})`,
      exacto: prorratear(menor3, d.titulares),
      operacion: operacionProrrateo(menor3, d.titulares),
      cuantias: catalogo("descendientes.adicional_menor3"),
      referencias: [
        adopcion === null ? ref.incrementoMenor3 : ref.incrementoAdopcion,
        ...prorrateo(d.titulares),
      ],
    })
  }

  // Art. 58.1 y 61.1.ª: los vivos ocupan los puestos.
  let orden = 0
  for (const grupo of eleg.vivos) {
    for (const { familiar: d, indice } of grupo) {
      const concepto = conceptoOrdinal(orden)
      const base = de(concepto)
      sumandos.push({
        concepto: `descendiente ${indice} (${orden + 1}.º)`,
        exacto: prorratear(base, d.titulares),
        operacion: operacionProrrateo(base, d.titulares),
        cuantias: catalogo(concepto),
        referencias: [ref.descendientes, ...prorrateo(d.titulares)],
      })
      incrementoMenor3(d, indice)
      discapacidadFamiliar("descendiente", indice, d, false)
      orden += 1
    }
  }

  // Art. 61.4.ª: el fallecido aporta su cuantía fija sin ocupar puesto.
  const descendientesPropios = grupoPropio("descendientes.")
  for (const { familiar: d, indice } of eleg.fallecidos) {
    const fijo = comunes.fallecimientoDescendienteCentimos
    if (descendientesPropios) {
      anotar(
        `descendiente ${indice} fallecido`,
        MOTIVO_FALLECIMIENTO_AUTONOMICO
      )
    }
    sumandos.push({
      concepto: `descendiente ${indice} fallecido`,
      exacto: prorratear(fijo, d.titulares),
      operacion: operacionProrrateo(fijo, d.titulares),
      cuantias: [],
      referencias: [
        ref.fallecimiento,
        ref.descendientes,
        ...prorrateo(d.titulares),
        ...(descendientesPropios
          ? [
              ...REFERENCIAS_GRAVAMEN_AUTONOMICO,
              pendiente(
                hechos.ejercicio,
                "a61",
                "Ley 35/2006, art. 61.4.ª en el gravamen autonómico",
                MOTIVO_FALLECIMIENTO_AUTONOMICO
              ),
            ]
          : []),
      ],
    })
    incrementoMenor3(d, indice)
    discapacidadFamiliar("descendiente", indice, d, true)
  }

  // Art. 59 y 61.1.ª, 61.4.ª, 61.5.ª: ascendientes.
  const ascendientesPropios = grupoPropio("ascendientes.")
  for (const { familiar: a, indice } of eleg.ascendientes) {
    const fijo = comunes.fallecimientoAscendienteCentimos
    if (a.fallecimiento !== null && fijo !== null) {
      if (ascendientesPropios) {
        anotar(
          `ascendiente ${indice} fallecido`,
          MOTIVO_FALLECIMIENTO_AUTONOMICO
        )
      }
      sumandos.push({
        concepto: `ascendiente ${indice} fallecido`,
        exacto: prorratear(fijo, a.titulares),
        operacion: operacionProrrateo(fijo, a.titulares),
        cuantias: [],
        referencias: [
          ref.fallecimiento,
          ...prorrateo(a.titulares),
          ...(ascendientesPropios
            ? [
                ...REFERENCIAS_GRAVAMEN_AUTONOMICO,
                pendiente(
                  hechos.ejercicio,
                  "a61",
                  "Ley 35/2006, art. 61.4.ª en el gravamen autonómico",
                  MOTIVO_FALLECIMIENTO_AUTONOMICO
                ),
              ]
            : []),
        ],
      })
    } else {
      const base = de("ascendientes.mayor65_o_discapacidad")
      sumandos.push({
        concepto: `ascendiente ${indice}`,
        exacto: prorratear(base, a.titulares),
        operacion: operacionProrrateo(base, a.titulares),
        cuantias: catalogo("ascendientes.mayor65_o_discapacidad"),
        referencias: [
          ref.ascendientes,
          ref.convivenciaAscendiente,
          ...prorrateo(a.titulares),
        ],
      })
      if (a.edad >= 75) {
        const mayor75 = de("ascendientes.adicional_mayor75")
        sumandos.push({
          concepto: `ascendiente ${indice} mayor de 75`,
          exacto: prorratear(mayor75, a.titulares),
          operacion: operacionProrrateo(mayor75, a.titulares),
          cuantias: catalogo("ascendientes.adicional_mayor75"),
          referencias: prorrateo(a.titulares),
        })
      }
    }
    discapacidadFamiliar("ascendiente", indice, a, a.fallecimiento !== null)
  }

  const exacto = sumar(sumandos)
  const cuantizado = cuantizar(exacto)
  const total: PasoCuantizado = {
    ...cuantizado,
    operacion: `${sumandos.map((s) => s.exacto.toFixed()).join(" + ")} = ${exacto.toFixed()}`,
    // Art. 56.3: el mínimo es la suma de los arts. 57 a 60, con los importes
    // autonómicos en el gravamen autonómico (Ley 22/2009, art. 46.1.a).
    referencias:
      gravamen === "autonomico"
        ? REFERENCIAS_GRAVAMEN_AUTONOMICO
        : [REFERENCIAS_GRAVAMEN_AUTONOMICO[0]],
  }

  // Art. 56.2: el mínimo entra en la base general hasta su importe y el resto en la del ahorro.
  const minimo = cuantizado.centimos
  const baseGeneral = Math.max(0, hechos.basesLiquidables.generalCentimos)
  const baseAhorro = Math.max(0, hechos.basesLiquidables.ahorroCentimos)
  const enGeneral = Math.min(minimo, baseGeneral)
  const enAhorro = Math.min(baseAhorro, minimo - enGeneral)
  const reparto = {
    general: {
      centimos: enGeneral,
      operacion: `mín(${euros(minimo)}; máx(0; ${euros(hechos.basesLiquidables.generalCentimos)}))`,
      referencias: [ref.reparto],
    },
    ahorro: {
      centimos: enAhorro,
      operacion: `mín(${euros(baseAhorro)}; ${euros(minimo)} − ${euros(enGeneral)})`,
      referencias: [ref.reparto],
    },
    sinAplicar: {
      centimos: minimo - enGeneral - enAhorro,
      operacion: `${euros(minimo)} − ${euros(enGeneral)} − ${euros(enAhorro)}`,
      referencias: [ref.reparto],
    },
  } satisfies MinimoGravamen["reparto"]

  return { gravamen, cuantias: resueltas, sumandos, total, reparto }
}

/**
 * Mínimo del contribuyente (casillas 0511 y 0512) o por descendientes (0513 y
 * 0514, con el incremento por menor de 3 años y el fallecido de la 61.4.ª) de un
 * gravamen, sin la discapacidad, que va al art. 60. Cuantiza una vez, como el total.
 */
export const minimoPorConceptoCentimos = (
  minimo: MinimoGravamen,
  concepto: "contribuyente" | "descendiente"
) =>
  cuantizar(
    sumar(minimo.sumandos.filter((s) => s.concepto.split(" ")[0] === concepto))
  ).centimos

/**
 * Mínimo personal y familiar del ejercicio (arts. 56 a 61 LIRPF) con las
 * cuantías del catálogo C1: el gravamen estatal y el autonómico se calculan
 * por separado, cada uno suma en euros exactos y cuantiza una sola vez al
 * céntimo. Falla en cerrado si el catálogo no cubre el devengo
 * (`SinCobertura`), si la rama que eligen las bases no está aprobada
 * (`MinimosNoDeterminados`) o si un empate entre descendientes cambia el
 * importe (`OrdenDescendientesNoDeterminado`).
 */
export const calcularMinimoPersonalFamiliar = Effect.fn(
  "MinimoPersonalFamiliar.calcular"
)(function* (hechos: HechosMinimoPersonalFamiliar) {
  const normativa = yield* resolverNormativaMinimos({
    residencia: hechos.residencia,
    devengo: fechaCivilDevengo(hechos.ejercicio, hechos.devengo),
    basesLiquidables: hechos.basesLiquidables,
  })
  const eleg = elegibilidad(hechos, normativa.normasComunes)
  yield* comprobarOrden(eleg, normativa)
  const pendientes: Array<LecturaPendienteAplicada> = []
  const estatal = calcularGravamen(
    hechos,
    normativa,
    eleg,
    "estatal",
    pendientes
  )
  const autonomico = calcularGravamen(
    hechos,
    normativa,
    eleg,
    "autonomico",
    pendientes
  )
  const calculado: MinimoPersonalFamiliarCalculado = {
    hechos,
    normativa,
    exclusiones: eleg.exclusiones,
    estatal,
    autonomico,
    minimoPersonalYFamiliarCentimos: {
      estatal: estatal.total.centimos,
      autonomico: autonomico.total.centimos,
    },
    pendientes,
  }
  return calculado
})
