import Decimal from "decimal.js"
import { Effect, Schema } from "effect"

import {
  CatalogoNormativo,
  type ServicioCatalogoNormativo,
  SinCobertura,
} from "../../../catalogo/catalogo-normativo"
import { ejercicioDe } from "../../../catalogo/compilar"
import type { Cierre, Procedencia, Rama } from "../../../catalogo/consulta"
import {
  type AplicacionId,
  type DecimalCanonico,
  FechaCivil,
  Gravamen,
  type Magnitud,
  Residencia,
  type ReglaMinimos,
  type Sha256,
} from "../../../catalogo/esquema"
import {
  aniosFiscalesLegacy,
  type AnioFiscal,
} from "../../normativa/anio-fiscal"
import {
  fechaDevengo,
  type Devengo,
  type ReferenciaNormativa,
  type Referencias,
} from "../trabajo/traza-normativa"

// Las cuantías de los arts. 57 a 60, estatales y autonómicas, salen del
// catálogo normativo C1 (`lib/catalogo`). Este módulo conserva solo lo que el
// catálogo no modela: las normas comunes del art. 61, el reparto del art.
// 56.2 y las condiciones de elegibilidad de los arts. 58 y 59.

/** Normas comunes del art. 61, elegibilidad y reparto del art. 56.2 de un ejercicio. */
export interface NormasComunesMinimos {
  /** 61.4.ª: cuantía por descendiente fallecido en el ejercicio. */
  readonly fallecimientoDescendienteCentimos: number
  /** 61.4.ª: cuantía por ascendiente fallecido; la regla no existe hasta 2015. */
  readonly fallecimientoAscendienteCentimos: number | null
  /** 61.5.ª desde 2015: con fallecimiento del ascendiente, la mitad se mide hasta esa fecha. */
  readonly convivenciaHastaFallecimientoAscendiente: boolean
  readonly umbralRentasFamiliarCentimos: number
  readonly umbralDeclaracionFamiliarCentimos: number
  readonly referencias: {
    /** 58.1: menor de 25 años o con discapacidad, convivencia y rentas. */
    readonly descendientes: ReferenciaNormativa
    /** 58.2: incremento por menor de 3 años. */
    readonly incrementoMenor3: ReferenciaNormativa
    /** 58.2: el incremento en la adopción o el acogimiento, sea cual sea la edad. */
    readonly incrementoAdopcion: ReferenciaNormativa
    /** 59.1: mayor de 65 años o con discapacidad, convivencia y rentas. */
    readonly ascendientes: ReferenciaNormativa
    readonly prorrateo: ReferenciaNormativa
    readonly declaracion: ReferenciaNormativa
    readonly devengo: ReferenciaNormativa
    readonly fallecimiento: ReferenciaNormativa
    readonly convivenciaAscendiente: ReferenciaNormativa
    readonly reparto: ReferenciaNormativa
  }
}

const BOE_API =
  "https://www.boe.es/datosabiertos/api/legislacion-consolidada/id"
const LIRPF = "BOE-A-2006-20764"
const LEY_39_2010 = "BOE-A-2010-19703"
const LEY_26_2014 = "BOE-A-2014-12327"
const LEY_22_2009 = "BOE-A-2009-20375"

const referencia = ({
  norma,
  bloque,
  cita,
  redaccion = norma,
  vigenteDesde,
  desde,
  hasta,
  sha256,
  literal,
}: {
  readonly norma: string
  readonly bloque: string
  readonly cita: string
  readonly redaccion?: string
  readonly vigenteDesde: string
  readonly desde: AnioFiscal
  readonly hasta: AnioFiscal
  readonly sha256: string
  readonly literal: string
}): ReferenciaNormativa => ({
  norma,
  cita,
  bloque,
  redaccion,
  vigenteDesde,
  ejercicios: { desde, hasta },
  verificacion: {
    estado: "verificado_boe",
    url: `${BOE_API}/${norma}/texto/bloque/${bloque}`,
    sha256,
    literal,
  },
})

