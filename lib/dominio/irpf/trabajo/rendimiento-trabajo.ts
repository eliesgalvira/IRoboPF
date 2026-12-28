import Decimal from "decimal.js"

import { centimosAEuros } from "../../dinero/importe-monetario"
import type { AnioFiscal } from "../../normativa/anio-fiscal"
import type { DiscapacidadFiscal } from "../caso-fiscal-anual"
import {
  NORMATIVA_TRABAJO,
  REFERENCIAS_GASTOS_TRABAJO as REF,
  type MovilidadTransitoria2015,
  type NormativaTrabajo,
  type ReduccionLey39De2010,
  type ReduccionPorTramos,
} from "./normativa-trabajo"
import {
  cuantizar,
  esAnterior,
  euros,
  fechaDevengo,
  type Desempate,
  type Devengo,
  type Paso,
  type PasoCuantizado,
  type Referencias,
} from "./traza-normativa"

/**
 * Gastos deducibles del art. 19.2.a–e en céntimos, tal como constan en los
 * certificados del pagador o en los justificantes. La cotización a la
 * Seguridad Social es la real del ejercicio: el módulo no la estima desde el
 * íntegro. Un concepto que no existe se declara con 0.
 */
export interface GastosTrabajoDeclarados {
  /** a) Cotizaciones a la Seguridad Social o mutualidades obligatorias de funcionarios. */
  readonly cotizacionesSeguridadSocialCentimos: number
  /** b) Detracciones por derechos pasivos. */
  readonly derechosPasivosCentimos: number
  /** c) Cotizaciones a colegios de huérfanos o entidades similares. */
  readonly colegiosHuerfanosCentimos: number
  /** d) Cuotas sindicales, sin límite. */
  readonly cuotasSindicalesCentimos: number
  /** d) Cuotas de colegio profesional de colegiación obligatoria, en la parte de fines esenciales. */
  readonly colegioProfesionalObligatorioCentimos: number
  /** e) Defensa jurídica en litigios con el pagador. */
  readonly defensaJuridicaCentimos: number
}

/**
 * Desempleado inscrito que acepta un puesto que exige trasladar su residencia
 * habitual a otro municipio, en el ejercicio del traslado o en el siguiente.
 */
export type MovilidadGeografica =
  | { readonly _tag: "SinMovilidad" }
  /**
   * Régimen del ejercicio: incremento del 100 % de la reducción del art.
   * 20.2.b (2012-2014) o 2.000 € del párrafo segundo de la letra f) del art.
   * 19.2 (desde 2015).
   */
  | { readonly _tag: "Movilidad" }
  /**
   * Opción de la DT 6.ª LIRPF, solo en 2015: el puesto se aceptó en 2014 con
   * derecho al art. 20.2.b y se sigue desempeñando. Sustituye los 2.000 € de
   * la letra f) por el incremento del art. 20 vigente a 31-12-2014.
   */
  | { readonly _tag: "OpcionTransitoria2015" }

export const sinMovilidad: MovilidadGeografica = { _tag: "SinMovilidad" }
export const conMovilidad: MovilidadGeografica = { _tag: "Movilidad" }
export const opcionTransitoria2015: MovilidadGeografica = {
  _tag: "OpcionTransitoria2015",
}

/** Trabajo que genera un incremento de la letra f) del art. 19.2. */
export interface TrabajoConIncremento {
  /**
   * Íntegro de ese trabajo menos los gastos a–e que le corresponden en
   * exclusiva y la parte proporcional de los comunes (Manual de Renta 2015
   * de la AEAT, p. 113).
   */
  readonly rendimientoPrevioCentimos: number
  /** Es el puesto que exigió el traslado de residencia. */
  readonly generaMovilidad: boolean
  /** Se obtiene como trabajador activo con discapacidad. */
  readonly generaDiscapacidad: boolean
}

/**
 * Art. 11.2 RIRPF (desde 2015): si en el ejercicio hay además otros
 * rendimientos del trabajo, cada incremento de la letra f) se atribuye
 * exclusivamente a los rendimientos del trabajo que lo generan. Si coinciden
 * ambos incrementos, el límite conjunto es la suma de los rendimientos que
 * generan uno u otro.
 */
