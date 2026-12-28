// Script entry point: lee el respaldo de fuentes verificadas (fuera de Git) y
// escribe el banco derivado. Node file-system/crypto APIs son la frontera.
// @effect-diagnostics effect/nodeBuiltinImport:off
// @effect-diagnostics effect/globalConsole:off
// @effect-diagnostics effect/strictBooleanExpressions:off
import { createHash } from "node:crypto"
import { readFileSync, writeFileSync } from "node:fs"
import { join, resolve } from "node:path"

import {
  CAMPOS_BANCO,
  type CampoBanco,
  type CasoContraste,
  type DeduccionEnCuota,
  type Centimos,
  type EmpateMedioCentimo,
  type HechosCaso,
  type Modelo100Ejercicio,
  type SuiteContraste,
} from "./modelo"

const BANCO = {
  archivo: "banco-casos-normativos-2012-2026.json",
  sha256: "167d5e184f8829db606cbcbeaa3c6f528ebd4bd9d38e4d9e0c67010effc1ac1d",
}
const MANIFIESTO = {
  archivo: "SHA256SUMS.txt",
  sha256: "7bba92f2f2138232ea7579d9ce5fc83dcd2765b435b078e6930c9cd5690e692d",
}
const NOMBRE_SUITE = "banco-normativo-2026-11-29"
const SALIDA = resolve(
  import.meta.dirname,
  "suites",
  NOMBRE_SUITE,
  "casos.json"
)

const CASILLAS_MODELO_100: Partial<Record<CampoBanco, string>> = {
  base_imponible_general: "base_imponible_general",
  base_imponible_ahorro: "base_imponible_ahorro",
  base_liquidable_general: "base_liquidable_general",
  base_liquidable_ahorro: "base_liquidable_ahorro",
  minimo_estatal: "minimo_total_estatal",
  minimo_autonomico: "minimo_total_autonomico",
  cuota_integra_estatal: "cuota_integra_estatal",
  cuota_integra_autonomica: "cuota_integra_autonomica",
  cuota_liquida_estatal: "cuota_liquida_estatal",
  cuota_liquida_autonomica: "cuota_liquida_autonomica",
}

const sha256 = (contenido: Buffer) =>
  createHash("sha256").update(contenido).digest("hex")

const leerVerificado = (
  directorio: string,
  archivo: string,
  esperado: string
) => {
  const contenido = readFileSync(join(directorio, archivo))
  const obtenido = sha256(contenido)
  if (obtenido !== esperado) {
    throw new Error(`${archivo}: SHA-256 ${obtenido}, se esperaba ${esperado}`)
  }
  return contenido
}

/** Importe del enunciado (`17707.20`, `15047.5`) a céntimos sin pasar por coma flotante. */
const centimos = (texto: string): Centimos => {
  const [enteros, decimales = ""] = texto.split(".")
  return Number(enteros) * 100 + Number(decimales.padEnd(2, "0"))
}

const edades = (lista: string) => lista.split(/, | y /).map(Number)

const sinHechos: HechosCaso = {
  edad: 40,
  trabajo: null,
  discapacidadContribuyente: null,
  interesesCapitalMobiliario: 0,
  alquilerLocal: null,
  transmisiones: [],
  perdidasNoTransmision: 0,
  saldosPendientesPerdidasAhorro: [],
  descendientes: [],
  titularesMinimoDescendientes: 1,
  ascendientes: [],
  anualidadesAlimentosHijos: 0,
  aportacionesPlanPensiones: 0,
  deduccionAutonomicaCuantificada: 0,
}

const trabajo = (integro: string, cotizaciones = "0") => ({
  integro: centimos(integro),
  cotizacionesTrabajador: centimos(cotizaciones),
  prolongacionLaboralTras65: false,
  gastosDefensaJuridica: 0,
})
const neto = (importe: string) =>
  ({ _tag: "Neto", neto: centimos(importe) }) as const
const hijo = (edad: number) => ({ edad, fallecimiento: null, adopcion: null })
const acciones = (
  resultado: Centimos,
  tenencia: HechosCaso["transmisiones"][number]["tenencia"]
) => ({
  elemento: "acciones" as const,
  resultado,
  tenencia,
  adquisicionOnerosa: true,
  vinculada: false,
  recompra: false,
  reinversionRentaVitalicia: null,
})

