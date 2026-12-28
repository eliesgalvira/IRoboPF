/**
 * Lo que entra en el evaluador de deducciones autonómicas de 2025 y lo que sale de él.
 *
 * Los esquemas se decodifican una vez, al entrar: las reglas reciben importes en `bigint` nunca
 * negativos, edades y recuentos en su rango y ningún campo desconocido.
 */
import { Schema, SchemaGetter } from "effect"

import { Residencia } from "../../../catalogo/esquema"
import { aniosFiscalesLegacy } from "../../normativa/anio-fiscal"
import { esFechaCivil } from "../base-imponible/fechas"
import type { CategoriaDeduccionAutonomica } from "../../normativa/datos/deducciones-autonomicas-2025"

const enBigInt = (importe: Schema.Codec<number | bigint>) =>
  importe.pipe(
    Schema.decodeTo(Schema.BigInt, {
      decode: SchemaGetter.transform((n: number | bigint) => BigInt(n)),
      encode: SchemaGetter.transform((n: bigint): number | bigint => n),
    })
  )
/** Importe con signo: `bigint` o `number` entero seguro; dentro del evaluador, siempre `bigint`. */
const Importe = enBigInt(Schema.Union([Schema.Int, Schema.BigInt]))
const Centimos = enBigInt(
  Schema.Union([
    Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(0))),
    Schema.BigInt.pipe(Schema.check(Schema.isGreaterThanOrEqualToBigInt(0n))),
  ])
)
const Cuenta = Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(1)))
const Edad = Schema.Int.pipe(
  Schema.check(Schema.isBetween({ minimum: 0, maximum: 150 }))
)
const Dias = Schema.Int.pipe(
  Schema.check(Schema.isBetween({ minimum: 0, maximum: 365 }))
)
/** Varias reglas la comparan como texto: tiene que ser una fecha real. */
const FechaDe2025 = Schema.String.pipe(
  Schema.check(
    Schema.makeFilter(
      (fecha: string) =>
        (esFechaCivil(fecha) && fecha.startsWith("2025-")) ||
        "tiene que ser una fecha de 2025 con la forma AAAA-MM-DD"
    )
  )
)
const DiscapacidadFiscal = Schema.Union([
  Schema.TaggedStruct("SinDiscapacidad", {}),
  Schema.TaggedStruct("Discapacidad33a64", {
    necesitaAyudaOMovilidadReducida: Schema.Boolean,
  }),
  Schema.TaggedStruct("Discapacidad65OMas", {}),
])

/** Parte del gasto o de la inversión con su propia clase, su ejercicio o sus días. */
export const ClasePartida2025 = Schema.Struct({
  /** Clase cerrada que admite la ficha; no hace falta si la ficha no distingue clases. */
  clase: Schema.optionalKey(Schema.String),
  baseCentimos: Centimos,
  /** Ayudas públicas que cubren esta partida. */
  ayudasCentimos: Schema.optionalKey(Centimos),
  dias: Schema.optionalKey(Dias),
  /** Ejercicio de la inversión, cuando la ficha acumula varios. */
  ejercicio: Schema.optionalKey(Schema.Int),
})
export type ClasePartida2025 = typeof ClasePartida2025.Encoded

export const PersonaSolicitud2025 = Schema.Struct({
  /** Lugar del hijo nacido o adoptado (1, 2, 3…) según el criterio de orden de la ficha. */
  orden: Schema.optionalKey(Cuenta),
  discapacidad: Schema.optionalKey(DiscapacidadFiscal),
  /** La discapacidad es psíquica: algunas fichas igualan su 33 % al 65 % física o sensorial. */
  discapacidadPsiquica: Schema.optionalKey(Schema.Boolean),
  /** Días de convivencia, de acogimiento o de la situación que la ficha bonifica. */
  dias: Schema.optionalKey(Dias),
  /** Meses del período con derecho por esta persona. */
  meses: Schema.optionalKey(
    Schema.Int.pipe(Schema.check(Schema.isBetween({ minimum: 0, maximum: 12 })))
  ),
  /** Edad cumplida al devengo. */
  edad: Schema.optionalKey(Edad),
  /** Clase cerrada que admite la ficha: lugar de los estudios, tipo de centro… */
  clase: Schema.optionalKey(Schema.String),
  gastoCentimos: Schema.optionalKey(Centimos),
  /** Becas y ayudas públicas que cubren ese gasto. */
  ayudasCentimos: Schema.optionalKey(Centimos),
  /** Gastos por esta persona repartidos por clase. */
  partidas: Schema.optionalKey(Schema.Array(ClasePartida2025)),
  /** Contribuyentes con derecho por esta persona, si no son los de la solicitud. */
  titularesConDerecho: Schema.optionalKey(Cuenta),
})
export type PersonaSolicitud2025 = typeof PersonaSolicitud2025.Encoded