// Huellas de los bloques consolidados, idénticas en la API del BOE el
// 19-12-2026 y en el corpus del corte normativo del 29-11-2026.
const SHA = {
  a56: "7d6a2a2e28ca1b4ae5d44c1dd7166023d6355d4d26126be010b852045807f1b1",
  a58: "c3e72ca8c89fa2a92d68c8a760e515415fa924cd73f3e04030b965e416311a21",
  a59: "064ced7406adaab047fd8fa8919f1584dd98fe124d5d8c91c724fd2b5f0e0bdd",
  a61: "f7bbcdf8227410ed01bbec54e0e0f5b6631a755038b8aa8f94b95d38a2d6de9d",
  ley22a46: "4b989b44f0bf648d980216732b13852c0934d1240a802a86fcdba248de872217",
} as const

type Periodo = "2012-2014" | "2015-2026"

const lirpf = (
  articulo: "a58" | "a59" | "a61",
  apartado: string,
  periodo: Periodo,
  literal: string
) => {
  const desde2015 = periodo === "2015-2026"
  return referencia({
    norma: LIRPF,
    bloque: articulo,
    cita: `Ley 35/2006, art. ${articulo.slice(1)}${apartado}`,
    redaccion: desde2015 ? LEY_26_2014 : LEY_39_2010,
    vigenteDesde: desde2015 ? "2015-01-01" : "2011-01-12",
    desde: desde2015 ? 2015 : 2012,
    hasta: desde2015 ? 2026 : 2014,
    sha256: SHA[articulo],
    literal,
  })
}

const reparto = referencia({
  norma: LIRPF,
  bloque: "a56",
  cita: "Ley 35/2006, art. 56.2",
  redaccion: LEY_22_2009,
  vigenteDesde: "2010-01-01",
  desde: 2012,
  hasta: 2026,
  sha256: SHA.a56,
  literal:
    "2. Cuando la base liquidable general sea superior al importe del mínimo personal y familiar, éste formará parte de la base liquidable general. Cuando la base liquidable general sea inferior al importe del mínimo personal y familiar, éste formará parte de la base liquidable general por el importe de esta última y de la base liquidable del ahorro por el resto. Cuando no exista base liquidable general, el mínimo personal y familiar formará parte de la base liquidable del ahorro.",
})

/** Art. 56.3 y art. 46.1.a de la Ley 22/2009: el gravamen autonómico usa las cuantías aprobadas por la comunidad. */
export const REFERENCIAS_GRAVAMEN_AUTONOMICO: Referencias = [
  referencia({
    norma: LIRPF,
    bloque: "a56",
    cita: "Ley 35/2006, art. 56.3 (redacción de la Ley 22/2009)",
    redaccion: LEY_22_2009,
    vigenteDesde: "2010-01-01",
    desde: 2012,
    hasta: 2026,
    sha256: SHA.a56,
    literal:
      "3. El mínimo personal y familiar será el resultado de sumar el mínimo del contribuyente y los mínimos por descendientes, ascendientes y discapacidad a que se refieren los artículos 57, 58, 59 y 60 de esta Ley, incrementados o disminuidos a efectos de cálculo del gravamen autonómico en los importes que, de acuerdo con lo establecido en la Ley 22/2009, por el que se regula el sistema de financiación de las Comunidades Autónomas de régimen común y Ciudades con Estatuto de Autonomía, hayan sido aprobados por la Comunidad Autónoma.",
  }),
  referencia({
    norma: LEY_22_2009,
    bloque: "a46",
    cita: "Ley 22/2009, art. 46.1.a",
    vigenteDesde: "2010-01-01",
    desde: 2012,
    hasta: 2026,
    sha256: SHA.ley22a46,
    literal:
      "a) El importe del mínimo personal y familiar aplicable para el cálculo del gravamen autonómico. A estos efectos, las Comunidades Autónomas podrán establecer incrementos o disminuciones en las",
  }),
]