const N = String.raw`(\d+(?:\.\d{1,2})?)`
const EDADES = String.raw`((?:\d+, )*\d+ y \d+)`
const ANIOS_EN_LETRA: Record<string, number> = { tres: 3, cinco: 5 }

/**
 * Cada enunciado del banco debe encajar exactamente en una plantilla. Las
 * frases que solo piden un formato de salida («Indicar casillas…») no son
 * hechos y se aceptan sin efecto.
 */
const PLANTILLAS: ReadonlyArray<{
  readonly patron: RegExp
  readonly hechos: (
    m: RegExpMatchArray,
    ejercicio: number
  ) => Partial<HechosCaso>
}> = [
  {
    patron: new RegExp(
      `^(?:Solo i|I)ntereses ${N}\\.(?: Desglosar reducción efectiva art\\. 20\\.)?$`
    ),
    hechos: (m) => ({ interesesCapitalMobiliario: centimos(m[1]!) }),
  },
  {
    patron: new RegExp(
      `^Intereses ${N}\\. Tres hijos de ${EDADES} años, único titular del mínimo\\.$`
    ),
    hechos: (m) => ({
      interesesCapitalMobiliario: centimos(m[1]!),
      descendientes: edades(m[2]!).map(hijo),
    }),
  },
  {
    patron: new RegExp(
      `^Rendimiento neto del alquiler de local ${N}\\. Explicitar cada cuota estatal antes del mínimo\\.$`
    ),
    hechos: (m) => ({ alquilerLocal: neto(m[1]!) }),
  },
  {
    patron: new RegExp(`^Trabajo íntegro ${N}(?:,| e) intereses ${N}\\.$`),
    hechos: (m) => ({
      trabajo: trabajo(m[1]!),
      interesesCapitalMobiliario: centimos(m[2]!),
    }),
  },
  {
    patron: new RegExp(
      `^Trabajo íntegro ${N}; activo de (\\d+) que continúa en el puesto tras los 65\\.$`
    ),
    hechos: (m) => ({
      edad: Number(m[2]),
      trabajo: { ...trabajo(m[1]!), prolongacionLaboralTras65: true },
    }),
  },
  {
    patron: new RegExp(
      `^Trabajo íntegro ${N}; activo(?: (\\d+) años)? con discapacidad (\\d+)%, sin asistencia\\.$`
    ),
    hechos: (m) => ({
      edad: m[2] === undefined ? 40 : Number(m[2]),
      trabajo: trabajo(m[1]!),
      discapacidadContribuyente: { grado: Number(m[3]), asistencia: false },
    }),
  },
  {
    patron: new RegExp(
      `^Trabajo íntegro ${N}; defensa jurídica laboral por litigio con empleador ${N}\\.$`
    ),
    hechos: (m) => ({
      trabajo: { ...trabajo(m[1]!), gastosDefensaJuridica: centimos(m[2]!) },
    }),
  },
  {
    patron:
      /^Sin renta de trabajo ni otras rentas\. Desglosar gasto efectivo del art\. 19\.$/,
    hechos: () => ({}),
  },
  {
    patron: new RegExp(
      `^Alquiler neto de local ${N}; un hijo de (\\d+) años, dos progenitores con igual derecho y declaraciones individuales\\.$`
    ),
    hechos: (m) => ({
      alquilerLocal: neto(m[1]!),
      descendientes: [hijo(Number(m[2]))],
      titularesMinimoDescendientes: 2,
    }),
  },
  {
    patron: new RegExp(
      `^Alquiler neto de local ${N}; hijos de (\\d+) y (\\d+) años, sin discapacidad\\. Único progenitor con derecho\\.$`
    ),
    hechos: (m) => ({
      alquilerLocal: neto(m[1]!),
      descendientes: [hijo(Number(m[2])), hijo(Number(m[3]))],
    }),
  },
  {
    patron: new RegExp(
      `^Alquiler neto de local ${N}; primer hijo de (\\d+) años adoptado e inscrito en (\\d{4}), único titular\\.$`
    ),
    hechos: (m) => ({
      alquilerLocal: neto(m[1]!),
      descendientes: [
        {
          edad: Number(m[2]),
          fallecimiento: null,
          adopcion: { ejercicioInscripcion: Number(m[3]) },
        },
      ],
    }),
  },
  {
    patron: new RegExp(
      `^Alquiler neto de local ${N}; ascendiente de (\\d+) años convivió dos meses, vivo todo el año, sin renta\\.$`
    ),
    hechos: (m) => ({
      alquilerLocal: neto(m[1]!),
      ascendientes: [
        { edad: Number(m[2]), discapacidad: null, mesesConvivencia: 2 },
      ],
    }),
  },
  {
    patron: new RegExp(
      `^Dos transmisiones onerosas de acciones tenidas más de (\\d+) años, resultados \\+${N} y −${N}; sin recompra\\.$`
    ),
    hechos: (m) => ({
      transmisiones: [
        acciones(centimos(m[2]!), { _tag: "MasDeAnios", anios: Number(m[1]) }),
        acciones(-centimos(m[3]!), { _tag: "MasDeAnios", anios: Number(m[1]) }),
      ],
    }),
  },
  {
    patron: new RegExp(
      `^Acciones compradas en junio de (\\d{4}) y vendidas en octubre de (\\d{4}) con ganancia ${N}\\.$`
    ),
    hechos: (m) => ({
      transmisiones: [
        acciones(centimos(m[3]!), {
          _tag: "Fechas",
          adquisicion: `${m[1]}-06-15`,
          transmision: `${m[2]}-10-15`,
          precision: "mes",
        }),
      ],
    }),
  },
  {
    patron: new RegExp(
      `^Local urbano adquirido onerosamente el (\\d{2})-(\\d{2})-(\\d{4}) y vendido en (\\d{4}) sin vinculación, ganancia ${N}, sin otra exención\\.$`
    ),
    hechos: (m) => ({
      transmisiones: [
        {
          ...acciones(centimos(m[5]!), {
            _tag: "Fechas",
            adquisicion: `${m[3]}-${m[2]}-${m[1]}`,
            transmision: `${m[4]}-07-01`,
            precision: "anio",
          }),
          elemento: "inmueble_urbano",
        },
      ],
    }),
  },
  {
    patron: new RegExp(
      `^Edad (\\d+), venta de acciones compradas en (\\d{4}) por ${N}, precio ${N}, reinversión íntegra en renta vitalicia cualificada durante el mes siguiente\\.$`
    ),
    hechos: (m, ejercicio) => ({
      edad: Number(m[1]),
      transmisiones: [
        {
          ...acciones(centimos(m[4]!) - centimos(m[3]!), {
            _tag: "Fechas",
            adquisicion: `${m[2]}-07-01`,
            transmision: `${ejercicio}-07-01`,
            precision: "anio",
          }),
          reinversionRentaVitalicia: {
            importeTransmision: centimos(m[4]!),
            importeReinvertido: centimos(m[4]!),
          },
        },
      ],
    }),
  },
  {
    patron: new RegExp(
      `^Intereses ${N}\\. Importe autonómico deducible de ${N} ya acreditado y cuantificado en la fase previa; probar límite de imputación a cuota\\.$`
    ),
    hechos: (m) => ({
      interesesCapitalMobiliario: centimos(m[1]!),
      deduccionAutonomicaCuantificada: centimos(m[2]!),
    }),
  },
  {
    patron: new RegExp(
      `^Ganancia de acciones ${N}\\. Saldo pendiente íntegro de pérdida de acciones ${N} originada en (\\d{4})\\.$`
    ),
    hechos: (m) => ({
      transmisiones: [acciones(centimos(m[1]!), { _tag: "NoConsta" })],
      saldosPendientesPerdidasAhorro: [
        { ejercicioOrigen: Number(m[3]), importe: centimos(m[2]!) },
      ],
    }),
  },
  {
    patron: new RegExp(
      `^Intereses netos ${N}, venta de acciones con pérdida de ${N} sin recompra\\.$`
    ),
    hechos: (m) => ({
      interesesCapitalMobiliario: centimos(m[1]!),
      transmisiones: [acciones(-centimos(m[2]!), { _tag: "NoConsta" })],
    }),
  },
  {
    patron: new RegExp(
      `^Alquiler neto de local ${N}; un hijo de (\\d+) vivo, otro falleció con (\\d+) años en junio\\. Único titular\\.$`
    ),
    hechos: (m) => ({
      alquilerLocal: neto(m[1]!),
      descendientes: [
        hijo(Number(m[2])),
        { edad: Number(m[3]), fallecimiento: { mes: 6 }, adopcion: null },
      ],
    }),
  },
  {
    patron: new RegExp(
      `^Trabajo íntegro ${N}; aportación individual a plan de pensiones ${N}, sin contribuciones empresariales\\.$`
    ),
    hechos: (m) => ({
      trabajo: trabajo(m[1]!),
      aportacionesPlanPensiones: centimos(m[2]!),
    }),
  },
  {
    patron: new RegExp(
      `^Local alquilado todo el año\\. Ingresos ${N}, gasto deducible documentado ${N}, incluido todo gasto fiscal computable\\.$`
    ),
    hechos: (m) => ({
      alquilerLocal: {
        _tag: "IngresosYGastos",
        ingresos: centimos(m[1]!),
        gastos: centimos(m[2]!),
      },
    }),
  },
  {
    patron: new RegExp(
      `^Trabajo íntegro ${N}; cotización del empleado ${N}\\. (?:Devengo el 31 de diciembre, salarios uniformes de enero a diciembre|Salarios uniformes, activo todo el año)\\.$`
    ),
    hechos: (m) => ({ trabajo: trabajo(m[1]!, m[2]!) }),
  },
  {
    patron: new RegExp(
      `^Trabajo íntegro ${N}, alquiler neto de local ${N}, intereses ${N}\\.$`
    ),
    hechos: (m) => ({
      trabajo: trabajo(m[1]!),
      alquilerLocal: neto(m[2]!),
      interesesCapitalMobiliario: centimos(m[3]!),
    }),
  },
  {
    patron: new RegExp(
      `^Alquiler neto de local ${N}\\. Cuatro descendientes de ${EDADES} años, (único titular|dos progenitores con igual derecho en individuales)\\.$`
    ),
    hechos: (m) => ({
      alquilerLocal: neto(m[1]!),
      descendientes: edades(m[2]!).map(hijo),
      titularesMinimoDescendientes: m[3] === "único titular" ? 1 : 2,
    }),
  },
  {
    patron: new RegExp(
      `^Alquiler neto de local ${N}, ascendiente único de (\\d+) años sin rentas, convivencia anual; discapacidad acreditada del (\\d+)%, (con necesidad acreditada de asistencia de tercera persona|sin necesidad acreditada de ayuda)\\.$`
    ),
    hechos: (m) => ({
      alquilerLocal: neto(m[1]!),
      ascendientes: [
        {
          edad: Number(m[2]),
          discapacidad: {
            grado: Number(m[3]),
            asistencia: m[4]!.startsWith("con"),
          },
          mesesConvivencia: 12,
        },
      ],
    }),
  },
  {
    patron: new RegExp(
      `^Alquiler neto de local ${N}; anualidad judicial a un hijo ${N}, sin custodia ni convivencia ni derecho a mínimo por ese hijo\\.$`
    ),
    hechos: (m) => ({
      alquilerLocal: neto(m[1]!),
      anualidadesAlimentosHijos: centimos(m[2]!),
    }),
  },
  {
    patron: new RegExp(
      `^Intereses ${N}; pérdida de acciones de ${N} tras (tres|cinco) años de tenencia, sin recompra\\. Alquiler neto de local ${N}\\. Pérdida patrimonial computable no derivada de transmisión por siniestro documentado sin seguro ${N}\\.$`
    ),
    hechos: (m) => ({
      interesesCapitalMobiliario: centimos(m[1]!),
      transmisiones: [
        acciones(-centimos(m[2]!), {
          _tag: "MasDeAnios",
          anios: ANIOS_EN_LETRA[m[3]!]!,
        }),
      ],
      alquilerLocal: neto(m[4]!),
      perdidasNoTransmision: centimos(m[5]!),
    }),
  },
  {
    patron: new RegExp(
      `^Intereses ${N}, alquiler neto de local ${N}\\. Indicar casillas de las dos cuotas del ahorro en el modelo del ejercicio; distinguir modelo pendiente de publicación\\.$`
    ),
    hechos: (m) => ({
      interesesCapitalMobiliario: centimos(m[1]!),
      alquilerLocal: neto(m[2]!),
    }),
  },
  {
    patron: new RegExp(
      `^Trabajo íntegro ${N}, cotización ${N}\\. Salarios y cotizaciones uniformes de enero a diciembre; devengo 31-12\\.$`
    ),
    hechos: (m) => ({ trabajo: trabajo(m[1]!, m[2]!) }),
  },
  {
    patron: new RegExp(
      `^Trabajo íntegro ${N}\\. Activo con discapacidad (\\d+)% y necesidad de asistencia todo el año\\.$`
    ),
    hechos: (m) => ({
      trabajo: trabajo(m[1]!),
      discapacidadContribuyente: { grado: Number(m[2]), asistencia: true },
    }),
  },
  {
    patron: new RegExp(
      `^Alquiler neto de local ${N}; custodia compartida e igual derecho al mínimo por hijo de (\\d+) años con el otro progenitor, anualidad judicial de ${N}\\.$`
    ),
    hechos: (m) => ({
      alquilerLocal: neto(m[1]!),
      descendientes: [hijo(Number(m[2]))],
      titularesMinimoDescendientes: 2,
      anualidadesAlimentosHijos: centimos(m[3]!),
    }),
  },
]

