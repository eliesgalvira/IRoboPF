/**
 * Lo que una regla puede preguntar.
 *
 * `Hechos` junta la solicitud de una ficha con las cifras de la liquidación y ofrece cada hecho ya
 * comprobado: leer uno que falta o no vale interrumpe la regla, así que las reglas solo escriben el
 * cálculo. Hay tres interrupciones:
 *
 * - `exige`: falta un dato o es inválido; la declaración se rechaza.
 * - `declarar`: el caso cae donde las fuentes no se ponen de acuerdo o piden algo que la solicitud
 *   no recoge; se rechaza porque solo cabe el importe declarado.
 * - `sinDerecho`: se incumple un requisito que el motor sí comprueba; la deducción es cero.
 */
import type { FichaDeduccionAutonomica } from "../../normativa/datos/deducciones-autonomicas-2025"
import type { DiscapacidadFiscal } from "../caso-fiscal-anual"
import { INVERSION_VIVIENDA_ESTATAL } from "./comunidad"
import { diasDesdeInicioDelAnio } from "../trabajo/traza-normativa"
import { Cuantia, eur, eurosBigInt } from "./cuantia"
import type {
  ClasePartida2025,
  PersonaSolicitud2025,
  RechazoDeduccionesAutonomicas2025,
  Solicitud,
} from "./solicitud"

/** Corta el cálculo: la declaración se rechaza por `motivo` o la ficha no da derecho. */
export class Interrupcion {
  constructor(
    readonly motivo: RechazoDeduccionesAutonomicas2025["motivo"] | "SinDerecho",
    readonly detalle: string
  ) {}
}

/** Cómo sigue quien no puede calcular la ficha con sus hechos. */
export const DECLARA_EL_IMPORTE =
  "con 'importeAcreditadoCentimos' y 'requisitosAcreditados: true'"

/** Cifras de la liquidación, ya en `bigint`; `null` si la entrada no trae la casilla. */
export interface CifrasLiquidacion {
  readonly biGeneral: bigint
  readonly biAhorro: bigint
  /** Cuota íntegra autonómica (casilla 0546), nunca negativa. */
  readonly cuotaIntegra: bigint
  /** Cuota íntegra estatal (casilla 0545). */
  readonly cuotaIntegraEstatal: bigint | null
  /** Cuotas de la base general y base general sometida a gravamen (casillas 0532, 0533 y 0505). */
  readonly cuotaGeneralEstatal: bigint | null
  readonly cuotaGeneralAutonomica: bigint | null
  readonly baseGeneralGravada: bigint | null
  readonly minimoAutonomico: bigint | null
  readonly minimoEstatal: bigint | null
  /** Mínimo del contribuyente estatal (casilla 0511). */
  readonly minimoContribuyenteEstatal: bigint | null
  readonly minimoDescendientesAutonomico: bigint | null
  readonly minimoDescendientesEstatal: bigint | null
  readonly baseLiquidable: bigint | null
  readonly baseLiquidableAhorro: bigint | null
  readonly integroTrabajo: bigint | null
  readonly netoReducidoTrabajo: bigint | null
  readonly restoRentas: bigint | null
  readonly soloTrabajoYActividades: boolean
  /** Lo que ya minora la cuota autonómica sin contar las solicitudes. */
  readonly deduccionesPrevias: bigint | null
  readonly fechaDevengo: string | null
  readonly edad: number | undefined
  readonly discapacidad: DiscapacidadFiscal | undefined
  readonly solicitudes: ReadonlyArray<Solicitud>
  /** Claves de las deducciones estatales con derecho. */
  readonly deduccionesEstatales: ReadonlyArray<string>
  /** Derecho reconocido a las fichas de la declaración que no están en `excluidas`. */
  readonly derechoSalvo: (excluidas: ReadonlyArray<string>) => bigint
}

/** Importe por lugar (primero, segundo…); el último vale para los siguientes. */
type Escala = readonly [bigint, ...Array<bigint>]

const enEscala = (importes: Escala, lugar: number): bigint =>
  importes[Math.min(lugar, importes.length) - 1]!

const con33 = (d: DiscapacidadFiscal | undefined) =>
  d !== undefined && d._tag !== "SinDiscapacidad"

/** Una persona que da derecho; sus campos se comprueban al leerlos, como los de `Hechos`. */
export class Persona {
  constructor(
    private readonly h: Hechos,
    private readonly p: typeof PersonaSolicitud2025.Type
  ) {}