export const SolicitudDeduccionAutonomica2025 = Schema.Struct({
  /** Código canónico de la ficha en el catálogo de 2025. */
  codigo: Schema.String,
  /** Número de unidades (hijos, personas, viviendas, contratos); por defecto, una. */
  unidades: Schema.optionalKey(Centimos),
  /** Base de gasto, inversión o donativo en céntimos. */
  baseCentimos: Schema.optionalKey(Centimos),
  /** Número de contribuyentes con derecho para prorrateo por partes iguales; por defecto 1. */
  titularesConDerecho: Schema.optionalKey(Cuenta),
  /** Clase cerrada que admite la ficha: zona, vehículo, modalidad de la inversión… */
  clase: Schema.optionalKey(Schema.String),
  /** La base repartida por clases, en las fichas con un porcentaje o un límite por clase. */
  partidas: Schema.optionalKey(Schema.Array(ClasePartida2025)),
  /** Parámetros cualitativos de la ficha. */
  modalidad: Schema.optionalKey(
    Schema.Struct({
      categoriaFamiliaNumerosa: Schema.optionalKey(
        Schema.Literals(["general", "especial"])
      ),
      discapacidad65: Schema.optionalKey(Schema.Boolean),
      colectivoCualificado: Schema.optionalKey(Schema.Boolean),
      conDescendientes: Schema.optionalKey(Schema.Boolean),
      numeroHijos: Schema.optionalKey(Cuenta),
      /** Todos los hijos de la solicitud vienen del mismo parto o adopción múltiple. */
      partoMultiple: Schema.optionalKey(Schema.Boolean),
      /** Reside en el municipio o zona que la ficha bonifica (población, despoblación). */
      municipioCualificado: Schema.optionalKey(Schema.Boolean),
      /** Personas cuya renta suma la ficha para su límite: la unidad familiar del art. 82 LIRPF o el grupo que diga la ficha. */
      unidadFamiliar: Schema.optionalKey(
        Schema.Struct({
          miembros: Cuenta,
          /** Bases imponibles general y del ahorro de los demás miembros, declaren o no. */
          basesImponiblesRestoCentimos: Importe,
        })
      ),
    })
  ),
  /** Una entrada por persona que da derecho (hijo, menor acogido, miembro con discapacidad). */
  personas: Schema.optionalKey(Schema.Array(PersonaSolicitud2025)),
  /** Días del período impositivo con el contrato de alquiler en vigor, en fichas que prorratean el límite por días. */
  diasContrato: Schema.optionalKey(Dias),
  /** Una entrada por vivienda que da derecho, con la cuota de propiedad o usufructo del contribuyente. */
  inmuebles: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        /** Cuota exacta `numerador / denominador`; `1 / 1` si es suya entera. */
        participacion: Schema.Struct({
          numerador: Cuenta,
          denominador: Cuenta,
        }),
      })
    )
  ),
  /** Todas las viviendas en propiedad o usufructo del contribuyente, con cualquier cuota y la habitual incluida, en fichas que limitan su número. */
  viviendasEnTitularidad: Schema.optionalKey(Cuenta),
  /** Habitantes del municipio, en fichas que gradúan por población. */
  habitantesMunicipio: Schema.optionalKey(Cuenta),
  /** Ejercicio en que nació el derecho: el traslado, el préstamo, el primer pago. */
  ejercicioOrigen: Schema.optionalKey(Schema.Int),
  /** Cifra de un ejercicio anterior con la que compara la ficha: la renta del año del traslado, los intereses de 2024. */
  cifraAnteriorCentimos: Schema.optionalKey(Centimos),
  /** Precio o valor del bien, en fichas que lo limitan. */
  valorBienCentimos: Schema.optionalKey(Centimos),
  /** Lo pagado por todos los que comparten el gasto; sin él, lo pagó entero el contribuyente. */
  gastoTotalCentimos: Schema.optionalKey(Centimos),
  /** Ayudas públicas que cubren el gasto y que la ficha descuenta. */
  ayudasCentimos: Schema.optionalKey(Centimos),
  /** Lo que queda de una base máxima plurianual tras las bases ya deducidas. */
  saldoBaseCentimos: Schema.optionalKey(Centimos),
  /** Deducción de ejercicios anteriores pendiente de aplicar. */
  saldoAnteriorCentimos: Schema.optionalKey(Centimos),
  /** Parte de la cuota íntegra autonómica que corresponde a rendimientos del trabajo y de actividades. */
  cuotaTrabajoActividadesCentimos: Schema.optionalKey(Centimos),
  /** Deducción estatal por la misma base, en fichas con límite conjunto. */
  deduccionEstatalMismaBaseCentimos: Schema.optionalKey(Centimos),
  /** Parte de la base de este donativo que ya dio la deducción estatal (art. 68.3 LIRPF). */
  baseEstatalMismaDonacionCentimos: Schema.optionalKey(Centimos),
  /** Bases de los donativos que ya dieron deducción estatal y ocupan el límite del 10 %. */
  basesEstatalesDonativosCentimos: Schema.optionalKey(Centimos),
  /** Base de la deducción estatal por inversión en vivienda habitual (DT 18.ª LIRPF), que ocupa la base máxima. */
  baseEstatalViviendaCentimos: Schema.optionalKey(Centimos),
  /**
   * Importe ya cuantificado en céntimos bajo responsabilidad del declarante (requiere
   * `requisitosAcreditados: true`). Vale para cualquier ficha y es la única vía de las que no
   * tienen regla.
   */
  importeAcreditadoCentimos: Schema.optionalKey(Centimos),
  requisitosAcreditados: Schema.optionalKey(Schema.Boolean),
})
export type SolicitudDeduccionAutonomica2025 =
  typeof SolicitudDeduccionAutonomica2025.Encoded
