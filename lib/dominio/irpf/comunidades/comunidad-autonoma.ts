import Decimal from "decimal.js"
import { Context, DateTime, Effect, Layer, Option } from "effect"

import {
  CatalogoNormativo,
  type ServicioCatalogoNormativo,
} from "../../../catalogo/catalogo-normativo"
import type { Consulta, ReglaAplicada } from "../../../catalogo/consulta"
import {
  type Aplicacion,
  conceptosMinimo,
  type FechaCivil,
  type ReglaEscala,
  type ReglaMinimos,
} from "../../../catalogo/esquema"
import type { AnioFiscal } from "../../normativa/anio-fiscal"
import type { DeduccionAutonomicaCatalogada } from "../../normativa/datos/deducciones-autonomicas-2025"
import { obtenerDeduccionAutonomicaCatalogada } from "../../normativa/datos/deducciones-autonomicas-2025"
import type { TramosIrpf } from "../../normativa/datos/irpf-estatal-2012-2026"
import {
  type FuenteEscala,
  fuenteEscalaAutonomica,
} from "../../normativa/datos/manuales-renta-aeat"
import type { ComunidadAutonoma } from "../caso-fiscal-anual"
import { DISCREPANCIAS_LEGACY } from "./discrepancias-legacy"
import {
  minimosDe,
  type MinimosPersonalesFamiliaresIrpf,
  tramosDe,
} from "./lectura-catalogo"

export interface EntradaParametrosComunidadAutonoma {
  readonly anio: AnioFiscal
  readonly comunidadAutonoma: ComunidadAutonoma
  readonly baseLiquidableGeneral?: Decimal | undefined
  /** Solo la pide el mínimo de Cataluña 2020-2021, que suma las dos bases. */
  readonly baseLiquidableAhorro?: Decimal | undefined
  readonly fechaFallecimiento?: Date | undefined
}

export interface EscalaAutonomicaIrpf {
  readonly comunidadAutonoma: ComunidadAutonoma
  readonly nombre: string
  readonly tramos: TramosIrpf
  readonly fuente: FuenteEscala
}

export interface ParametrosComunidadAutonoma {
  readonly _tag: "ParametrosComunidadAutonoma"
  readonly comunidadAutonoma: ComunidadAutonoma
  readonly anio: AnioFiscal
  readonly minimoAutonomicoIgualEstatal: boolean
  readonly escalaAutonomicaIgualEstatal: boolean
  readonly escalaEstatalGeneral: TramosIrpf
  readonly escalaAutonomica: EscalaAutonomicaIrpf
  readonly minimosEstatales: MinimosPersonalesFamiliaresIrpf
  readonly minimosAutonomicos: MinimosPersonalesFamiliaresIrpf
}

export interface ComunidadAutonomaNoSoportada {
  readonly _tag: "ComunidadAutonomaNoSoportada"
  readonly comunidadAutonoma: ComunidadAutonoma
  readonly anio: AnioFiscal
  readonly motivo: string
  readonly fuenteReconocida: string
}

export interface FechaFallecimientoInvalida {
  readonly _tag: "FechaFallecimientoInvalida"
  readonly motivo: string
}

export type ResultadoParametrosComunidadAutonoma =
  | ParametrosComunidadAutonoma
  | ComunidadAutonomaNoSoportada
  | FechaFallecimientoInvalida

const NOMBRES: Readonly<Record<ComunidadAutonoma, string>> = {
  "simulada-estatal": "Simulada estatal",
  andalucia: "Andalucía",
  aragon: "Aragón",
  asturias: "Principado de Asturias",
  "illes-balears": "Illes Balears",
  canarias: "Canarias",
  cantabria: "Cantabria",
  "castilla-la-mancha": "Castilla-La Mancha",
  "castilla-y-leon": "Castilla y León",
  catalunya: "Catalunya",
  extremadura: "Extremadura",
  galicia: "Galicia",
  madrid: "Comunidad de Madrid",
  murcia: "Región de Murcia",
  "la-rioja": "La Rioja",
  "comunitat-valenciana": "Comunitat Valenciana",
  ceuta: "Ceuta",
  melilla: "Melilla",
}

/**
 * Sin fallecimiento, el impuesto se devenga el 31 de diciembre (art. 12 LIRPF).
 * Un `Date` inválido no tiene devengo.
 */