  /** Lugar del hijo (1, 2, 3…) según el criterio de la ficha. */
  get orden(): number {
    return (
      this.p.orden ??
      this.h.exige("en cada persona 'orden', el lugar del hijo (1, 2, 3…)")
    )
  }
  /** Edad al devengo. */
  get edad(): number {
    return (
      this.p.edad ?? this.h.exige("en cada persona 'edad', la edad al devengo")
    )
  }
  get dias(): bigint {
    return this.h.diasEntre("personas[].dias", this.p.dias)
  }
  /** Meses del período con derecho; el del devengo cuenta entero. */
  get meses(): bigint {
    const { meses } = this.p
    const hasta = this.h.devengo.mes
    return meses !== undefined && meses <= hasta
      ? BigInt(meses)
      : this.h.exige(
          `en cada persona 'meses', los meses del período con derecho (0-${hasta})`
        )
  }
  /** Grado de discapacidad de la persona, cuando la ficha depende de él. */
  get discapacidadAcreditada(): DiscapacidadFiscal["_tag"] {
    return (
      this.p.discapacidad?._tag ??
      this.h.exige("en cada persona 'discapacidad'")
    )
  }
  get con33(): boolean {
    return con33(this.p.discapacidad)
  }
  get con65(): boolean {
    return this.p.discapacidad?._tag === "Discapacidad65OMas"
  }
  get psiquica(): boolean {
    return this.p.discapacidadPsiquica === true
  }
  get gasto(): Cuantia {
    return this.h.importe("personas[].gastoCentimos", this.p.gastoCentimos)
  }
  get ayudas(): Cuantia {
    return this.h.importe(
      "personas[].ayudasCentimos",
      this.p.ayudasCentimos ?? 0n
    )
  }
  get gastoNeto(): Cuantia {
    return this.gasto.menos(this.ayudas)
  }
  /** Quienes comparten el derecho por esta persona; si no se dice, los de la solicitud. */
  get titulares(): bigint {
    const { titulares } = this.h
    return this.p.titularesConDerecho === undefined
      ? titulares
      : BigInt(this.p.titularesConDerecho)
  }
  clase<const C extends string>(...clases: ReadonlyArray<C>): C {
    return this.h.clasePersonal(this.p.clase, clases)
  }
  /** Lo que da cada lugar entre los hijos; el último importe vale para los siguientes. */
  porOrden(importes: Escala): Cuantia {
    return eur(enEscala(importes, this.orden))
  }
  /** Gasto neto de ayudas por esta persona en cada clase. */
  bases<const C extends string>(
    ...clases: ReadonlyArray<C>
  ): Readonly<Record<C, Cuantia>> {
    return this.h.sumarPorClase("personas[].partidas", this.p.partidas, clases)
  }
  /** Porcentaje del gasto neto de ayudas con un tope por persona. */
  gastoHasta(puntosBasicos: bigint, tope: bigint): Cuantia {
    return this.gastoNeto.porcentaje(puntosBasicos).hasta(eur(tope))
  }
}

type Partidas = Solicitud["partidas"]

/** Partida de gasto de una clase, con sus campos comprobados al leerlos. */
class Partida {
  constructor(
    private readonly h: Hechos,
    private readonly p: typeof ClasePartida2025.Type
  ) {}
  /** Base neta de las ayudas que la cubren. */
  get base(): Cuantia {
    return this.h
      .importe("partidas[].baseCentimos", this.p.baseCentimos)
      .menos(
        this.h.importe("partidas[].ayudasCentimos", this.p.ayudasCentimos ?? 0n)
      )
  }
  get dias(): bigint {
    return this.h.diasEntre("partidas[].dias", this.p.dias)
  }
}

export class Hechos {
  constructor(
    private readonly ficha: FichaDeduccionAutonomica,
    readonly solicitud: Solicitud,
    readonly caso: CifrasLiquidacion
  ) {}

  /** Contribuyentes con derecho por el mismo hecho; sin el dato, uno. */
  get titulares(): bigint {
    return BigInt(this.solicitud.titularesConDerecho ?? 1)
  }

  // ── Interrupciones ──

  exige(que: string): never {
    throw new Interrupcion(
      "ParametrosInvalidos",
      `${this.ficha.codigo} exige ${que}.`
    )
  }

  declarar(motivo: string): never {
    throw new Interrupcion(
      "RequiereAcreditacionManual2025",
      `${this.ficha.codigo}: ${motivo}. Declara el importe ${DECLARA_EL_IMPORTE}.`
    )
  }

  sinDerecho(motivo: string): never {
    throw new Interrupcion("SinDerecho", motivo)
  }

  /**
   * Lecturas alternativas de una misma norma: si llevan a los mismos céntimos la duda no afecta al
   * caso y se calcula; si no, se declara.
   */
  lecturas(motivo: string, ...reglas: ReadonlyArray<() => Cuantia>): Cuantia {
    const resultados = reglas.map((regla) => {
      try {
        return regla()
      } catch (e) {
        if (e instanceof Interrupcion && e.motivo === "SinDerecho") return e
        throw e
      }
    })
    const centimos = (r: Cuantia | Interrupcion) =>
      r instanceof Interrupcion ? 0n : r.redondeada
    const [primera] = resultados
    if (resultados.some((r) => centimos(r) !== centimos(primera!)))
      return this.declarar(motivo)
    if (primera instanceof Interrupcion) throw primera
    return primera!
  }