const normasComunes = (periodo: Periodo): NormasComunesMinimos => {
  const desde2015 = periodo === "2015-2026"
  return {
    fallecimientoDescendienteCentimos: desde2015 ? 240_000 : 183_600,
    fallecimientoAscendienteCentimos: desde2015 ? 115_000 : null,
    convivenciaHastaFallecimientoAscendiente: desde2015,
    umbralRentasFamiliarCentimos: 800_000,
    umbralDeclaracionFamiliarCentimos: 180_000,
    referencias: {
      descendientes: lirpf(
        "a58",
        ".1",
        periodo,
        "por cada uno de ellos menor de veinticinco años o con discapacidad cualquiera que sea su edad, siempre que conviva con el contribuyente y no tenga rentas anuales, excluidas las exentas, superiores a 8.000 euros"
      ),
      incrementoMenor3: lirpf(
        "a58",
        ".2",
        periodo,
        "Cuando el descendiente sea menor de tres años, el mínimo a que se refiere el apartado 1 anterior se aumentará en"
      ),
      incrementoAdopcion: lirpf(
        "a58",
        ".2",
        periodo,
        "En los supuestos de adopción o acogimiento, tanto preadoptivo como permanente, dicho aumento se producirá, con independencia de la edad del menor, en el período impositivo en que se inscriba en el Registro Civil y en los dos siguientes."
      ),
      ascendientes: lirpf(
        "a59",
        ".1",
        periodo,
        "por cada uno de ellos mayor de 65 años o con discapacidad cualquiera que sea su edad que conviva con el contribuyente y no tenga rentas anuales, excluidas las exentas, superiores a 8.000 euros"
      ),
      prorrateo: lirpf(
        "a61",
        ", norma 1.ª",
        periodo,
        "1.ª Cuando dos o más contribuyentes tengan derecho a la aplicación del mínimo por descendientes, ascendientes o discapacidad, respecto de los mismos ascendientes o descendientes, su importe se prorrateará entre ellos por partes iguales."
      ),
      declaracion: lirpf(
        "a61",
        ", norma 2.ª",
        periodo,
        "2.ª No procederá la aplicación del mínimo por descendientes, ascendientes o discapacidad, cuando los ascendientes o descendientes que generen el derecho a los mismos presenten declaración por este Impuesto con rentas superiores a 1.800 euros."
      ),
      devengo: lirpf(
        "a61",
        ", norma 3.ª",
        periodo,
        `3.ª La determinación de las circunstancias personales y familiares que deban tenerse en cuenta a efectos de lo establecido en los artículos 57, 58, 59 y 60 de esta ${desde2015 ? "Ley" : "ley"}, se realizará atendiendo a la situación existente en la fecha de devengo del Impuesto.`
      ),
      fallecimiento: lirpf(
        "a61",
        ", norma 4.ª",
        periodo,
        desde2015
          ? "4.ª No obstante lo dispuesto en el apartado anterior, en caso de fallecimiento de un descendiente o ascendiente que genere el derecho al mínimo por descendientes o ascendientes, la cuantía será de 2.400 euros anuales o 1.150 euros anuales por ese descendiente o ascendiente, respectivamente."
          : "4.ª No obstante lo dispuesto en el apartado anterior, en caso de fallecimiento de un descendiente que genere el derecho al mínimo por descendientes, la cuantía será de 1.836 euros anuales por ese descendiente."
      ),
      convivenciaAscendiente: lirpf(
        "a61",
        ", norma 5.ª",
        periodo,
        desde2015
          ? "5.ª Para la aplicación del mínimo por ascendientes, será necesario que éstos convivan con el contribuyente, al menos, la mitad del período impositivo o, en el caso de fallecimiento del ascendiente antes de la finalización de este, la mitad del período transcurrido entre el inicio del período impositivo y la fecha de fallecimiento."
          : "5.ª Para la aplicación del mínimo por ascendientes, será necesario que éstos convivan con el contribuyente, al menos, la mitad del período impositivo."
      ),
      reparto,
    },
  }
}

const NORMAS_2012_A_2014 = normasComunes("2012-2014")
const NORMAS_DESDE_2015 = normasComunes("2015-2026")