const devengoDe = (
  anio: AnioFiscal,
  fechaFallecimiento?: Date
): Option.Option<FechaCivil> => {
  const primerDia = `${anio}-01-01` as FechaCivil
  const ultimoDia = `${anio}-12-31` as FechaCivil
  if (fechaFallecimiento === undefined) return Option.some(ultimoDia)
  return DateTime.make(fechaFallecimiento).pipe(
    Option.map(DateTime.formatIsoDateUtc),
    Option.map((dia) => {
      if (dia < primerDia) return primerDia
      return dia > ultimoDia ? ultimoDia : (dia as FechaCivil)
    })
  )
}

const nombreEscala = (
  comunidadAutonoma: ComunidadAutonoma,
  anio: AnioFiscal,
  { condiciones, gravamen }: Aplicacion
): string => {
  const nombre = NOMBRES[comunidadAutonoma]
  if (comunidadAutonoma === "simulada-estatal")
    return gravamen === "estatal" ? nombre : `${nombre} / art. 65 LIRPF ${anio}`

  const [supuesto] = condiciones.flatMap((condicion) => {
    if (condicion._tag === "DevengoDesde") return []
    if (condicion._tag === "DevengoAntesDe")
      return `fallecido antes del ${condicion.fecha.split("-").reverse().join("/")}`
    const limite = Number(condicion.limite).toFixed(2).replace(".", ",")
    return `base liquidable general ${condicion._tag === "MagnitudHasta" ? "hasta" : "superior a"} ${limite}`
  })
  return supuesto === undefined ? nombre : `${nombre} - ${supuesto}`
}

/**
 * La regla que rige con esas bases y sus adiciones. Si la ley pone un límite a
 * las bases y falta alguna, es la que rige por encima. El catálogo cubre todos
 * los ejercicios admitidos: un hueco o una lectura sin adjudicar es un defecto.
 */
const leer = Effect.fn("ParametrosNormativosIrpf.leer")(function* (
  catalogo: ServicioCatalogoNormativo,
  consulta: Consulta,
  bases: EntradaParametrosComunidadAutonoma
) {
  const resolucion = yield* Effect.orDie(catalogo.consultar(consulta))
  const elegir = () => {
    if (resolucion._tag === "Determinada") return resolucion.rama
    const ahorro =
      resolucion.magnitud === "base-liquidable-general"
        ? 0
        : bases.baseLiquidableAhorro
    return ahorro !== undefined &&
      bases.baseLiquidableGeneral?.plus(ahorro).lte(resolucion.limite) === true
      ? resolucion.hasta
      : resolucion.superiorA
  }
  return yield* Effect.forEach([elegir(), ...resolucion.adiciones], (rama) =>
    rama._tag === "Aplicable"
      ? Effect.succeed(rama.regla)
      : Effect.die(new Error(`Sin adjudicar: ${rama.lectura.aplicacion.id}`))
  )
})

// El compilador del catálogo rechaza una regla que no sea de su componente.
const tramosLeidos = (aplicadas: ReadonlyArray<ReglaAplicada>) =>
  tramosDe(aplicadas.map(({ regla }) => regla as ReglaEscala))
const minimosLeidos = (aplicadas: ReadonlyArray<ReglaAplicada>) => {
  if (aplicadas.length !== 1) throw new Error("Mínimos con adiciones")
  return aplicadas[0]!.regla as ReglaMinimos
}