const interpretarHechos = (
  id: string,
  ejercicio: number,
  texto: string
): HechosCaso => {
  const encajes = PLANTILLAS.flatMap(({ patron, hechos }) => {
    const m = texto.match(patron)
    return m === null ? [] : [hechos(m, ejercicio)]
  })
  if (encajes.length !== 1) {
    throw new Error(
      `${id}: ${encajes.length} plantillas encajan con «${texto}»`
    )
  }
  return { ...sinHechos, ...encajes[0] }
}

interface AplicacionEscala {
  readonly ruta: string
  readonly base_euros: number
  readonly sin_redondear_euros: number
}

const aplicacionesEscala = (
  nodo: unknown,
  ruta: ReadonlyArray<string> = []
): AplicacionEscala[] => {
  if (typeof nodo !== "object" || nodo === null) return []
  const registro = nodo as Record<string, unknown>
  if (typeof registro.sin_redondear_euros === "number") {
    return [
      {
        ruta: ruta.join("."),
        base_euros: registro.base_euros as number,
        sin_redondear_euros: registro.sin_redondear_euros,
      },
    ]
  }
  return Object.entries(registro).flatMap(([clave, valor]) =>
    aplicacionesEscala(valor, [...ruta, clave])
  )
}

const localizarEmpates = (
  id: string,
  casoFuente: CasoFuente
): EmpateMedioCentimo[] => {
  const disponibles = aplicacionesEscala(casoFuente.desglose.escalas)
  return casoFuente.modelo100.empates_en_escalas.map((empate) => {
    const indice = disponibles.findIndex(
      (aplicacion) =>
        aplicacion.base_euros === empate.base_euros &&
        aplicacion.sin_redondear_euros === empate.sin_redondear_euros
    )
    if (indice === -1) {
      throw new Error(
        `${id}: empate ${empate.sin_redondear_euros} sin escala en el desglose`
      )
    }
    const [aplicacion] = disponibles.splice(indice, 1)
    const segmentos = aplicacion!.ruta.split(".")
    return {
      _tag: "Escala",
      escala: aplicacion!.ruta,
      lado: segmentos[0]!.includes("autonom") ? "autonomica" : "estatal",
      signo: segmentos.some((s) => s === "minimo" || s.startsWith("minimo_"))
        ? -1
        : 1,
      baseEuros: empate.base_euros,
      sinRedondearEuros: empate.sin_redondear_euros,
    }
  })
}