  // ── Cifras de la liquidación ──

  private casilla(valor: bigint | null, que: string): bigint {
    return valor ?? this.exige(que)
  }

  /** Base imponible general y del ahorro (casillas 0435 y 0460). */
  get bi(): bigint {
    return this.caso.biGeneral + this.caso.biAhorro
  }
  /** Bases liquidables general y del ahorro (casillas 0500 y 0510). */
  get bl(): bigint {
    return this.casilla(
      this.caso.baseLiquidable,
      "la suma de las bases liquidables (casillas 0500 y 0510)"
    )
  }
  get blAhorro(): bigint {
    return this.casilla(
      this.caso.baseLiquidableAhorro,
      "la base liquidable del ahorro (casilla 0510)"
    )
  }
  get blGeneral(): bigint {
    return this.bl - this.blAhorro
  }
  /** Mínimo personal y familiar autonómico (casilla 0520). */
  get minimoAutonomico(): bigint {
    return this.casilla(
      this.caso.minimoAutonomico,
      "el mínimo personal y familiar autonómico (casilla 0520)"
    )
  }
  /** Mínimo personal y familiar estatal (casilla 0519). */
  get minimoEstatal(): bigint {
    return this.casilla(
      this.caso.minimoEstatal,
      "el mínimo personal y familiar estatal (casilla 0519)"
    )
  }
  get integroTrabajo(): bigint {
    return this.casilla(
      this.caso.integroTrabajo,
      "los rendimientos íntegros del trabajo"
    )
  }
  /** Cuota íntegra autonómica (casilla 0546). */
  get cuota(): Cuantia {
    return Cuantia.centimos(this.caso.cuotaIntegra, "cuota íntegra")
  }
  /** Cuota íntegra estatal (casilla 0545). */
  get cuotaEstatal(): Cuantia {
    return Cuantia.centimos(
      this.casilla(
        this.caso.cuotaIntegraEstatal,
        "la cuota íntegra estatal (casilla 0545)"
      ),
      "cuota íntegra estatal"
    )
  }
  /**
   * Lo que queda de la cuota íntegra autonómica tras la mitad autonómica de las deducciones
   * estatales y las demás deducciones autonómicas, salvo las que se aplican después.
   */
  cuotaRestante(posteriores: ReadonlyArray<string> = []): Cuantia {
    const previas = this.casilla(
      this.caso.deduccionesPrevias,
      "la mitad autonómica de las deducciones estatales"
    )
    return this.cuota.menos(
      eur(previas + this.caso.derechoSalvo([this.ficha.codigo, ...posteriores]))
    )
  }
  /** Parte de la cuota íntegra autonómica que viene del trabajo y de actividades económicas. */
  get cuotaTrabajoActividades(): Cuantia {
    if (this.caso.cuotaIntegra === 0n || this.caso.soloTrabajoYActividades)
      return this.cuota
    return this.importe(
      "cuotaTrabajoActividadesCentimos",
      this.solicitud.cuotaTrabajoActividadesCentimos,
      "cuota del trabajo y de actividades"
    ).hasta(this.cuota)
  }
  /** Tipo medio de gravamen general en puntos básicos, con dos decimales sin redondeo (art. 63.2 LIRPF). */
  private tipoMedio(cuota: bigint | null, base: bigint): bigint {
    const importe = this.casilla(
      cuota,
      "las cuotas de la base liquidable general (casillas 0532 y 0533)"
    )
    return base > 0n ? (importe * 10_000n) / base : 0n
  }
  /** Ayuda pública integrada en la base liquidable, por los tipos medios que la gravan. */
  private ayudaPorTipos(...cuotas: ReadonlyArray<bigint | null>): Cuantia {
    const ayuda = this.basePropia
    const gravada = this.casilla(
      this.caso.baseGeneralGravada,
      "la base liquidable general sometida a gravamen (casilla 0505)"
    )
    const sobre = (base: bigint) => () =>
      ayuda.porcentaje(
        cuotas.reduce<bigint>((s, c) => s + this.tipoMedio(c, base), 0n)
      )
    return this.lecturas(
      "el tipo medio divide la cuota entre la 'base liquidable general', y con bases negativas de otros años no es lo mismo la casilla 0500 que la 0505",
      sobre(this.blGeneral),
      sobre(gravada)
    )
  }
  get ayudaPorTipoMedioAutonomico(): Cuantia {
    return this.ayudaPorTipos(this.caso.cuotaGeneralAutonomica)
  }
  get ayudaPorTiposMedios(): Cuantia {
    return this.ayudaPorTipos(
      this.caso.cuotaGeneralEstatal,
      this.caso.cuotaGeneralAutonomica
    )
  }
  /** Porcentaje de las bases liquidables, nunca negativas. */
  porcentajeDeBases(puntosBasicos: bigint): Cuantia {
    return Cuantia.centimos(
      this.bl > 0n ? this.bl : 0n,
      "bases liquidables"
    ).porcentaje(puntosBasicos)
  }