const obtenerParametrosComunidadAutonoma = Effect.fn(
  "ParametrosNormativosIrpf.obtenerParametrosComunidadAutonoma"
)(function* (
  catalogo: ServicioCatalogoNormativo,
  entrada: EntradaParametrosComunidadAutonoma
): Effect.fn.Return<ResultadoParametrosComunidadAutonoma> {
  const { anio, comunidadAutonoma, fechaFallecimiento } = entrada
  if (anio < 2012 || anio > 2026)
    return {
      _tag: "ComunidadAutonomaNoSoportada",
      comunidadAutonoma,
      anio,
      motivo: `Escalas autonomicas del anio ${anio} aun no implementadas`,
      fuenteReconocida:
        "https://sede.agenciatributaria.gob.es/Sede/ayuda/manuales-videos-folletos/manuales-ayuda-presentacion/irpf-2025/8-cumplimentacion-irpf/8_4-cuota-integra/8_4_3-gravamen-base-liquidable-general/8_4_3_2-cuota-integra-autonomica.html",
    }
  if (anio === 2026 && comunidadAutonoma !== "simulada-estatal")
    return {
      _tag: "ComunidadAutonomaNoSoportada",
      comunidadAutonoma,
      anio,
      motivo:
        "IRPF 2026 solo esta modelado como caso técnico para soltero sin hijos con comunidad simulada estatal.",
      fuenteReconocida: "docs/fuentes/aeat/algoritmo-retenciones-2026.md",
    }

  const devengoPosible = devengoDe(anio, fechaFallecimiento)
  if (Option.isNone(devengoPosible))
    return {
      _tag: "FechaFallecimientoInvalida",
      motivo: "La fecha de fallecimiento no es una fecha válida.",
    }
  const devengo = devengoPosible.value
  const discrepancia = DISCREPANCIAS_LEGACY.find(
    ({ desde, hasta, residencia }) =>
      residencia === comunidadAutonoma && desde <= devengo && devengo <= hasta
  )
  // El caso simulado no es una residencia del catálogo: hasta 2015 toma la escala
  // de Ceuta y Melilla (art. 65 LIRPF) y después la estatal.
  const simulada = comunidadAutonoma === "simulada-estatal"
  const escalaAutonomicaIgualEstatal = simulada && anio > 2015
  const estatal = {
    residencia: simulada ? "ceuta" : comunidadAutonoma,
    gravamen: "estatal",
    devengo,
  } as const
  const autonomica = {
    ...estatal,
    gravamen: escalaAutonomicaIgualEstatal ? "estatal" : "autonomico",
  } as const
  const [escalaEstatal, minimoEstatal, escalaPropia, minimoPropio] =
    yield* Effect.all([
      leer(catalogo, { ...estatal, componente: "escala-general" }, entrada),
      leer(catalogo, { ...estatal, componente: "minimos" }, entrada),
      leer(catalogo, { ...autonomica, componente: "escala-general" }, entrada),
      leer(catalogo, { ...autonomica, componente: "minimos" }, entrada),
    ])
  const minimosEstatales = minimosLeidos(minimoEstatal)
  const minimosAutonomicos = minimosLeidos(minimoPropio)

  return {
    _tag: "ParametrosComunidadAutonoma",
    comunidadAutonoma,
    anio,
    minimoAutonomicoIgualEstatal:
      minimosAutonomicos.generalMayor65 === null &&
      conceptosMinimo.every(
        (concepto) =>
          minimosAutonomicos.cuantias[concepto] ===
          minimosEstatales.cuantias[concepto]
      ),
    escalaAutonomicaIgualEstatal,
    escalaEstatalGeneral: tramosLeidos(escalaEstatal),
    escalaAutonomica: {
      comunidadAutonoma,
      nombre: nombreEscala(
        comunidadAutonoma,
        anio,
        escalaPropia[0]!.aplicacion
      ),
      tramos: tramosLeidos(escalaPropia).map(([limite, ...resto]) => [
        new Decimal(discrepancia?.limites[limite.toString()] ?? limite),
        ...resto,
      ]),
      fuente: fuenteEscalaAutonomica(
        anio,
        comunidadAutonoma,
        devengo,
        escalaAutonomicaIgualEstatal
      ),
    },
    minimosEstatales: minimosDe(minimosEstatales),
    minimosAutonomicos: minimosDe(minimosAutonomicos),
  }
})

export interface ServicioParametrosNormativosIrpf {
  readonly obtenerParametrosComunidadAutonoma: (
    entrada: EntradaParametrosComunidadAutonoma
  ) => Effect.Effect<ResultadoParametrosComunidadAutonoma>
  readonly obtenerDeduccionAutonomicaCatalogada: (
    codigo: string
  ) => Effect.Effect<Option.Option<DeduccionAutonomicaCatalogada>>
}

export class ParametrosNormativosIrpf extends Context.Service<
  ParametrosNormativosIrpf,
  ServicioParametrosNormativosIrpf
>()(
  "irobopf/lib/dominio/irpf/comunidades/comunidad-autonoma/ParametrosNormativosIrpf"
) {
  static readonly layer = Layer.effect(
    ParametrosNormativosIrpf,
    Effect.map(CatalogoNormativo.asEffect(), (catalogo) => ({
      obtenerParametrosComunidadAutonoma: (entrada) =>
        obtenerParametrosComunidadAutonoma(catalogo, entrada),
      obtenerDeduccionAutonomicaCatalogada: (codigo) =>
        Effect.succeed(obtenerDeduccionAutonomicaCatalogada(codigo)),
    }))
  )
}