/** La solicitud ya decodificada, como la leen las reglas. */
export type Solicitud = typeof SolicitudDeduccionAutonomica2025.Type

export const EntradaDeduccionesAutonomicas2025 = Schema.Struct({
  ejercicio: Schema.Literals(aniosFiscalesLegacy),
  residencia: Residencia,
  baseImponibleGeneralCentimos: Importe,
  baseImponibleAhorroCentimos: Importe,
  cuotaIntegraAutonomicaCentimos: Centimos,
  /** Cuota íntegra estatal (casilla 0545). */
  cuotaIntegraEstatalCentimos: Schema.optionalKey(Centimos),
  /** Cuotas de la base liquidable general (casillas 0532 y 0533), de las que salen los tipos medios. */
  cuotaGeneralEstatalCentimos: Schema.optionalKey(Centimos),
  cuotaGeneralAutonomicaCentimos: Schema.optionalKey(Centimos),
  /** Base liquidable general sometida a gravamen (casilla 0505). */
  baseLiquidableGeneralGravadaCentimos: Schema.optionalKey(Importe),
  /** Lo que ya minora la cuota autonómica sin contar las solicitudes: la mitad autonómica de las deducciones estatales y otras autonómicas. */
  deduccionesPreviasCuotaAutonomicaCentimos: Schema.optionalKey(Centimos),
  /** Claves de las deducciones estatales a las que tiene derecho: algunas fichas lo excluyen. */
  deduccionesEstatales: Schema.optionalKey(Schema.Array(Schema.String)),
  /** Edad cumplida del contribuyente a fecha de devengo (obligatoria en deducciones con requisito de edad). */
  edadContribuyente: Schema.optionalKey(Edad),
  /** Discapacidad acreditada del contribuyente (obligatoria en deducciones por discapacidad del contribuyente). */
  discapacidadContribuyente: Schema.optionalKey(DiscapacidadFiscal),
  /** Mínimo del contribuyente del gravamen estatal (casilla 0511). */
  minimoContribuyenteEstatalCentimos: Schema.optionalKey(Centimos),
  /** Mínimo personal y familiar del gravamen autonómico (casilla 0520), que restan algunos límites de renta. */
  minimoPersonalFamiliarAutonomicoCentimos: Schema.optionalKey(Centimos),
  /** Mínimo personal y familiar del gravamen estatal (casilla 0519). */
  minimoPersonalFamiliarEstatalCentimos: Schema.optionalKey(Centimos),
  /** Mínimo por descendientes del gravamen autonómico (casilla 0514). */
  minimoDescendientesAutonomicoCentimos: Schema.optionalKey(Centimos),
  /** Mínimo por descendientes del gravamen estatal (casilla 0513). */
  minimoDescendientesEstatalCentimos: Schema.optionalKey(Centimos),
  /** Suma de las bases liquidables general y del ahorro (casillas 0500 y 0510). */
  baseLiquidableGeneralYAhorroCentimos: Schema.optionalKey(Importe),
  /** Base liquidable del ahorro (casilla 0510). */
  baseLiquidableAhorroCentimos: Schema.optionalKey(Importe),
  /** Rendimientos íntegros del trabajo. */
  rendimientoIntegroTrabajoCentimos: Schema.optionalKey(Importe),
  /** Rendimiento neto reducido del trabajo (casilla 0025). */
  rendimientoNetoReducidoTrabajoCentimos: Schema.optionalKey(Importe),
  /** Suma del resto de rendimientos netos, ganancias y pérdidas e imputaciones. */
  restoRentasCentimos: Schema.optionalKey(Importe),
  /** Toda la renta es del trabajo o de actividades: su parte de la cuota es la cuota entera. */
  soloTrabajoYActividades: Schema.optionalKey(Schema.Boolean),
  /** Fecha de devengo AAAA-MM-DD; sin ella, el 31 de diciembre. */
  fechaDevengo: Schema.optionalKey(FechaDe2025),
  solicitudes: Schema.Array(SolicitudDeduccionAutonomica2025),
})
export type EntradaDeduccionesAutonomicas2025 =
  typeof EntradaDeduccionesAutonomicas2025.Encoded