  // ── El contribuyente ──

  get edad(): number {
    return this.caso.edad ?? this.exige("'edadContribuyente'")
  }
  get discapacidad(): DiscapacidadFiscal {
    return this.caso.discapacidad ?? this.exige("'discapacidadContribuyente'")
  }
  /** Discapacidad del contribuyente si consta; sin el dato, no se presume. */
  get con33(): boolean {
    return con33(this.caso.discapacidad)
  }
  get con65(): boolean {
    return this.caso.discapacidad?._tag === "Discapacidad65OMas"
  }
  /** Devengo anterior a una fecha AAAA-MM-DD de 2025; sin fecha, es el 31 de diciembre. */
  devengoAntesDe(fecha: string): boolean {
    return this.caso.fechaDevengo !== null && this.caso.fechaDevengo < fecha
  }
  /** Mes y día del devengo; sin fecha, el 31 de diciembre. */
  get devengo(): { readonly mes: number; readonly dia: number } {
    const [mes = 12, dia = 31] = (this.caso.fechaDevengo ?? "")
      .split("-")
      .slice(1)
      .map(Number)
    return { mes, dia }
  }
  /** Días del período impositivo, hasta el devengo. */
  get diasPeriodo(): bigint {
    return BigInt(diasDesdeInicioDelAnio({ anio: 2025, ...this.devengo }))
  }

  // ── Límites de renta y de edad ──

  /** Sin derecho si `renta` pasa de `techo`. */
  rentaHasta(renta: bigint, techo: bigint, nombre: string): void {
    if (renta > techo)
      this.sinDerecho(
        `${nombre} (${eurosBigInt(renta)} €) > ${eurosBigInt(techo)} €`
      )
  }
  /** Sin derecho si `renta` no es inferior a `techo`. */
  rentaMenorDe(renta: bigint, techo: bigint, nombre: string): void {
    if (renta >= techo)
      this.sinDerecho(
        `${nombre} (${eurosBigInt(renta)} €) >= ${eurosBigInt(techo)} €`
      )
  }
  biHasta(techo: bigint): void {
    this.rentaHasta(this.bi, techo, "BI")
  }
  edadDesde(anios: number): void {
    if (this.edad < anios)
      this.sinDerecho(`edad (${this.edad}) < ${anios} años`)
  }
  edadHasta(anios: number): void {
    if (this.edad > anios)
      this.sinDerecho(`edad (${this.edad}) > ${anios} años`)
  }
  menorDe(anios: number): void {
    if (this.edad >= anios)
      this.sinDerecho(`edad (${this.edad}) >= ${anios} años`)
  }

  // ── La solicitud ──

  get modalidad() {
    return this.solicitud.modalidad ?? {}
  }
  /** Reside en el municipio o zona que la ficha bonifica. */
  get municipio(): boolean {
    return this.modalidad.municipioCualificado === true
  }
  /** Pertenece al colectivo o clase que la ficha mejora. */
  get colectivo(): boolean {
    return this.modalidad.colectivoCualificado === true
  }
  get numerosa(): "general" | "especial" | undefined {
    return this.modalidad.categoriaFamiliaNumerosa
  }
  get categoriaNumerosa(): "general" | "especial" {
    return (
      this.numerosa ??
      this.exige(
        "'modalidad.categoriaFamiliaNumerosa' ('general' o 'especial')"
      )
    )
  }
  numeroHijos(porDefecto: number): number {
    return this.modalidad.numeroHijos ?? porDefecto
  }