interface CasoFuente {
  readonly id: string
  readonly ejercicio: number
  readonly territorio: string
  readonly categoria: string
  readonly hechos: string
  readonly defecto: string | null
  readonly estado: string
  readonly importes_centimos: Record<string, Centimos | null>
  readonly desglose: { readonly escalas: unknown }
  readonly modelo100: {
    readonly estado: string
    readonly casillas: Record<string, string | null> | null
    readonly empates_en_escalas: ReadonlyArray<{
      readonly base_euros: number
      readonly sin_redondear_euros: number
    }>
  }
  readonly revision_deducciones: {
    readonly estado: string
    readonly deduccion_autonomica_adicional_verificada: Centimos | null
    readonly escenarios?: ReadonlyArray<{
      readonly supuesto: string
      readonly cuota_liquida_autonomica: Centimos
      readonly cuota_liquida_total: Centimos
    }>
  }
  /** Clave del banco externo, sellado por SHA-256: su nombre no se puede cambiar aquí. */
  readonly arbitraje_astra: { readonly fundamento: string } | null
}

const derivarModelo100 = (fuente: CasoFuente): Modelo100Ejercicio => {
  const casillas = fuente.modelo100.casillas
  return {
    estado: fuente.modelo100.estado,
    casillas:
      casillas === null
        ? null
        : Object.fromEntries(
            Object.entries(CASILLAS_MODELO_100).map(([campo, clave]) => [
              campo,
              casillas[clave]!,
            ])
          ),
  }
}