export type AtribucionIncrementos =
  /** Todo el rendimiento del trabajo procede de trabajos que generan los incrementos declarados. */
  | { readonly _tag: "TodoElTrabajo" }
  | {
      readonly _tag: "PorTrabajo"
      /** Trabajos que generan algún incremento; el resto del rendimiento no admite incrementos. */
      readonly trabajos: readonly [
        TrabajoConIncremento,
        ...ReadonlyArray<TrabajoConIncremento>,
      ]
    }

export const todoElTrabajo: AtribucionIncrementos = { _tag: "TodoElTrabajo" }

export interface HechosRendimientoTrabajo {
  readonly ejercicio: AnioFiscal
  readonly devengo: Devengo
  readonly rendimientoIntegroCentimos: number
  readonly gastos: GastosTrabajoDeclarados
  readonly movilidadGeografica: MovilidadGeografica
  /** Discapacidad del contribuyente que obtiene los rendimientos como trabajador activo. */
  readonly discapacidadTrabajadorActivo: DiscapacidadFiscal
  /** Rendimientos que absorben los incrementos de la letra f) (art. 11.2 RIRPF). */
  readonly atribucionIncrementos: AtribucionIncrementos
  /**
   * Mayor de 65 años que continúa o prolonga la actividad laboral. Solo
   * tiene efecto de 2012 a 2014 (art. 20.2.a en la redacción de la Ley
   * 39/2010); la Ley 26/2014 suprimió el incremento.
   */
  readonly prolongacionActividadLaboral: boolean
  /** Suma de rentas, excluidas las exentas, distintas de las del trabajo. */
  readonly rentasNoExentasDistintasDelTrabajoCentimos: number
}

export interface TopesOtrosGastosTrabajo {
  readonly generalBrutoCentimos: number
  readonly movilidadBrutaCentimos: number
  readonly discapacidadBrutaCentimos: number
  readonly topeRendimientoPrevioCentimos: number
  readonly atribucionPorTrabajo: {
    readonly limiteMovilidadCentimos: number
    readonly limiteDiscapacidadCentimos: number
    readonly limiteConjuntoCentimos: number
    readonly movilidadLimitadaCentimos: number
    readonly discapacidadLimitadaCentimos: number
  } | null
}

/**
 * Desglose exacto de la letra f) del art. 19.2 LIRPF tal como lo determina el
 * motor, sin repartos heurísticos cuando solo está determinado un tope conjunto
 * (art. 11.2 RIRPF con trabajos solapados o art. 19.2.f, párrafo cuarto).
 */
export type DesgloseOtrosGastosTrabajo =
  | { readonly _tag: "SinLetraF" }
  | {
      readonly _tag: "Desglosado"
      readonly generalCentimos: number
      readonly movilidadCentimos: number
      readonly discapacidadCentimos: number
      readonly topes: TopesOtrosGastosTrabajo
    }
  | {
      readonly _tag: "GeneralEIncrementosConjuntos"
      readonly generalCentimos: number
      readonly incrementosConjuntosCentimos: number
      readonly operacionIncrementos: string
      readonly topes: TopesOtrosGastosTrabajo
    }
  | {
      readonly _tag: "ConjuntoLimitadoPorRendimientoPrevio"
      readonly totalCentimos: number
      readonly generalBrutoCentimos: number
      readonly incrementosCentimos: number
      readonly topeRendimientoPrevioCentimos: number
      readonly topes: TopesOtrosGastosTrabajo
    }

export interface PasoOtrosGastosTrabajo extends Paso {
  readonly desglose: DesgloseOtrosGastosTrabajo
}

export interface RendimientoTrabajoCalculado {
  readonly normativa: NormativaTrabajo
  readonly integro: Paso
  readonly gastos: {
    readonly cotizacionesSeguridadSocial: Paso
    readonly derechosPasivos: Paso
    readonly colegiosHuerfanos: Paso
    readonly cuotasSindicales: Paso
    readonly colegioProfesional: Paso
    readonly defensaJuridica: Paso
    /** Letra f). En 2012-2014 vale 0 porque la letra no existía. */
    readonly otrosGastos: PasoOtrosGastosTrabajo
  }
  /**
   * Íntegro menos gastos a–e. Desde 2015 es el «rendimiento neto del
   * trabajo» que decide la cuantía del art. 20; antes, el rendimiento neto.
   */
  readonly rendimientoNetoPrevio: Paso
  /** Rendimiento neto del art. 19 (casilla de rendimiento neto). */
  readonly rendimientoNeto: Paso
  readonly reduccion: {
    /** Cuantía que da el art. 20 antes del límite del saldo no negativo. */
    readonly cuantia: PasoCuantizado
    /** Incremento por movilidad de la DT 6.ª LIRPF; `null` si no se ejerce la opción. */
    readonly movilidadTransitoria2015: PasoCuantizado | null
    /** Reducciones limitadas para que el rendimiento neto reducido no sea negativo. */
    readonly aplicada: Paso
  }
  readonly rendimientoNetoReducido: Paso
}