/** Una ficha se calcula con su regla o solo admite el importe declarado con su acreditación. */
export type ModoEvaluacion2025 =
  | "regla_calculada"
  | "acreditacion_manual_trazada"

export interface DeduccionAutonomica2025Aplicada {
  readonly codigo: string
  readonly nombre: string
  readonly territorio: Residencia
  readonly categoria: CategoriaDeduccionAutonomica
  readonly modo: ModoEvaluacion2025
  readonly derechoCentimos: bigint
  readonly operacion: string
  readonly normativa: string
  readonly paginasManual: ReadonlyArray<number>
}

export interface RechazoDeduccionesAutonomicas2025 {
  readonly _tag: "Rechazadas"
  readonly motivo:
    | "EjercicioFueraDeVigencia2025"
    | "CodigoDesconocido"
    | "TerritorioIncompatible"
    | "CodigoDuplicado"
    | "IncompatibilidadMutua"
    | "ParametrosInvalidos"
    | "RequiereAcreditacionManual2025"
  readonly detalle: string
}

export type ResultadoDeduccionesAutonomicas2025 =
  | {
      readonly _tag: "Calculadas"
      readonly deducciones: ReadonlyArray<DeduccionAutonomica2025Aplicada>
      readonly derechoTotalCentimos: bigint
      readonly aplicadoEnCuotaCentimos: bigint
      readonly noAplicadoCentimos: bigint
    }
  | RechazoDeduccionesAutonomicas2025