/**
 * Deducciones que mueven la cuota líquida respecto de la íntegra en el banco.
 * Se leen de los importes, no de la etiqueta de revisión: 141 casos tienen la
 * revisión de deducciones verificada con 0 € y siguen en el primer corte.
 */
const deduccionesEnCuota = (
  fuente: CasoFuente,
  hechos: HechosCaso
): DeduccionEnCuota[] => {
  const importes = fuente.importes_centimos
  const integra =
    importes.cuota_integra_estatal! + importes.cuota_integra_autonomica!
  if (importes.cuota_liquida_total === null) return ["autonomica_por_escenario"]
  if (importes.cuota_liquida_total === integra) return []
  if (fuente.territorio === "Ceuta" || fuente.territorio === "Melilla") {
    return ["ceuta_melilla_art_68_4"]
  }
  return hechos.deduccionAutonomicaCuantificada > 0
    ? ["autonomica_dada_en_hechos"]
    : ["autonomica"]
}

/**
 * Errores del respaldo verificados contra la norma y el modelo del ejercicio.
 * Se aplican al derivar el caso, así que regenerar el banco los conserva:
 * sustituyen importes del oráculo, añaden los empates de medio céntimo que el
 * cálculo correcto deja a la vista y dejan su fundamento en `arbitraje`.
 */