const paso = (
  centimos: number,
  operacion: string,
  referencias: Referencias
): Paso => ({ centimos, operacion, referencias })

const limitado = (declarado: number, limite: number) =>
  Math.min(declarado, limite)

const tramoDiscapacidad = (discapacidad: DiscapacidadFiscal) => {
  switch (discapacidad._tag) {
    case "SinDiscapacidad":
      return "ninguno" as const
    case "Discapacidad33a64":
      return discapacidad.necesitaAyudaOMovilidadReducida
        ? ("ayudaO65" as const)
        : ("general" as const)
    case "Discapacidad65OMas":
      return "ayudaO65" as const
  }
}

/**
 * Hechos contradictorios: la opción de la DT 6.ª fuera de 2015, o una
 * atribución por trabajos que no casa con los incrementos declarados.
 */
const validar = (hechos: HechosRendimientoTrabajo) => {
  const movilidad = hechos.movilidadGeografica._tag
  if (movilidad === "OpcionTransitoria2015" && hechos.ejercicio !== 2015) {
    throw new RangeError(
      `la opción de la DT 6.ª LIRPF solo existe en el período impositivo 2015, no en ${hechos.ejercicio}`
    )
  }
  const atribucion = hechos.atribucionIncrementos
  if (atribucion._tag === "TodoElTrabajo") return
  const derechos = {
    movilidad: movilidad !== "SinMovilidad",
    discapacidad:
      hechos.discapacidadTrabajadorActivo._tag !== "SinDiscapacidad",
  }
  const generan = {
    movilidad: atribucion.trabajos.some((t) => t.generaMovilidad),
    discapacidad: atribucion.trabajos.some((t) => t.generaDiscapacidad),
  }
  for (const incremento of ["movilidad", "discapacidad"] as const) {
    if (derechos[incremento] !== generan[incremento]) {
      throw new RangeError(
        derechos[incremento]
          ? `incremento por ${incremento} declarado sin trabajo que lo genere`
          : `trabajo que genera el incremento por ${incremento} sin ese derecho declarado`
      )
    }
  }
  if (
    atribucion.trabajos.some((t) => !t.generaMovilidad && !t.generaDiscapacidad)
  ) {
    throw new RangeError(
      "un trabajo sin incremento no se desglosa: su rendimiento forma parte del resto"
    )
  }
}

const reduccionPorTramos = (
  reduccion: ReduccionPorTramos,
  rendimientoPrevioCentimos: number,
  otrasRentasCentimos: number
): { readonly exacto: Decimal; readonly operacion: string } => {
  if (otrasRentasCentimos > reduccion.umbralOtrasRentasCentimos) {
    return {
      exacto: new Decimal(0),
      operacion: `otras rentas ${euros(otrasRentasCentimos)} > ${euros(reduccion.umbralOtrasRentasCentimos)}: sin reducción`,
    }
  }
  if (rendimientoPrevioCentimos >= reduccion.limiteExcluyenteCentimos) {
    return {
      exacto: new Decimal(0),
      operacion: `rendimiento neto ${euros(rendimientoPrevioCentimos)} ≥ ${euros(reduccion.limiteExcluyenteCentimos)}: sin reducción`,
    }
  }
  const tramo = reduccion.tramos.findLast(
    ({ desdeCentimos }) => rendimientoPrevioCentimos > desdeCentimos
  )
  if (tramo === undefined) {
    return {
      exacto: centimosAEuros(reduccion.maximaCentimos),
      operacion: `rendimiento neto ${euros(rendimientoPrevioCentimos)} ≤ ${euros(reduccion.tramos[0].desdeCentimos)}: ${euros(reduccion.maximaCentimos)}`,
    }
  }
  const exceso = centimosAEuros(rendimientoPrevioCentimos - tramo.desdeCentimos)
  return {
    exacto: centimosAEuros(tramo.cuantiaCentimos).minus(
      exceso.mul(tramo.factor)
    ),
    operacion: `${euros(tramo.cuantiaCentimos)} − ${tramo.factor.replace(".", ",")} × (${euros(rendimientoPrevioCentimos)} − ${euros(tramo.desdeCentimos)})`,
  }
}