  importe(campo: string, valor: bigint | undefined, nombre = ""): Cuantia {
    return Cuantia.centimos(valor ?? this.exige(`'${campo}'`), nombre)
  }
  /** Gasto, inversión o donativo de la solicitud, común si hay varios titulares. */
  get base(): Cuantia {
    return this.importe("baseCentimos", this.solicitud.baseCentimos)
  }
  /** Base del propio contribuyente: la ficha no la reparte entre titulares. */
  get basePropia(): Cuantia {
    this.sinReparto(
      "'baseCentimos' es la parte que corresponde al contribuyente"
    )
    return this.base
  }
  get baseOCero(): Cuantia {
    return this.importe("baseCentimos", this.solicitud.baseCentimos ?? 0n)
  }
  /** Ayudas públicas que cubren el gasto; sin el dato, ninguna. */
  get ayudas(): Cuantia {
    return this.importe("ayudasCentimos", this.solicitud.ayudasCentimos ?? 0n)
  }
  /** Deducción estatal por la misma base; sin el dato, ninguna. */
  get deduccionEstatal(): Cuantia {
    return this.importe(
      "deduccionEstatalMismaBaseCentimos",
      this.solicitud.deduccionEstatalMismaBaseCentimos ?? 0n
    )
  }
  /** Bases de los donativos con deducción estatal; sin el dato, ninguna. */
  get basesEstatales(): Cuantia {
    return this.importe(
      "basesEstatalesDonativosCentimos",
      this.solicitud.basesEstatalesDonativosCentimos ?? 0n
    )
  }
  /**
   * Lo que la base de la deducción estatal deja libre de los 9.040 € de vivienda. Sin derecho a la
   * estatal, su base es cero; con él hay que decirla.
   */
  get baseEstatalViviendaDisponible(): Cuantia {
    const { baseEstatalViviendaCentimos: base } = this.solicitud
    const conEstatal = this.caso.deduccionesEstatales.includes(
      INVERSION_VIVIENDA_ESTATAL
    )
    return eur(904_000n).menos(
      this.importe(
        "baseEstatalViviendaCentimos",
        base ?? (conEstatal ? undefined : 0n)
      )
    )
  }
  /** Deducción de otros ejercicios pendiente de aplicar; sin el dato, ninguna. */
  get saldoAnterior(): Cuantia {
    return this.importe(
      "saldoAnteriorCentimos",
      this.solicitud.saldoAnteriorCentimos ?? 0n
    )
  }
  /** Lo que queda de la base máxima plurianual. */
  get saldoBase(): Cuantia {
    return this.importe("saldoBaseCentimos", this.solicitud.saldoBaseCentimos)
  }
  get valorBien(): bigint {
    return this.importe("valorBienCentimos", this.solicitud.valorBienCentimos)
      .redondeada
  }
  get cifraAnterior(): bigint {
    return this.importe(
      "cifraAnteriorCentimos",
      this.solicitud.cifraAnteriorCentimos
    ).redondeada
  }
  get habitantes(): number {
    return (
      this.solicitud.habitantesMunicipio ?? this.exige("'habitantesMunicipio'")
    )
  }
  /** Lo pagado entre todos; sin el dato, solo pagó el contribuyente. */
  gastoTotal(pagado = this.base): Cuantia {
    const total = this.solicitud.gastoTotalCentimos
    if (total === undefined) return pagado
    const gasto = this.importe("gastoTotalCentimos", total)
    return gasto.compara(pagado) < 0
      ? this.exige(
          "que 'gastoTotalCentimos' no baje de lo pagado por el contribuyente"
        )
      : gasto
  }
  /** Un máximo común en la proporción en que pagó el contribuyente. */
  partePagada(maximo: Cuantia): Cuantia {
    const pagado = this.base.redondeada
    const total = this.gastoTotal().redondeada
    return total === 0n ? eur(0n) : maximo.por(pagado, total)
  }
  sinReparto(motivo: string): void {
    if (this.titulares > 1n)
      this.exige(`la solicitud sin 'titularesConDerecho': ${motivo}`)
  }
  progenitores(titulares = this.titulares): void {
    if (titulares > 2n)
      this.exige(
        "'titularesConDerecho' 1 o 2: cuenta progenitores o adoptantes"
      )
  }

  /** Hijos, personas, viviendas o contratos de la solicitud; por defecto, uno. */
  get unidades(): bigint {
    const n = this.unidadesOCero(1n)
    return n > 0n ? n : this.exige("'unidades' >= 1")
  }
  /** Unidades que pueden ser ninguna. */
  unidadesOCero(porDefecto: bigint): bigint {
    return this.solicitud.unidades ?? porDefecto
  }
  /** Todos los hijos vienen del mismo parto o adopción múltiple. */
  partoMultiple(hijos: bigint): boolean {
    const multiple = this.modalidad.partoMultiple === true
    if (multiple && hijos < 2n)
      this.exige("al menos dos hijos con 'modalidad.partoMultiple'")
    return multiple
  }
  /** Las personas que dan derecho; si viene `unidades`, tiene que coincidir con su número. */
  get personas(): ReadonlyArray<Persona> {
    const { personas = [], unidades } = this.solicitud
    if (personas.length === 0)
      this.exige("'personas', con una entrada por persona que da derecho")
    if (unidades !== undefined && unidades !== BigInt(personas.length))
      this.exige(
        `que 'unidades' (${unidades}) coincida con las ${personas.length} 'personas'`
      )
    return personas.map((p) => new Persona(this, p))
  }
  /** Suma por persona; las reglas describen lo que da cada una. */
  porPersona(cuantia: (p: Persona) => Cuantia): Cuantia {
    return Cuantia.suma(this.personas.map(cuantia))
  }
  /** Suma por persona, cada importe entre quienes comparten el derecho por ella. */
  repartida(cuantia: (p: Persona) => Cuantia): Cuantia {
    return this.porPersona((p) => cuantia(p).entre(p.titulares))
  }
  /** Las personas, si ninguna pasa de la edad que da derecho. */
  personasHasta(anios: number): ReadonlyArray<Persona> {
    const personas = this.personas
    if (personas.some((p) => p.edad > anios))
      this.exige(`que ninguna persona pase de ${anios} años al devengo`)
    return personas
  }