interface CorreccionVerificada {
  readonly fundamento: string
  readonly importes: Readonly<Partial<Record<CampoBanco, Centimos>>>
  readonly empates: ReadonlyArray<EmpateMedioCentimo>
}

const CORRECCIONES: Readonly<Record<string, CorreccionVerificada>> = {
  // N057 (Ceuta 2015). El respaldo deducía el 50 % de la cuota de cada
  // gravamen por separado (1.377,75 y 1.433,88 €). El art. 68.4 LIRPF parte de
  // la suma de cuotas atribuible a las rentas con derecho y los arts. 67.1.b y
  // 77.1.a, en la redacción de la Ley 26/2014, reparten por mitades el
  // importe total de la deducción. El Modelo 100 de 2015 (Orden HAP/365/2016,
  // BOE-A-2016-2824, anexo A.2, página 46 del PDF) consigna ese total en [641]
  // y el 50 % de [641] en [505] y [506]. El desempate al alza de [641] y de
  // las dos mitades es la convención del proyecto: el impreso fija la
  // operación, no el desempate.
  N057: {
    fundamento:
      "Corregido sobre el respaldo con los arts. 68.4, 67.1.b y 77.1.a LIRPF (redacción de la Ley 26/2014) y el Modelo 100 de 2015, anexo A.2, página 46 (BOE-A-2016-2824). [641] = 50 % × (2.755,50 + 2.867,75) = 2.811,625 → 2.811,63; [505] = [506] = 50 % de [641] = 1.405,815 → 1.405,82, ambos en empate de medio céntimo resuelto al alza. Cuotas líquidas 3.649,04 − 1.405,82 = 2.243,22 y 3.806,70 − 1.405,82 = 2.400,88; total 4.644,10. El respaldo deducía el 50 % de cada cuota por separado: 2.271,29 y 2.372,82, total 4.644,11.",
    importes: {
      cuota_liquida_estatal: 224322,
      cuota_liquida_autonomica: 240088,
      cuota_liquida_total: 464410,
    },
    empates: (["estatal", "autonomica"] as const).map((lado) => ({
      _tag: "Deduccion",
      casilla: lado === "estatal" ? "505" : "506",
      lado,
      signo: -1,
      baseEuros: 2811.63,
      sinRedondearEuros: 1405.815,
    })),
  },
}