/** Art. 20.1 en la redacción de la Ley 39/2010: cuantía decreciente con suelo. */
const cuantiaArt20Ley39De2010 = (
  reduccion: ReduccionLey39De2010,
  rendimientoNetoCentimos: number,
  otrasRentasCentimos: number
): { readonly exacto: Decimal; readonly operacion: string } => {
  const otras = otrasRentasCentimos
  if (otras > reduccion.umbralOtrasRentasCentimos) {
    return {
      exacto: centimosAEuros(reduccion.minimaCentimos),
      operacion: `otras rentas ${euros(otras)} > ${euros(reduccion.umbralOtrasRentasCentimos)}: ${euros(reduccion.minimaCentimos)}`,
    }
  }
  if (rendimientoNetoCentimos > reduccion.umbralSuperiorCentimos) {
    return {
      exacto: centimosAEuros(reduccion.minimaCentimos),
      operacion: `rendimiento neto ${euros(rendimientoNetoCentimos)} > ${euros(reduccion.umbralSuperiorCentimos)}: ${euros(reduccion.minimaCentimos)}`,
    }
  }
  if (rendimientoNetoCentimos > reduccion.umbralInferiorCentimos) {
    return {
      exacto: centimosAEuros(reduccion.maximaCentimos).minus(
        centimosAEuros(
          rendimientoNetoCentimos - reduccion.umbralInferiorCentimos
        ).mul(reduccion.factor)
      ),
      operacion: `${euros(reduccion.maximaCentimos)} − 0,35 × (${euros(rendimientoNetoCentimos)} − ${euros(reduccion.umbralInferiorCentimos)})`,
    }
  }
  return {
    exacto: centimosAEuros(reduccion.maximaCentimos),
    operacion: `rendimiento neto ${euros(rendimientoNetoCentimos)} ≤ ${euros(reduccion.umbralInferiorCentimos)}: ${euros(reduccion.maximaCentimos)}`,
  }
}

const reduccionLey39De2010 = (
  reduccion: ReduccionLey39De2010,
  hechos: HechosRendimientoTrabajo,
  rendimientoNetoCentimos: number
): { readonly exacto: Decimal; readonly operacion: string } => {
  const base = cuantiaArt20Ley39De2010(
    reduccion,
    rendimientoNetoCentimos,
    hechos.rentasNoExentasDistintasDelTrabajoCentimos
  )
  const duplica =
    hechos.prolongacionActividadLaboral ||
    hechos.movilidadGeografica._tag === "Movilidad"
  const tramo = tramoDiscapacidad(hechos.discapacidadTrabajadorActivo)
  const discapacidad =
    tramo === "ninguno"
      ? 0
      : tramo === "general"
        ? reduccion.discapacidadCentimos
        : reduccion.discapacidadConAyudaO65Centimos
  return {
    exacto: base.exacto.mul(duplica ? 2 : 1).plus(centimosAEuros(discapacidad)),
    operacion: [
      base.operacion,
      ...(duplica
        ? [
            `× 2 por ${hechos.prolongacionActividadLaboral ? "prolongación de la actividad laboral" : "movilidad geográfica"} (art. 20.2)`,
          ]
        : []),
      ...(discapacidad > 0
        ? [`+ ${euros(discapacidad)} por discapacidad (art. 20.3)`]
        : []),
    ].join(" "),
  }
}

/**
 * DT 6.ª LIRPF: el incremento del 100 % de la reducción del art. 20.1
 * vigente a 31-12-2014. Esa redacción mide el rendimiento neto sin letra f):
 * el íntegro menos los gastos a–e, como el rendimiento previo de 2015.
 */
const movilidadTransitoria = (
  transitoria: MovilidadTransitoria2015,
  rendimientoPrevioCentimos: number,
  otrasRentasCentimos: number,
  desempate: Desempate
): PasoCuantizado => {
  const regla = transitoria.reduccion2014
  const { exacto, operacion } = cuantiaArt20Ley39De2010(
    regla,
    rendimientoPrevioCentimos,
    otrasRentasCentimos
  )
  return {
    ...cuantizar(exacto, desempate),
    operacion: `100 % de la reducción del art. 20.1 a 31-12-2014 en lugar de los 2.000 € de la letra f): ${operacion}`,
    referencias: [
      transitoria.referencia,
      regla.referencias.cuantia,
      regla.referencias.incremento,
    ],
  }
}