  una<const C extends string>(
    campo: string,
    valor: string | undefined,
    clases: ReadonlyArray<C>
  ): C {
    return (
      clases.find((c) => c === valor) ??
      this.exige(`'${campo}': ${clases.map((c) => `'${c}'`).join(" | ")}`)
    )
  }
  /**
   * Clase de una persona. Comprueba también las que declaren las demás: la regla puede no preguntar
   * por ellas y una clase desconocida no es un dato sobrante.
   */
  clasePersonal<const C extends string>(
    clase: string | undefined,
    clases: ReadonlyArray<C>
  ): C {
    const campo = "personas[].clase"
    for (const p of this.solicitud.personas ?? [])
      if (p.clase !== undefined) this.una(campo, p.clase, clases)
    return this.una(campo, clase, clases)
  }
  /** Clase cerrada de la solicitud: zona, vehículo, modalidad de la inversión… */
  clase<const C extends string>(...clases: ReadonlyArray<C>): C {
    return this.una("clase", this.solicitud.clase, clases)
  }
  private listaDePartidas(
    campo: string,
    lista: Partidas,
    forma: string
  ): NonNullable<Partidas> {
    return lista !== undefined && lista.length > 0
      ? lista
      : this.exige(`'${campo}', una lista de { ${forma} }`)
  }
  private agrupar<const C extends string>(
    campo: string,
    lista: Partidas,
    clases: ReadonlyArray<C>
  ): Readonly<Record<C, ReadonlyArray<Partida>>> {
    const forma = `clase: ${clases.map((c) => `'${c}'`).join(" | ")}, baseCentimos`
    const grupos = Object.fromEntries(
      clases.map((c) => [c, []])
    ) as unknown as Record<C, Array<Partida>>
    for (const p of this.listaDePartidas(campo, lista, forma))
      grupos[this.una(`${campo}[].clase`, p.clase, clases)].push(
        new Partida(this, p)
      )
    return grupos
  }
  /** Las partidas de cada clase; pide al menos una y rechaza las de otra clase. */
  partidas<const C extends string>(
    ...clases: ReadonlyArray<C>
  ): Readonly<Record<C, ReadonlyArray<Partida>>> {
    return this.agrupar("partidas", this.solicitud.partidas, clases)
  }
  /** Base neta de cada clase, cero en las que no traen partidas. */
  sumarPorClase<const C extends string>(
    campo: string,
    lista: Partidas,
    clases: ReadonlyArray<C>
  ): Readonly<Record<C, Cuantia>> {
    const grupos = this.agrupar(campo, lista, clases)
    return Object.fromEntries(
      clases.map((c) => [c, Cuantia.suma(grupos[c].map((p) => p.base))])
    ) as Record<C, Cuantia>
  }
  bases<const C extends string>(
    ...clases: ReadonlyArray<C>
  ): Readonly<Record<C, Cuantia>> {
    return this.sumarPorClase("partidas", this.solicitud.partidas, clases)
  }
  /** Base ordinaria y reforzada: por partidas o, si solo hay una, la propia según el colectivo. */
  get basesPorClase(): Readonly<Record<"ordinaria" | "cualificada", Cuantia>> {
    this.sinReparto("cada base es la parte que corresponde al contribuyente")
    if (this.solicitud.partidas !== undefined)
      return this.bases("ordinaria", "cualificada")
    const nada = eur(0n)
    return this.colectivo
      ? { ordinaria: nada, cualificada: this.base }
      : { ordinaria: this.base, cualificada: nada }
  }
  /** Bases de cada ejercicio con inversión, desde `desde` hasta 2025. */
  basesPorEjercicio(desde: number): ReadonlyArray<Cuantia> {
    const porEjercicio = new Map<number, Array<Cuantia>>()
    for (const p of this.listaDePartidas(
      "partidas",
      this.solicitud.partidas,
      "ejercicio, baseCentimos"
    )) {
      const partida = new Partida(this, p)
      const ejercicio = this.ejercicioEntre(
        "partidas[].ejercicio",
        p.ejercicio,
        desde,
        2025
      )
      porEjercicio.set(ejercicio, [
        ...(porEjercicio.get(ejercicio) ?? []),
        partida.base,
      ])
    }
    return [...porEjercicio.values()].map((bases) => Cuantia.suma(bases))
  }