export const normasComunesMinimos = (
  ejercicio: AnioFiscal
): NormasComunesMinimos =>
  ejercicio <= 2014 ? NORMAS_2012_A_2014 : NORMAS_DESDE_2015

// ---------------------------------------------------------------------------
// Cuantías del catálogo C1.

/**
 * Rama elegida cuando la aplicación depende de una magnitud de la
 * liquidación (Cataluña 2020-2021: suma de bases liquidables hasta 12.450 €).
 */
export interface CondicionEvaluada {
  readonly magnitud: Magnitud
  readonly limite: DecimalCanonico
  readonly valorCentimos: number
  readonly rama: "hasta" | "superiorA"
}

/**
 * Mínimos de un gravamen resueltos en C1: la regla con sus 19 cuantías, la
 * aplicación aprobada que la hace vigente para la residencia y el devengo, y
 * la procedencia de cada literal.
 */
export interface CuantiasMinimosResueltas {
  readonly gravamen: Gravamen
  readonly aplicacion: AplicacionId
  readonly regla: ReglaMinimos
  readonly procedencia: ReadonlyArray<Procedencia>
  readonly condicion: CondicionEvaluada | null
}

export interface NormativaMinimos {
  readonly ejercicio: AnioFiscal
  readonly residencia: Residencia
  readonly devengo: FechaCivil
  /** Identidad (SHA-256 canónico) del catálogo del que salen las cuantías. */
  readonly catalogo: Sha256
  readonly cierre: Cierre
  readonly estatal: CuantiasMinimosResueltas
  readonly autonomico: CuantiasMinimosResueltas
  readonly normasComunes: NormasComunesMinimos
}

/**
 * El catálogo cubre los mínimos, pero ningún importe declarable puede
 * depender de lo que devuelve para estas bases: la rama aplicable es una
 * lectura sin adjudicación aprobada (Cataluña 2021 antes de la STC 186/2021
 * con bases de hasta 12.450 €) o hay adiciones que los mínimos no prevén.
 */
export class MinimosNoDeterminados extends Schema.TaggedErrorClass<MinimosNoDeterminados>()(
  "MinimosNoDeterminados",
  {
    residencia: Residencia,
    gravamen: Gravamen,
    devengo: FechaCivil,
    motivo: Schema.Literals(["AdjudicacionPendiente", "AdicionesNoPrevistas"]),
    aplicaciones: Schema.Array(Schema.String),
  }
) {}

export interface BasesLiquidables {
  readonly generalCentimos: number
  readonly ahorroCentimos: number
}

export interface ConsultaNormativaMinimos {
  readonly residencia: Residencia
  /** 31 de diciembre o fecha de fallecimiento; el ejercicio es su año. */
  readonly devengo: FechaCivil
  /** Bases liquidables del art. 50, antes del mínimo: deciden las ramas condicionadas. */
  readonly basesLiquidables: BasesLiquidables
}

const dosCifras = (n: number) => String(n).padStart(2, "0")

/** Fecha civil del catálogo para el devengo del ejercicio. */
export const fechaCivilDevengo = (
  ejercicio: AnioFiscal,
  devengo: Devengo
): FechaCivil => {
  const { anio, mes, dia } = fechaDevengo(ejercicio, devengo)
  return `${anio}-${dosCifras(mes)}-${dosCifras(dia)}` as FechaCivil
}

/** Cuantía del catálogo en céntimos. */
export const centimosDe = (valor: DecimalCanonico): number =>
  new Decimal(valor).mul(100).toNumber()

const valorMagnitud = (magnitud: Magnitud, bases: BasesLiquidables) => {
  switch (magnitud) {
    case "base-liquidable-general":
      return bases.generalCentimos
    case "suma-bases-liquidables-general-y-ahorro":
      return bases.generalCentimos + bases.ahorroCentimos
  }
}

const aplicacionDe = (rama: Rama): AplicacionId =>
  rama._tag === "Aplicable"
    ? rama.regla.aplicacion.id
    : rama.lectura.aplicacion.id