const incrementoDiscapacidad = (
  discapacidad: DiscapacidadFiscal,
  f: NonNullable<NormativaTrabajo["gastos"]["otrosGastos"]>
) => {
  const tramo = tramoDiscapacidad(discapacidad)
  return tramo === "ninguno"
    ? 0
    : tramo === "general"
      ? f.discapacidadCentimos
      : f.discapacidadConAyudaO65Centimos
}

/**
 * Incrementos de la letra f) limitados al rendimiento de los trabajos que
 * los generan (art. 11.2 RIRPF): cada uno a los suyos, y ambos juntos a la
 * suma de los que generan uno u otro.
 */
const incrementosAtribuidos = (
  atribucion: Extract<AtribucionIncrementos, { _tag: "PorTrabajo" }>,
  movilidad: number,
  discapacidad: number
) => {
  const vinculado = (genera: (t: TrabajoConIncremento) => boolean) =>
    atribucion.trabajos
      .filter(genera)
      .reduce((total, t) => total + Math.max(0, t.rendimientoPrevioCentimos), 0)
  const limiteMovilidad = vinculado((t) => t.generaMovilidad)
  const limiteDiscapacidad = vinculado((t) => t.generaDiscapacidad)
  const limiteConjunto = vinculado(
    (t) => t.generaMovilidad || t.generaDiscapacidad
  )
  const movilidadLimitada = Math.min(movilidad, limiteMovilidad)
  const discapacidadLimitada = Math.min(discapacidad, limiteDiscapacidad)
  const terminos = [
    ...(movilidad > 0
      ? [`mín(${euros(movilidad)}, ${euros(limiteMovilidad)})`]
      : []),
    ...(discapacidad > 0
      ? [`mín(${euros(discapacidad)}, ${euros(limiteDiscapacidad)})`]
      : []),
  ]
  return {
    centimos: Math.min(
      movilidadLimitada + discapacidadLimitada,
      limiteConjunto
    ),
    limiteMovilidadCentimos: limiteMovilidad,
    limiteDiscapacidadCentimos: limiteDiscapacidad,
    limiteConjuntoCentimos: limiteConjunto,
    movilidadLimitadaCentimos: movilidadLimitada,
    discapacidadLimitadaCentimos: discapacidadLimitada,
    operacion:
      terminos.length === 0
        ? "0,00"
        : `mín(${terminos.join(" + ")}, ${euros(limiteConjunto)})`,
  }
}

/**
 * Dónde se redondea la reducción mixta de 2018 (DA 47.ª.1 LIRPF), que
 * incrementa la cuantía de la normativa a 31-12-2017 en la mitad de la
 * diferencia positiva con el importe de la de 1-1-2019. El texto no dice si
 * cada cuantía se consigna antes al céntimo:
 *
 * - `exacta`: R2017 + máx(0, R2019 − R2017) / 2 en decimal, y un único
 *   redondeo final.
 * - `porCuantias`: R2017 y R2019 se llevan al céntimo como importes, y la
 *   semidiferencia también.
 */
export type LecturaTransitoria2018 = "exacta" | "porCuantias"

/**
 * Rendimiento neto (art. 19) y rendimiento neto reducido (art. 20) del
 * trabajo de un ejercicio de 2012 a 2026, con un paso por gasto y por
 * reducción y la referencia normativa de cada uno.
 *
 * Lanza `RangeError` con hechos contradictorios: la opción de la DT 6.ª
 * fuera de 2015 o una atribución por trabajos que no casa con los
 * incrementos declarados.
 *
 * `desempate` decide el céntimo de las reducciones que caen justo en medio
 * céntimo; por defecto, la mitad hacia arriba de la política monetaria.
 * `transitoria2018` elige la lectura de la reducción mixta de 2018; por
 * defecto, la exacta.
 */