  diasEntre(campo: string, dias: number | undefined): bigint {
    const periodo = this.diasPeriodo
    return dias !== undefined && BigInt(dias) <= periodo
      ? BigInt(dias)
      : this.exige(`'${campo}', días del período (0-${periodo})`)
  }
  /** Días del período con el contrato de alquiler en vigor. */
  get diasContrato(): bigint {
    return this.diasEntre("diasContrato", this.solicitud.diasContrato)
  }
  ejercicioEntre(
    campo: string,
    ejercicio: number | undefined,
    desde: number,
    hasta: number
  ): number {
    return ejercicio !== undefined && ejercicio >= desde && ejercicio <= hasta
      ? ejercicio
      : this.exige(`'${campo}', un ejercicio de ${desde} a ${hasta}`)
  }
  /** Ejercicio en que nació el derecho: el traslado, la compra, el primer pago… */
  ejercicioOrigen(desde: number, hasta = 2025): number {
    return this.ejercicioEntre(
      "ejercicioOrigen",
      this.solicitud.ejercicioOrigen,
      desde,
      hasta
    )
  }
  /** Cuotas exactas de propiedad o usufructo de las viviendas que dan derecho. */
  get cuotas(): ReadonlyArray<{ readonly num: bigint; readonly den: bigint }> {
    const cuotas = (this.solicitud.inmuebles ?? []).map(
      ({ participacion: { numerador, denominador } }) => ({
        num: BigInt(numerador),
        den: BigInt(denominador),
      })
    )
    return cuotas.length > 0 && cuotas.every(({ num, den }) => num <= den)
      ? cuotas
      : this.exige(
          "'inmuebles', una entrada por vivienda con 'participacion' { numerador, denominador }, numerador <= denominador"
        )
  }
  /** Cuota de la única vivienda de la solicitud. */
  get cuotaUnica(): { readonly num: bigint; readonly den: bigint } {
    const [cuota, ...otras] = this.cuotas
    return otras.length === 0
      ? cuota!
      : this.exige("una sola vivienda en 'inmuebles'")
  }
  /** Importe por vivienda en proporción a la cuota de cada una, hasta `maximo` viviendas. */
  porCuota(importe: bigint, maximo?: number): Cuantia {
    return Cuantia.suma(
      this.cuotas.slice(0, maximo).map((c) => eur(importe).por(c.num, c.den))
    )
  }
  /** Importe por vivienda arrendada, sin derecho si el contribuyente tiene más de `maximo`. */
  porViviendaVacia(importe: bigint, maximo: number): Cuantia {
    const arrendadas = this.cuotas.length
    const viviendas =
      arrendadas > maximo ? arrendadas : this.viviendasEnTitularidad(arrendadas)
    if (viviendas > maximo)
      this.sinDerecho(`viviendas en titularidad (${viviendas}) > ${maximo}`)
    return this.porCuota(importe)
  }
  /** Importe por cada persona acogida más de `dias` días, según su lugar entre ellas. */
  porAcogidoMasDe(dias: number, importes: Escala): Cuantia {
    const acogidas = this.personas.filter((p) => p.dias > dias)
    return acogidas.length === 0
      ? this.sinDerecho(`ninguna persona acogida más de ${dias} días`)
      : Cuantia.suma(
          acogidas.map((p, i) =>
            eur(enEscala(importes, i + 1)).entre(p.titulares)
          )
        )
  }
  /** Todas las viviendas del contribuyente, con cualquier cuota y la habitual incluida. */
  viviendasEnTitularidad(minimo: number): number {
    const n = this.solicitud.viviendasEnTitularidad
    return n !== undefined && n >= minimo
      ? n
      : this.exige(
          `'viviendasEnTitularidad', todas las viviendas en propiedad o usufructo del contribuyente con cualquier cuota, la habitual incluida (entero >= ${minimo})`
        )
  }
  /** Miembros de la unidad familiar y sus bases imponibles sumadas a las del contribuyente. */
  unidadFamiliar(motivo: string): {
    readonly miembros: bigint
    readonly bi: bigint
  } {
    const u = this.modalidad.unidadFamiliar
    if (u === undefined)
      return this.declarar(`${motivo} ('modalidad.unidadFamiliar')`)
    return {
      miembros: BigInt(u.miembros),
      bi: this.bi + u.basesImponiblesRestoCentimos,
    }
  }

  // ── Concurrencia con otras fichas ──