const resolverGravamen = Effect.fn("NormativaMinimos.resolverGravamen")(
  function* (
    catalogo: ServicioCatalogoNormativo,
    { residencia, devengo, basesLiquidables }: ConsultaNormativaMinimos,
    gravamen: Gravamen
  ) {
    const resolucion = yield* catalogo.consultar({
      residencia,
      gravamen,
      componente: "minimos",
      devengo,
    })
    const noDeterminados = (
      motivo: MinimosNoDeterminados["motivo"],
      aplicaciones: ReadonlyArray<AplicacionId>
    ) =>
      new MinimosNoDeterminados({
        residencia,
        gravamen,
        devengo,
        motivo,
        aplicaciones,
      })

    if (resolucion.adiciones.length > 0) {
      return yield* noDeterminados(
        "AdicionesNoPrevistas",
        resolucion.adiciones.map(aplicacionDe)
      )
    }
    const elegida = ((): {
      readonly rama: Rama
      readonly condicion: CondicionEvaluada | null
    } => {
      if (resolucion._tag === "Determinada") {
        return { rama: resolucion.rama, condicion: null }
      }
      const valorCentimos = valorMagnitud(resolucion.magnitud, basesLiquidables)
      const hasta = new Decimal(valorCentimos).lte(
        new Decimal(resolucion.limite).mul(100)
      )
      return {
        rama: hasta ? resolucion.hasta : resolucion.superiorA,
        condicion: {
          magnitud: resolucion.magnitud,
          limite: resolucion.limite,
          valorCentimos,
          rama: hasta ? "hasta" : "superiorA",
        },
      }
    })()
    // Solo la rama que eligen las bases debe estar aprobada: la otra no
    // decide ningún importe.
    if (elegida.rama._tag === "Pendiente") {
      return yield* noDeterminados("AdjudicacionPendiente", [
        aplicacionDe(elegida.rama),
      ])
    }
    const resuelta: CuantiasMinimosResueltas = {
      gravamen,
      aplicacion: elegida.rama.regla.aplicacion.id,
      // El compilador rechaza (ReglaIncompatible) unos mínimos cuya regla no
      // sea de mínimos.
      regla: elegida.rama.regla.regla as ReglaMinimos,
      procedencia: elegida.rama.regla.procedencia,
      condicion: elegida.condicion,
    }
    return { resuelta, cierre: resolucion.cierre }
  }
)

const esAnioFiscal = (ejercicio: number): ejercicio is AnioFiscal =>
  (aniosFiscalesLegacy as ReadonlyArray<number>).includes(ejercicio)

/**
 * Resuelve en el catálogo C1 los mínimos estatales y autonómicos de una
 * residencia y un devengo, y los une a las normas comunes del ejercicio.
 * Falla en cerrado: sin aplicación (`SinCobertura`) o con una rama que
 * ningún importe declarable puede usar (`MinimosNoDeterminados`); nunca
 * recurre a otro ejercicio, otra residencia ni una tabla propia.
 */
export const resolverNormativaMinimos = Effect.fn("NormativaMinimos.resolver")(
  function* (consulta: ConsultaNormativaMinimos) {
    const ejercicio = ejercicioDe(consulta.devengo)
    if (!esAnioFiscal(ejercicio)) {
      return yield* new SinCobertura({
        residencia: consulta.residencia,
        gravamen: "estatal",
        componente: "minimos",
        devengo: consulta.devengo,
      })
    }
    const catalogo = yield* CatalogoNormativo
    const estatal = yield* resolverGravamen(catalogo, consulta, "estatal")
    const autonomico = yield* resolverGravamen(catalogo, consulta, "autonomico")
    const normativa: NormativaMinimos = {
      ejercicio,
      residencia: consulta.residencia,
      devengo: consulta.devengo,
      catalogo: catalogo.identidad,
      cierre: estatal.cierre,
      estatal: estatal.resuelta,
      autonomico: autonomico.resuelta,
      normasComunes: normasComunesMinimos(ejercicio),
    }
    return normativa
  }
)