export const calcularRendimientoTrabajo = (
  hechos: HechosRendimientoTrabajo,
  desempate: Desempate = "mitadArriba",
  transitoria2018: LecturaTransitoria2018 = "exacta"
): RendimientoTrabajoCalculado => {
  validar(hechos)
  const normativa = NORMATIVA_TRABAJO[hechos.ejercicio]
  const { gastos: g } = hechos
  const limites = normativa.gastos
  const integro = hechos.rendimientoIntegroCentimos

  const colegio = limitado(
    g.colegioProfesionalObligatorioCentimos,
    limites.limiteColegioProfesionalCentimos
  )
  const defensa = limitado(
    g.defensaJuridicaCentimos,
    limites.limiteDefensaJuridicaCentimos
  )
  const gastosAE = {
    cotizacionesSeguridadSocial: paso(
      g.cotizacionesSeguridadSocialCentimos,
      `cotización real declarada ${euros(g.cotizacionesSeguridadSocialCentimos)}`,
      [REF.cotizaciones]
    ),
    derechosPasivos: paso(
      g.derechosPasivosCentimos,
      `declarado ${euros(g.derechosPasivosCentimos)}`,
      [REF.derechosPasivos]
    ),
    colegiosHuerfanos: paso(
      g.colegiosHuerfanosCentimos,
      `declarado ${euros(g.colegiosHuerfanosCentimos)}`,
      [REF.colegiosHuerfanos]
    ),
    cuotasSindicales: paso(
      g.cuotasSindicalesCentimos,
      `declarado ${euros(g.cuotasSindicalesCentimos)}, sin límite`,
      [REF.sindicatosYColegios]
    ),
    colegioProfesional: paso(
      colegio,
      `mín(${euros(g.colegioProfesionalObligatorioCentimos)}, ${euros(limites.limiteColegioProfesionalCentimos)})`,
      [REF.sindicatosYColegios, REF.limiteColegios]
    ),
    defensaJuridica: paso(
      defensa,
      `mín(${euros(g.defensaJuridicaCentimos)}, ${euros(limites.limiteDefensaJuridicaCentimos)})`,
      [REF.defensaJuridica]
    ),
  }
  const sumaAE = Object.values(gastosAE).reduce(
    (total, { centimos }) => total + centimos,
    0
  )
  const previo = integro - sumaAE
  // Desde 2015 el art. 20 define con esta resta el rendimiento que decide la cuantía.
  const reduccionNormativa = normativa.reduccion
  const rendimientoNetoPrevio = paso(
    previo,
    `${euros(integro)} − ${euros(sumaAE)} (gastos a–e)`,
    [
      REF.integro,
      ...(reduccionNormativa._tag === "PorTramos"
        ? reduccionNormativa.referencias
        : reduccionNormativa._tag === "Transitoria2018"
          ? reduccionNormativa.anterior.referencias
          : []),
    ]
  )

  const otrosGastos = ((): PasoOtrosGastosTrabajo => {
    const f = limites.otrosGastos
    if (f === null) {
      return {
        ...paso(
          0,
          "sin «otros gastos»: la letra f) no existe en la redacción vigente de 2012 a 2014",
          [REF.sinOtrosGastos]
        ),
        desglose: { _tag: "SinLetraF" },
      }
    }
    const discapacidad = incrementoDiscapacidad(
      hechos.discapacidadTrabajadorActivo,
      f
    )
    // Con la opción de la DT 6.ª, el incremento por movilidad es la
    // reducción transitoria, no el gasto de la letra f).
    const movilidad =
      hechos.movilidadGeografica._tag === "Movilidad"
        ? f.movilidadGeograficaCentimos
        : 0
    const tope = Math.max(0, previo)
    const atribucion = hechos.atribucionIncrementos
    const atribuidos =
      atribucion._tag === "PorTrabajo"
        ? incrementosAtribuidos(atribucion, movilidad, discapacidad)
        : null
    const movilidadLimitada = atribuidos?.movilidadLimitadaCentimos ?? movilidad
    const discapacidadLimitada =
      atribuidos?.discapacidadLimitadaCentimos ?? discapacidad
    const incrementos = atribuidos?.centimos ?? movilidad + discapacidad
    const totalSinTopePrevio = f.generalCentimos + incrementos
    const centimos = Math.min(totalSinTopePrevio, tope)
    const topes: TopesOtrosGastosTrabajo = {
      generalBrutoCentimos: f.generalCentimos,
      movilidadBrutaCentimos: movilidad,
      discapacidadBrutaCentimos: discapacidad,
      topeRendimientoPrevioCentimos: tope,
      atribucionPorTrabajo:
        atribuidos === null
          ? null
          : {
              limiteMovilidadCentimos: atribuidos.limiteMovilidadCentimos,
              limiteDiscapacidadCentimos: atribuidos.limiteDiscapacidadCentimos,
              limiteConjuntoCentimos: atribuidos.limiteConjuntoCentimos,
              movilidadLimitadaCentimos: atribuidos.movilidadLimitadaCentimos,
              discapacidadLimitadaCentimos:
                atribuidos.discapacidadLimitadaCentimos,
            },
    }
    const desglose: DesgloseOtrosGastosTrabajo =
      centimos === 0
        ? {
            _tag: "Desglosado",
            generalCentimos: 0,
            movilidadCentimos: 0,
            discapacidadCentimos: 0,
            topes,
          }
        : incrementos === 0
          ? {
              _tag: "Desglosado",
              generalCentimos: centimos,
              movilidadCentimos: 0,
              discapacidadCentimos: 0,
              topes,
            }
          : totalSinTopePrevio > tope
            ? {
                _tag: "ConjuntoLimitadoPorRendimientoPrevio",
                totalCentimos: centimos,
                generalBrutoCentimos: f.generalCentimos,
                incrementosCentimos: incrementos,
                topeRendimientoPrevioCentimos: tope,
                topes,
              }
            : atribuidos !== null &&
                movilidadLimitada + discapacidadLimitada > incrementos
              ? {
                  _tag: "GeneralEIncrementosConjuntos",
                  generalCentimos: f.generalCentimos,
                  incrementosConjuntosCentimos: incrementos,
                  operacionIncrementos: atribuidos.operacion,
                  topes,
                }
              : {
                  _tag: "Desglosado",
                  generalCentimos: f.generalCentimos,
                  movilidadCentimos: movilidadLimitada,
                  discapacidadCentimos: discapacidadLimitada,
                  topes,
                }
    const sumandos =
      atribuidos === null
        ? [f.generalCentimos, movilidad, discapacidad]
            .filter((importe) => importe > 0)
            .map(euros)
            .join(" + ")
        : `${euros(f.generalCentimos)} + ${atribuidos.operacion}`
    return {
      ...paso(centimos, `mín(${sumandos}, máx(0, ${euros(previo)}))`, [
        REF.otrosGastos,
        ...(movilidad > 0 ? [REF.otrosGastosMovilidad] : []),
        ...(discapacidad > 0 ? [REF.otrosGastosDiscapacidad] : []),
        REF.limiteOtrosGastos,
        ...(atribuidos === null ? [] : [REF.atribucionIncrementos]),
      ]),
      desglose,
    }
  })()

  const neto = previo - otrosGastos.centimos
  const rendimientoNeto = paso(
    neto,
    `${euros(previo)} − ${euros(otrosGastos.centimos)}`,
    [REF.integro]
  )

  const otras = hechos.rentasNoExentasDistintasDelTrabajoCentimos
  const { reduccion: regla } = normativa
  const cuantia = ((): PasoCuantizado => {
    switch (regla._tag) {
      case "Ley39De2010": {
        const { exacto, operacion } = reduccionLey39De2010(regla, hechos, neto)
        return {
          ...cuantizar(exacto, desempate),
          operacion,
          referencias: [
            regla.referencias.cuantia,
            ...(hechos.prolongacionActividadLaboral ||
            hechos.movilidadGeografica._tag === "Movilidad"
              ? [regla.referencias.incremento]
              : []),
            ...(hechos.discapacidadTrabajadorActivo._tag === "SinDiscapacidad"
              ? []
              : [regla.referencias.discapacidad]),
          ],
        }
      }
      case "PorTramos": {
        const { exacto, operacion } = reduccionPorTramos(regla, previo, otras)
        return {
          ...cuantizar(exacto, desempate),
          operacion: hechos.prolongacionActividadLaboral
            ? `${operacion}; la prolongación de la actividad laboral no incrementa la reducción desde 2015`
            : operacion,
          referencias: regla.referencias,
        }
      }
      case "Transitoria2018": {
        const anterior = reduccionPorTramos(regla.anterior, previo, otras)
        const devengadoAntes = esAnterior(
          fechaDevengo(hechos.ejercicio, hechos.devengo),
          regla.entradaEnVigor
        )
        if (devengadoAntes) {
          return {
            ...cuantizar(anterior.exacto, desempate),
            operacion: `devengo anterior al 05-07-2018: normativa a 31-12-2017, ${anterior.operacion}`,
            referencias: [regla.referencia, ...regla.anterior.referencias],
          }
        }
        const posterior = reduccionPorTramos(regla.posterior, previo, otras)
        const referencias: Referencias = [
          regla.referencia,
          ...regla.anterior.referencias,
          ...regla.posterior.referencias,
        ]
        if (transitoria2018 === "porCuantias") {
          const r2017 = cuantizar(anterior.exacto, desempate)
          const r2019 = cuantizar(posterior.exacto, desempate)
          const mitad = cuantizar(
            centimosAEuros(Math.max(0, r2019.centimos - r2017.centimos)).div(2),
            desempate
          )
          return {
            centimos: r2017.centimos + mitad.centimos,
            exacto: centimosAEuros(r2017.centimos).plus(mitad.exacto),
            empateMedioCentimo:
              r2017.empateMedioCentimo ||
              r2019.empateMedioCentimo ||
              mitad.empateMedioCentimo,
            operacion: `R2017 + máx(0, R2019 − R2017) / 2 con cada cuantía al céntimo; R2017 = ${anterior.operacion} = ${euros(r2017.centimos)}; R2019 = ${posterior.operacion} = ${euros(r2019.centimos)}; semidiferencia = ${euros(mitad.centimos)}`,
            referencias,
          }
        }
        const diferencia = Decimal.max(
          0,
          posterior.exacto.minus(anterior.exacto)
        )
        return {
          ...cuantizar(anterior.exacto.plus(diferencia.div(2)), desempate),
          operacion: `R2017 + máx(0, R2019 − R2017) / 2; R2017 = ${anterior.operacion} = ${anterior.exacto.toFixed()}; R2019 = ${posterior.operacion} = ${posterior.exacto.toFixed()}`,
          referencias,
        }
      }
    }
  })()

  // `validar` garantiza que la opción solo llega en 2015, cuando existe.
  const transitoria =
    hechos.movilidadGeografica._tag === "OpcionTransitoria2015"
      ? normativa.movilidadTransitoria
      : null
  const movilidadTransitoria2015 =
    transitoria === null
      ? null
      : movilidadTransitoria(transitoria, previo, otras, desempate)

  const saldo =
    regla._tag === "Ley39De2010"
      ? regla.referencias.saldo
      : regla._tag === "PorTramos"
        ? regla.referencias[0]
        : regla.posterior.referencias[0]
  const saldos: Referencias =
    transitoria === null
      ? [saldo]
      : [saldo, transitoria.reduccion2014.referencias.saldo]
  const reducciones =
    cuantia.centimos + (movilidadTransitoria2015?.centimos ?? 0)
  const aplicada = Math.min(reducciones, Math.max(0, neto))
  const reduccionAplicada = paso(
    aplicada,
    `mín(${[
      cuantia,
      ...(movilidadTransitoria2015 === null ? [] : [movilidadTransitoria2015]),
    ]
      .map(({ centimos }) => euros(centimos))
      .join(" + ")}, máx(0, ${euros(neto)}))`,
    saldos
  )

  return {
    normativa,
    integro: paso(integro, `íntegro declarado ${euros(integro)}`, [
      REF.integro,
    ]),
    gastos: { ...gastosAE, otrosGastos },
    rendimientoNetoPrevio,
    rendimientoNeto,
    reduccion: {
      cuantia,
      movilidadTransitoria2015,
      aplicada: reduccionAplicada,
    },
    rendimientoNetoReducido: paso(
      neto - aplicada,
      `${euros(neto)} − ${euros(aplicada)}`,
      saldos
    ),
  }
}

/** Todos los pasos del cálculo, en orden, para recorrer la traza. */
export const pasosRendimientoTrabajo = (
  calculo: RendimientoTrabajoCalculado
): ReadonlyArray<readonly [string, Paso]> => [
  ["integro", calculo.integro],
  ...Object.entries(calculo.gastos).map(
    ([concepto, pasoGasto]) => [`gastos.${concepto}`, pasoGasto] as const
  ),
  ["rendimientoNetoPrevio", calculo.rendimientoNetoPrevio],
  ["rendimientoNeto", calculo.rendimientoNeto],
  ["reduccion.cuantia", calculo.reduccion.cuantia],
  ...(calculo.reduccion.movilidadTransitoria2015 === null
    ? []
    : [
        [
          "reduccion.movilidadTransitoria2015",
          calculo.reduccion.movilidadTransitoria2015,
        ] as const,
      ]),
  ["reduccion.aplicada", calculo.reduccion.aplicada],
  ["rendimientoNetoReducido", calculo.rendimientoNetoReducido],
]