  /** Otra ficha de `grupo` en la misma declaración. */
  otraDe(grupo: ReadonlyArray<string>): string | undefined {
    return this.caso.solicitudes.find(
      (s) => s.codigo !== this.ficha.codigo && grupo.includes(s.codigo)
    )?.codigo
  }
  /** Con otra ficha del grupo el importe conjunto depende de algo que la norma no fija. */
  sola(grupo: ReadonlyArray<string>, motivo: (otra: string) => string): void {
    const otra = this.otraDe(grupo)
    if (otra !== undefined) this.declarar(motivo(otra))
  }
  /**
   * Base máxima compartida con otras fichas. Mientras la suma de bases no la supera, cada ficha se
   * calcula como si fuera sola; si la supera, o si otra ficha no trae su base, la norma no dice cómo
   * se reparte y se declara. `cuenta` deja fuera las que no dan derecho.
   */
  baseCompartida(
    grupo: ReadonlyArray<string>,
    limite: Cuantia,
    pagina: string,
    cuenta: (codigo: string) => boolean = () => true
  ): void {
    const otras = this.caso.solicitudes.filter(
      (s) => s.codigo !== this.ficha.codigo && grupo.includes(s.codigo)
    )
    const bases = [this.base]
    for (const s of otras) {
      if (s.importeAcreditadoCentimos === undefined && !cuenta(s.codigo))
        continue
      const base =
        s.importeAcreditadoCentimos !== undefined ||
        s.baseCentimos === undefined
          ? null
          : s.baseCentimos
      if (base === null)
        return this.declarar(
          `${s.codigo} comparte el límite de base y no trae una base que el motor pueda sumar (${pagina})`
        )
      bases.push(eur(base))
    }
    if (bases.length > 1 && Cuantia.suma(bases).compara(limite) > 0)
      this.declarar(
        `la suma de las bases que comparten el límite lo supera y la norma no fija el reparto (${pagina})`
      )
  }

  // ── La cuantía del catálogo ──

  /** Importe fijo por unidad que da la ficha del catálogo. */
  get importeDeCatalogo(): bigint {
    const c = this.ficha.cuantia
    return c.tipo === "importe_fijo"
      ? aCentesimas(c.euros)
      : this.exige("un importe fijo en el catálogo")
  }
  /** Importe por unidad, o porcentaje con tope, que la ficha del catálogo ya da estructurados. */
  catalogo(gasto?: Cuantia): Cuantia {
    const c = this.ficha.cuantia
    if (c.tipo !== "porcentaje")
      return eur(this.importeDeCatalogo)
        .por(this.unidadesOCero(1n))
        .entre(this.titulares)
    const base = gasto ?? this.base
    if (this.solicitud.unidades !== undefined && this.unidades !== 1n)
      this.exige(
        "una sola unidad: aplica el tope una vez y no reparte la base. Si el tope es por persona, declara el importe con 'importeAcreditadoCentimos'"
      )
    const bruto = base.porcentaje(aCentesimas(c.porcentaje))
    const limitado =
      c.limiteMaximoEuros === undefined
        ? bruto
        : bruto.hasta(eur(aCentesimas(c.limiteMaximoEuros)))
    return limitado.entre(this.titulares)
  }
}

/** Una cifra decimal del catálogo («721.70», «7.5») en centésimas exactas. */
const aCentesimas = (texto: string): bigint => {
  const m = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(texto.trim())
  if (m === null)
    throw new Error(`Cifra del catálogo no interpretable: ${texto}`)
  return BigInt(m[1]!) * 100n + BigInt((m[2] ?? "").padEnd(2, "0"))
}

/**
 * Alguna de las condiciones que dan el mismo derecho. A diferencia de `||`, las lee todas: con dos a la
 * vez, la segunda no es un dato sobrante.
 */
export const alguna = (...condiciones: ReadonlyArray<boolean>): boolean =>
  condiciones.includes(true)

/** Lo que da una ficha con los hechos de una solicitud. */
export type Regla2025 = (h: Hechos) => Cuantia

export type Reglas2025 = Readonly<Record<string, Regla2025>>

/** Sin derecho si se cobra la ayuda autonómica por el mismo hecho (`ayudasCentimos`). */
export const sinAyuda =
  (ayuda: string, regla: Regla2025): Regla2025 =>
  (h) =>
    h.ayudas.redondeada > 0n
      ? h.sinDerecho(`${ayuda}: es incompatible con la deducción`)
      : regla(h)

/** Cuantía del catálogo para quien cumple las condiciones. */
export const catalogoSi =
  (condiciones: (h: Hechos) => void): Regla2025 =>
  (h) => {
    const cuantia = h.catalogo()
    condiciones(h)
    return cuantia
  }

/** Cuantía del catálogo con un techo de base imponible individual. */
export const catalogoConBiHasta = (techo: bigint): Regla2025 =>
  catalogoSi((h) => h.biHasta(techo))