const derivarCaso = (original: CasoFuente): CasoContraste => {
  const correccion = CORRECCIONES[original.id]
  const fuente: CasoFuente =
    correccion === undefined
      ? original
      : {
          ...original,
          importes_centimos: {
            ...original.importes_centimos,
            ...correccion.importes,
          },
        }
  const claves = Object.keys(fuente.importes_centimos).sort()
  if (claves.join() !== [...CAMPOS_BANCO].sort().join()) {
    throw new Error(
      `${fuente.id}: campos de importe inesperados ${claves.join()}`
    )
  }
  const hechos = interpretarHechos(fuente.id, fuente.ejercicio, fuente.hechos)
  return {
    id: fuente.id,
    ejercicio: fuente.ejercicio,
    territorio: fuente.territorio,
    categoria: fuente.categoria,
    defecto: fuente.defecto,
    estadoBanco: fuente.estado,
    hechosTexto: fuente.hechos,
    hechos,
    esperado: Object.fromEntries(
      CAMPOS_BANCO.map((campo) => [
        campo,
        fuente.importes_centimos[campo] ?? null,
      ])
    ) as Record<CampoBanco, Centimos | null>,
    deducciones: deduccionesEnCuota(fuente, hechos),
    empates: [
      ...localizarEmpates(fuente.id, fuente),
      ...(correccion?.empates ?? []),
    ],
    escenarios: (fuente.revision_deducciones.escenarios ?? []).map((e) => ({
      supuesto: e.supuesto,
      cuotaLiquidaAutonomica: e.cuota_liquida_autonomica,
      cuotaLiquidaTotal: e.cuota_liquida_total,
    })),
    deduccionAutonomica: {
      estado: fuente.revision_deducciones.estado,
      adicionalVerificada:
        fuente.revision_deducciones.deduccion_autonomica_adicional_verificada,
    },
    arbitraje:
      correccion?.fundamento ?? original.arbitraje_astra?.fundamento ?? null,
  }
}

const main = () => {
  const indice = process.argv.indexOf("--fuentes")
  const directorio = indice === -1 ? undefined : process.argv[indice + 1]
  if (directorio === undefined) {
    console.error(
      "Uso: bun tests/contraste/generar-banco.ts --fuentes <directorio del respaldo de fuentes 2026-11-29>"
    )
    process.exit(2)
  }
  const manifiesto = leerVerificado(
    directorio,
    MANIFIESTO.archivo,
    MANIFIESTO.sha256
  )
  if (
    !manifiesto.toString("utf8").includes(`${BANCO.sha256}  ${BANCO.archivo}\n`)
  ) {
    throw new Error(
      `${BANCO.archivo} no figura con su SHA-256 en ${MANIFIESTO.archivo}`
    )
  }
  const fuente = JSON.parse(
    leerVerificado(directorio, BANCO.archivo, BANCO.sha256).toString("utf8")
  ) as { corte: string; convenciones: string; casos: CasoFuente[] }

  const banco: SuiteContraste = {
    nombre: NOMBRE_SUITE,
    oraculo: {
      tipo: "banco-normativo",
      rol: "regresion",
      descripcion:
        "150 casos 2012–2026 (15 comunidades, Ceuta y Melilla) con doble cálculo ciego, arbitraje sobre la norma consolidada del BOE y cotejo con los impresos del Modelo 100. Incluye los 25 contraejemplos de defectos verificados.",
    },
    procedencia: {
      corte: fuente.corte,
      ubicacion:
        "Respaldo de fuentes verificadas del corte normativo, fuera de Git; se identifica por el SHA-256 de su manifiesto.",
      manifiesto: MANIFIESTO,
      fuentes: [BANCO],
      generador: "bun tests/contraste/generar-banco.ts --fuentes <directorio>",
    },
    convenciones: fuente.convenciones,
    modelo100: Object.fromEntries(
      fuente.casos
        .toSorted((a, b) => a.ejercicio - b.ejercicio)
        .map((caso) => [String(caso.ejercicio), derivarModelo100(caso)])
    ),
    casos: fuente.casos.map(derivarCaso),
  }
  writeFileSync(SALIDA, `${JSON.stringify(banco, null, 2)}\n`)
  console.log(`${banco.casos.length} casos → ${SALIDA}`)
}

main()
