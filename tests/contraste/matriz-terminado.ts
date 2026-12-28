// Tests and the CLI are Effect entry points: compile the catalog once at the edge.
// @effect-diagnostics effect/strictEffectProvide:off
import { Effect } from "effect"

import { CatalogoNormativo } from "../../lib/catalogo/catalogo-normativo"
import type {
  CoberturaCatalogo,
  PendienteLocalizado,
} from "../../lib/catalogo/consulta"
import { residencias, type Residencia } from "../../lib/catalogo/esquema"
import { COMUNIDADES } from "./adaptador"
import type {
  CampoContraste,
  ClasificacionDiscrepancia,
  ResultadoCaso,
} from "./contrastar"
import type { SuiteContrastada } from "./matriz"
import type {
  CampoBanco,
  CasoContraste,
  Centimos,
  OraculoSuite,
} from "./modelo"

/**
 * Matriz de terminado del Corte 1: una celda por ejercicio × territorio de
 * régimen común × componente. Se calcula al vuelo cruzando la cobertura del
 * catálogo normativo con el contraste de todas las suites; nadie la edita.
 *
 * Jerarquía de oráculos (C3): Renta WEB Open (`verdad`) manda sobre la norma
 * del catálogo y el Modelo 100, que mandan sobre el banco ciego (`regresion`).
 * Una discrepancia contra Open pone la celda en rojo aunque el banco coincida.
 * Open solo anula una discrepancia del banco sobre los mismos hechos fiscales
 * y la misma casilla: un acierto de Open sobre otro contribuyente de la celda
 * nunca borra el rojo del banco, que la mantiene en rojo y lo señala.
 */

export const EJERCICIOS_CORTE_1: ReadonlyArray<number> = Array.from(
  { length: 15 },
  (_, i) => 2012 + i
)

export const COMPONENTES_CORTE_1 = [
  "trabajo",
  "escala-general",
  "escala-ahorro",
  "minimos",
] as const
export type ComponenteCorte1 = (typeof COMPONENTES_CORTE_1)[number]

/** De mejor a peor. Terminado y publicable = ninguna celda en `rojo`. */
export const ESTADOS_TERMINADO = [
  "verde_open",
  "verde_casilla",
  "pendiente",
  "sin_cobertura",
  "rojo",
] as const
export type EstadoTerminado = (typeof ESTADOS_TERMINADO)[number]

type Rol = OraculoSuite["rol"]

interface DeCaso {
  readonly suite: string
  readonly rol: Rol
  readonly caso: string
}

export type Causa =
  // Catálogo normativo (F1)
  | {
      readonly _tag: "CatalogoSinAplicacion"
      readonly devengo: string
      /** `true` si falta al 31 de diciembre; si no, solo en un devengo anticipado por fallecimiento. */
      readonly ordinario: boolean
    }
  | {
      readonly _tag: "CatalogoAnclajeIndeterminado"
      readonly regla: string
      readonly segmento: number
      readonly motivo: string
    }
  | {
      readonly _tag: "CatalogoAdjudicacionPendiente"
      readonly aplicacion: string
      readonly fundamento: string
    }
  | { readonly _tag: "EjercicioProvisional"; readonly corte: string }
  // Contraste
  | ({
      readonly _tag: "Discrepancia"
      readonly campo: CampoContraste
      readonly casilla: string | null
      readonly esperado: Centimos | null
      readonly obtenido: Centimos | null
      readonly delta: Centimos | null
      readonly clasificacion?: ClasificacionDiscrepancia
    } & DeCaso)
  | ({ readonly _tag: "ErrorMotor"; readonly mensaje: string } & DeCaso)
  | ({
      readonly _tag: "Inexpresable"
      readonly motivos: ReadonlyArray<string>
    } & DeCaso)
  | ({ readonly _tag: "MotorNoSoportado"; readonly mensaje: string } & DeCaso)
  | ({
      readonly _tag: "Arrastre"
      readonly campo: CampoContraste
      readonly origenes: ReadonlyArray<CampoContraste>
    } & DeCaso)
  | ({
      readonly _tag: "EmpateMedioCentimo"
      readonly campo: CampoContraste
    } & DeCaso)
  | ({
      readonly _tag: "LecturaNoFijada"
      readonly campo: CampoContraste
    } & DeCaso)
  | ({ readonly _tag: "Condicionado"; readonly campo: CampoContraste } & DeCaso)
  | ({
      readonly _tag: "SinComparacion"
      /** Campos del componente que el oráculo fija y el motor no expone. */
      readonly noExpuestos: ReadonlyArray<CampoContraste>
      /** Campos del componente que el motor expone y el oráculo no fija (casilla ausente). */
      readonly sinCasilla: ReadonlyArray<CampoContraste>
    } & DeCaso)
  | { readonly _tag: "SinOraculo" }

/** Estado de la celda según los oráculos, antes de cruzarlo con el catálogo. */
export type EstadoContraste =
  | "verde_open"
  | "verde_casilla"
  | "pendiente"
  | "rojo"

export interface DiscrepanciaOraculos {
  /**
   * `open`: los oráculos discrepan sobre los mismos hechos y manda Renta WEB
   * Open. `sin_equivalencia`: Open coincide en otros hechos o casillas, así que
   * no anula el rojo del banco.
   */
  readonly precedencia: "open" | "sin_equivalencia"
  readonly open: "coincide" | "discrepa"
  readonly regresion: "coincide" | "discrepa"
  readonly casosOpen: ReadonlyArray<string>
  readonly casosRegresion: ReadonlyArray<string>
}

export interface CeldaTerminado {
  readonly ejercicio: number
  readonly territorio: Residencia
  readonly componente: ComponenteCorte1
  readonly estado: EstadoTerminado
  readonly contraste: EstadoContraste
  /** Por qué no está en verde: vacío solo en `verde_open` y `verde_casilla`. */
  readonly causas: ReadonlyArray<Causa>
  /** Casos cuyo contraste pone la celda en verde. */
  readonly evidencias: ReadonlyArray<DeCaso>
  /** Casos de Open que la celda no ha podido usar (inexpresables, sin comparación efectiva…), también si está en verde por otro oráculo. */
  readonly pendientesOpen: ReadonlyArray<Causa>
  readonly discrepanciaOraculos: DiscrepanciaOraculos | null
}

export interface MatrizTerminado {
  readonly celdas: ReadonlyArray<CeldaTerminado>
  readonly resumen: Readonly<Record<EstadoTerminado, number>>
  readonly porComponente: Readonly<
    Record<ComponenteCorte1, Readonly<Record<EstadoTerminado, number>>>
  >
  readonly terminado: boolean
}

// ---------------------------------------------------------------------------
// Qué campos juzgan cada componente y cuándo lo ejercita un caso.

const CUOTAS: ReadonlyArray<CampoContraste> = [
  "cuota_integra_estatal",
  "cuota_integra_autonomica",
  "cuota_integra_total",
  "cuota_liquida_estatal",
  "cuota_liquida_autonomica",
  "cuota_liquida_total",
]

/**
 * Ningún campo del contraste separa la escala del mínimo dentro de la cuota:
 * una divergencia de cuota sin divergencias aguas arriba no se puede atribuir
 * a la escala o al mínimo, así que pone en rojo todos los componentes de cuota
 * que el caso ejercita.
 */
const CAMPOS_COMPONENTE: Record<
  ComponenteCorte1,
  ReadonlySet<CampoContraste>
> = {
  trabajo: new Set([
    "gasto_art19_f",
    "reduccion_art20",
    "base_imponible_general",
    "base_liquidable_general",
  ]),
  "escala-general": new Set(CUOTAS),
  "escala-ahorro": new Set([
    "base_imponible_ahorro",
    "base_liquidable_ahorro",
    ...CUOTAS,
  ]),
  minimos: new Set(["minimo_estatal", "minimo_autonomico", ...CUOTAS]),
}

/**
 * Campos que solo puede errar ese componente. Una divergencia de origen en
 * uno de ellos pone el componente en rojo aunque el caso no lo ejercite (p. ej.
 * un gasto del art. 19 publicado sin rendimientos del trabajo).
 */
const CAMPOS_PROPIOS: Record<ComponenteCorte1, ReadonlySet<CampoContraste>> = {
  trabajo: new Set(["gasto_art19_f", "reduccion_art20"]),
  "escala-general": new Set(),
  "escala-ahorro": new Set(["base_imponible_ahorro", "base_liquidable_ahorro"]),
  minimos: new Set(["minimo_estatal", "minimo_autonomico"]),
}

const CAMPOS_TRAS_DEDUCCIONES: ReadonlySet<CampoContraste> = new Set([
  "cuota_liquida_estatal",
  "cuota_liquida_autonomica",
  "cuota_liquida_total",
])

/**
 * Componentes con normativa autonómica propia (`escala-general` y `minimos`):
 * un caso que solo fija el lado estatal (p. ej. cuota estatal del ahorro) no
 * acredita el tramo autonómico ni el mínimo autonómico de la celda.
 */
const CAMPOS_SENSIBLES_AUTONOMICO: Partial<
  Record<ComponenteCorte1, ReadonlySet<CampoContraste>>
> = {
  "escala-general": new Set([
    "cuota_integra_autonomica",
    "cuota_integra_total",
    "cuota_liquida_autonomica",
    "cuota_liquida_total",
  ]),
  minimos: new Set([
    "minimo_autonomico",
    "cuota_integra_autonomica",
    "cuota_integra_total",
    "cuota_liquida_autonomica",
    "cuota_liquida_total",
  ]),
}

const positivo = (importe: Centimos | null | undefined) =>
  importe !== null && importe !== undefined && importe > 0

/** Según los hechos y las bases que fija el propio oráculo, nunca según el motor. */
const ejercita = (caso: CasoContraste, componente: ComponenteCorte1) => {
  const general = positivo(caso.esperado.base_liquidable_general)
  const ahorro = positivo(caso.esperado.base_liquidable_ahorro)
  switch (componente) {
    case "trabajo":
      return caso.hechos.trabajo !== null
    case "escala-general":
      return general
    case "escala-ahorro":
      return ahorro
    case "minimos":
      return general || ahorro
  }
}

type Juicio =
  | { readonly _tag: "Verde" }
  | { readonly _tag: "Rojo"; readonly causas: ReadonlyArray<Causa> }
  | { readonly _tag: "Pendiente"; readonly causas: ReadonlyArray<Causa> }
  /** Ningún campo del componente se compara: queda a la vista, nunca como discrepancia. */
  | { readonly _tag: "SinComparacion"; readonly causas: ReadonlyArray<Causa> }

/** Juicio de un caso sobre un componente, antes de cruzarlo con los demás casos de la celda. */
export const juzgar = (
  resultado: ResultadoCaso,
  caso: CasoContraste,
  componente: ComponenteCorte1,
  de: DeCaso
): Juicio => {
  switch (resultado.veredicto) {
    case "inexpresable":
      return {
        _tag: "Pendiente",
        causas: [{ _tag: "Inexpresable", ...de, motivos: resultado.motivos }],
      }
    case "no_soportado":
      return {
        _tag: "Pendiente",
        causas: [
          {
            _tag: "MotorNoSoportado",
            ...de,
            mensaje: resultado.mensajeMotor ?? "",
          },
        ],
      }
    case "error_motor":
      return {
        _tag: "Rojo",
        causas: [
          { _tag: "ErrorMotor", ...de, mensaje: resultado.mensajeMotor ?? "" },
        ],
      }
  }
  const relevantes = CAMPOS_COMPONENTE[componente]
  const campos = resultado.campos.filter(
    (c) =>
      relevantes.has(c.campo) &&
      !(caso.deducciones.length > 0 && CAMPOS_TRAS_DEDUCCIONES.has(c.campo))
  )
  const rojos = campos.flatMap((c): Causa[] =>
    c.estado === "discrepa" && !c.arrastre
      ? [
          {
            _tag: "Discrepancia",
            ...de,
            campo: c.campo,
            casilla: c.casilla,
            esperado: c.esperado,
            obtenido: c.obtenido,
            delta: c.delta,
            ...(c.clasificacion === undefined
              ? {}
              : { clasificacion: c.clasificacion }),
          },
        ]
      : []
  )
  if (rojos.length > 0) return { _tag: "Rojo", causas: rojos }
  const pendientes = campos.flatMap((c): Causa[] => {
    if (c.estado === "discrepa")
      return [
        {
          _tag: "Arrastre",
          ...de,
          campo: c.campo,
          origenes: resultado.origenes,
        },
      ]
    if (
      c.estado === "empate_mitad_arriba" ||
      c.estado === "empate_otro_desempate"
    )
      return [{ _tag: "EmpateMedioCentimo", ...de, campo: c.campo }]
    if (c.estado === "lectura_no_fijada")
      return [{ _tag: "LecturaNoFijada", ...de, campo: c.campo }]
    if (c.estado === "escenario")
      return [{ _tag: "Condicionado", ...de, campo: c.campo }]
    return []
  })
  if (pendientes.length > 0) return { _tag: "Pendiente", causas: pendientes }
  const sensiblesAutonomico = CAMPOS_SENSIBLES_AUTONOMICO[componente]
  const acreditaAutonomico =
    sensiblesAutonomico === undefined ||
    campos.some(
      (c) => c.estado === "coincide" && sensiblesAutonomico.has(c.campo)
    )
  if (campos.some((c) => c.estado === "coincide") && acreditaAutonomico) {
    return { _tag: "Verde" }
  }
  return {
    _tag: "SinComparacion",
    causas: [
      {
        _tag: "SinComparacion",
        ...de,
        noExpuestos: campos
          .filter(
            (c) =>
              c.estado === "no_expuesto" &&
              caso.esperado[c.campo as CampoBanco] !== undefined
          )
          .map((c) => c.campo),
        sinCasilla: campos
          .filter((c) => c.estado === "sin_oraculo")
          .map((c) => c.campo),
      },
    ],
  }
}

/**
 * Huella de los hechos fiscales de un caso en su ejercicio y territorio. Dos
 * oráculos solo se disputan un importe si contrastan la misma huella.
 */
const huellaHechos = (caso: CasoContraste): string => {
  const canonico = (valor: unknown): unknown =>
    Array.isArray(valor)
      ? valor.map(canonico)
      : valor !== null && typeof valor === "object"
        ? Object.fromEntries(
            Object.entries(valor)
              .filter(([, v]) => v !== undefined)
              .toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
              .map(([k, v]) => [k, canonico(v)])
          )
        : valor
  const { trabajo } = caso.hechos
  return JSON.stringify(
    canonico({
      ejercicio: caso.ejercicio,
      territorio: caso.territorio,
      hechos: {
        ...caso.hechos,
        // Ausente equivale a 0 (modelo.ts).
        trabajo:
          trabajo === null
            ? null
            : {
                ...trabajo,
                cuotasSindicales: trabajo.cuotasSindicales ?? 0,
                cuotasColegioProfesionalObligatorio:
                  trabajo.cuotasColegioProfesionalObligatorio ?? 0,
              },
      },
    })
  )
}

// ---------------------------------------------------------------------------
// Catálogo.

interface CatalogoCelda {
  readonly sinCobertura: ReadonlyArray<Causa>
  readonly pendientes: ReadonlyArray<Causa>
}

const causaCatalogo = (
  p: PendienteLocalizado,
  ejercicio: number
): { readonly clase: "sinCobertura" | "pendiente"; readonly causa: Causa } => {
  switch (p._tag) {
    case "SinAplicacion": {
      const ordinario = p.devengo === `${ejercicio}-12-31`
      return {
        clase: ordinario ? "sinCobertura" : "pendiente",
        causa: { _tag: "CatalogoSinAplicacion", devengo: p.devengo, ordinario },
      }
    }
    case "AnclajeIndeterminado":
      return {
        clase: "pendiente",
        causa: {
          _tag: "CatalogoAnclajeIndeterminado",
          regla: p.regla,
          segmento: p.segmento,
          motivo: p.motivo,
        },
      }
    case "AdjudicacionPendiente":
      return {
        clase: "pendiente",
        causa: {
          _tag: "CatalogoAdjudicacionPendiente",
          aplicacion: p.aplicacion,
          fundamento: p.fundamento,
        },
      }
  }
}

const indiceCatalogo = (cobertura: CoberturaCatalogo) => {
  const porCelda = new Map(
    cobertura.celdas.map((c) => [`${c.jurisdiccion}|${c.ejercicio}`, c])
  )
  return (
    territorio: Residencia,
    ejercicio: number,
    componente: ComponenteCorte1
  ): CatalogoCelda => {
    const estatal = porCelda.get(`estado|${ejercicio}`)
    const autonomica = porCelda.get(`${territorio}|${ejercicio}`)
    if (
      estatal === undefined ||
      (componente !== "trabajo" && autonomica === undefined)
    ) {
      const devengo = `${ejercicio}-12-31`
      return {
        sinCobertura: [
          { _tag: "CatalogoSinAplicacion", devengo, ordinario: true },
        ],
        pendientes: [],
      }
    }
    const localizados = [
      // La parte estatal se comprueba para cada residencia: solo cuenta la de este territorio.
      ...estatal.pendientes.filter(
        (p) => p._tag !== "SinAplicacion" || p.residencia === territorio
      ),
      ...(componente === "trabajo" || autonomica === undefined
        ? []
        : autonomica.pendientes),
    ]
      .filter((p) => p.componente === componente)
      .map((p) => causaCatalogo(p, ejercicio))
    const provisional = [
      estatal.cierre,
      ...(componente === "trabajo" || autonomica === undefined
        ? []
        : [autonomica.cierre]),
    ].find((c) => c._tag === "ProvisionalAlCorte")
    return {
      sinCobertura: localizados
        .filter((l) => l.clase === "sinCobertura")
        .map((l) => l.causa),
      pendientes: [
        ...localizados
          .filter((l) => l.clase === "pendiente")
          .map((l) => l.causa),
        ...(provisional === undefined
          ? []
          : [
              {
                _tag: "EjercicioProvisional" as const,
                corte: provisional.corte,
              },
            ]),
      ],
    }
  }
}

// ---------------------------------------------------------------------------

/** Orden y unicidad estables: la matriz no depende del orden de suites ni de casos. */
const normalizar = <T>(lista: ReadonlyArray<T>): ReadonlyArray<T> =>
  [...new Map(lista.map((x) => [JSON.stringify(x), x])).entries()]
    .toSorted(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([, x]) => x)

interface JuicioDeCaso {
  readonly de: DeCaso
  readonly juicio: Juicio
  /** `huellaHechos` del caso: solo casos con la misma huella son equivalentes. */
  readonly hechos: string
  /** Campos en los que el motor reproduce exactamente el importe de este oráculo. */
  readonly coincidentes: ReadonlySet<CampoContraste>
}

interface ContrasteCelda {
  readonly contraste: EstadoContraste
  readonly causas: ReadonlyArray<Causa>
  readonly evidencias: ReadonlyArray<DeCaso>
  readonly pendientesOpen: ReadonlyArray<Causa>
  readonly discrepanciaOraculos: DiscrepanciaOraculos | null
}

const contrastarCelda = (
  juicios: ReadonlyArray<JuicioDeCaso>
): ContrasteCelda => {
  const de = (rol: Rol, ...tags: ReadonlyArray<Juicio["_tag"]>) =>
    juicios.filter((j) => j.de.rol === rol && tags.includes(j.juicio._tag))
  const causas = (lista: ReadonlyArray<JuicioDeCaso>) =>
    lista.flatMap((j) => (j.juicio._tag === "Verde" ? [] : j.juicio.causas))
  const casos = (lista: ReadonlyArray<JuicioDeCaso>) =>
    normalizar(lista.map((j) => j.de.caso))
  const open = de("verdad", "Rojo", "Verde", "Pendiente", "SinComparacion")
  const [rojosOpen, verdesOpen, pendientesOpen] = [
    de("verdad", "Rojo"),
    de("verdad", "Verde"),
    de("verdad", "Pendiente", "SinComparacion"),
  ]
  const [verdesRegresion, pendientesRegresion] = [
    de("regresion", "Verde"),
    de("regresion", "Pendiente", "SinComparacion"),
  ]
  const comun = { pendientesOpen: normalizar(causas(pendientesOpen)) }

  // Precedencia de Open, antes de agrupar: solo anula la discrepancia del
  // banco en un campo que Open confirma sobre los mismos hechos fiscales.
  const confirmadoresDe = (j: JuicioDeCaso, causa: Causa) =>
    causa._tag === "Discrepancia"
      ? open.filter(
          (o) => o.hechos === j.hechos && o.coincidentes.has(causa.campo)
        )
      : []
  const rojosRegresion = de("regresion", "Rojo").map((j) => {
    const todas = j.juicio._tag === "Rojo" ? j.juicio.causas : []
    return {
      juicio: j,
      vigentes: todas.filter((c) => confirmadoresDe(j, c).length === 0),
      confirmadores: todas.flatMap((c) => confirmadoresDe(j, c)),
    }
  })
  const vigentes = rojosRegresion.filter((r) => r.vigentes.length > 0)
  const causasVigentes = vigentes.flatMap((r) => r.vigentes)
  const anulados = rojosRegresion.filter((r) => r.confirmadores.length > 0)
  const mandaOpen: DiscrepanciaOraculos | null =
    anulados.length === 0
      ? null
      : {
          precedencia: "open",
          open: "coincide",
          regresion: "discrepa",
          casosOpen: casos(anulados.flatMap((r) => r.confirmadores)),
          casosRegresion: casos(anulados.map((r) => r.juicio)),
        }

  if (rojosOpen.length > 0) {
    const hechosRojos = new Set(rojosOpen.map((j) => j.hechos))
    const verdesEquivalentes = verdesRegresion.filter((j) =>
      hechosRojos.has(j.hechos)
    )
    return {
      ...comun,
      contraste: "rojo",
      causas: normalizar([...causas(rojosOpen), ...causasVigentes]),
      evidencias: [],
      discrepanciaOraculos:
        verdesEquivalentes.length === 0
          ? null
          : {
              precedencia: "open",
              open: "discrepa",
              regresion: "coincide",
              casosOpen: casos(
                rojosOpen.filter((j) =>
                  verdesEquivalentes.some((v) => v.hechos === j.hechos)
                )
              ),
              casosRegresion: casos(verdesEquivalentes),
            },
    }
  }
  if (vigentes.length > 0) {
    // Un acierto de Open sobre otros hechos no borra este error: se señalan ambos.
    return {
      ...comun,
      contraste: "rojo",
      causas: normalizar(causasVigentes),
      evidencias: [],
      discrepanciaOraculos:
        verdesOpen.length === 0
          ? null
          : {
              precedencia: "sin_equivalencia",
              open: "coincide",
              regresion: "discrepa",
              casosOpen: casos(verdesOpen),
              casosRegresion: casos(vigentes.map((r) => r.juicio)),
            },
    }
  }
  if (verdesOpen.length > 0) {
    return {
      ...comun,
      contraste: "verde_open",
      causas: [],
      evidencias: normalizar(verdesOpen.map((j) => j.de)),
      discrepanciaOraculos: mandaOpen,
    }
  }
  const sinDiscrepancia = { ...comun, discrepanciaOraculos: mandaOpen }
  if (verdesRegresion.length > 0) {
    return {
      ...sinDiscrepancia,
      contraste: "verde_casilla" as const,
      causas: [],
      evidencias: normalizar(verdesRegresion.map((j) => j.de)),
    }
  }
  const pendientes = causas([...pendientesOpen, ...pendientesRegresion])
  return {
    ...sinDiscrepancia,
    contraste: "pendiente" as const,
    causas:
      pendientes.length === 0
        ? [{ _tag: "SinOraculo" as const }]
        : normalizar(pendientes),
    evidencias: [],
  }
}

const recuento = <K extends string>(
  claves: ReadonlyArray<K>,
  valores: ReadonlyArray<K>
): Record<K, number> =>
  Object.fromEntries(
    claves.map((k) => [k, valores.filter((v) => v === k).length])
  ) as Record<K, number>

export const matrizTerminado = ({
  cobertura,
  suites,
}: {
  readonly cobertura: CoberturaCatalogo
  readonly suites: ReadonlyArray<SuiteContrastada>
}): MatrizTerminado => {
  const catalogo = indiceCatalogo(cobertura)
  // Juicios por celda, de todas las suites.
  const juicios = new Map<string, JuicioDeCaso[]>()
  for (const { suite, resultados } of suites) {
    const porId = new Map(resultados.map((r) => [r.id, r]))
    for (const caso of suite.casos) {
      const territorio = COMUNIDADES[caso.territorio]
      const resultado = porId.get(caso.id)
      if (territorio === undefined || resultado === undefined) {
        throw new Error(
          `${suite.nombre}/${caso.id}: territorio o resultado desconocido`
        )
      }
      const de = { suite: suite.nombre, rol: suite.oraculo.rol, caso: caso.id }
      const hechos = huellaHechos(caso)
      const coincidentes = new Set(
        resultado.campos
          .filter((c) => c.estado === "coincide")
          .map((c) => c.campo)
      )
      for (const componente of COMPONENTES_CORTE_1) {
        const juicio = juzgar(resultado, caso, componente, de)
        const propios =
          juicio._tag === "Rojo"
            ? juicio.causas.filter(
                (c) =>
                  c._tag === "Discrepancia" &&
                  CAMPOS_PROPIOS[componente].has(c.campo)
              )
            : []
        const efectivo: Juicio | null = ejercita(caso, componente)
          ? juicio
          : propios.length > 0
            ? { _tag: "Rojo", causas: propios }
            : null
        if (efectivo === null) continue
        const clave = `${caso.ejercicio}|${territorio}|${componente}`
        juicios.set(clave, [
          ...(juicios.get(clave) ?? []),
          { de, juicio: efectivo, hechos, coincidentes },
        ])
      }
    }
  }

  const celdas = EJERCICIOS_CORTE_1.flatMap((ejercicio) =>
    residencias.flatMap((territorio) =>
      COMPONENTES_CORTE_1.map((componente): CeldaTerminado => {
        const contraste = contrastarCelda(
          juicios.get(`${ejercicio}|${territorio}|${componente}`) ?? []
        )
        const normativa = catalogo(territorio, ejercicio, componente)
        const base = {
          ejercicio,
          territorio,
          componente,
          contraste: contraste.contraste,
          pendientesOpen: contraste.pendientesOpen,
          discrepanciaOraculos: contraste.discrepanciaOraculos,
        }
        if (contraste.contraste === "rojo") {
          return {
            ...base,
            estado: "rojo",
            causas: contraste.causas,
            evidencias: [],
          }
        }
        if (normativa.sinCobertura.length > 0) {
          return {
            ...base,
            estado: "sin_cobertura",
            causas: normalizar(normativa.sinCobertura),
            evidencias: contraste.evidencias,
          }
        }
        if (
          normativa.pendientes.length > 0 ||
          contraste.contraste === "pendiente"
        ) {
          return {
            ...base,
            estado: "pendiente",
            causas: normalizar([...normativa.pendientes, ...contraste.causas]),
            evidencias: contraste.evidencias,
          }
        }
        return {
          ...base,
          estado: contraste.contraste,
          causas: [],
          evidencias: contraste.evidencias,
        }
      })
    )
  )
  const resumen = recuento(
    ESTADOS_TERMINADO,
    celdas.map((c) => c.estado)
  )
  return {
    celdas,
    resumen,
    porComponente: Object.fromEntries(
      COMPONENTES_CORTE_1.map((componente) => [
        componente,
        recuento(
          ESTADOS_TERMINADO,
          celdas.filter((c) => c.componente === componente).map((c) => c.estado)
        ),
      ])
    ) as MatrizTerminado["porComponente"],
    terminado: resumen.rojo === 0,
  }
}

/** Cobertura del catálogo F1 tal como la compila su capa. */
export const coberturaCatalogo = (): Promise<CoberturaCatalogo> =>
  Effect.runPromise(
    Effect.gen(function* () {
      return (yield* CatalogoNormativo).cobertura
    }).pipe(Effect.provide(CatalogoNormativo.layer))
  )

// ---------------------------------------------------------------------------
// Informe.

const TITULO_ESTADO: Record<EstadoTerminado, string> = {
  verde_open: "Verde contra Open",
  verde_casilla: "Verde solo contra casilla",
  pendiente: "Pendiente",
  sin_cobertura: "Sin cobertura",
  rojo: "Rojo",
}

const MARCA: Record<EstadoTerminado, string> = {
  verde_open: "O",
  verde_casilla: "C",
  pendiente: "P",
  sin_cobertura: "S",
  rojo: "R",
}

const SIGNIFICADO: Record<EstadoTerminado, string> = {
  verde_open:
    "el catálogo cubre la celda y algún caso de Renta WEB Open coincide sin que ninguno discrepe.",
  verde_casilla:
    "el catálogo cubre la celda y el banco normativo coincide casilla a casilla; Open no la ha contrastado. Solo acredita regresión.",
  pendiente:
    "falta algo localizado: lectura del catálogo por adjudicar, ejercicio provisional, caso inexpresable, empate, arrastre, caso sin comparación efectiva o ningún oráculo.",
  sin_cobertura:
    "el catálogo no tiene regla para la celda.",
  rojo: "algún oráculo fija un importe que el motor no reproduce, como divergencia de origen.",
}

const COMPONENTE: Record<ComponenteCorte1, string> = {
  trabajo: "Trabajo hasta la base (arts. 17–20)",
  "escala-general": "Escala general y su cuota (arts. 63 y 74)",
  "escala-ahorro": "Base y escala del ahorro (arts. 46, 49, 66 y 76)",
  minimos: "Mínimos personal y familiar (arts. 56–61)",
}

const euros = (c: Centimos | null) =>
  c === null
    ? "—"
    : `${c < 0 ? "−" : ""}${Math.floor(Math.abs(c) / 100)
        .toString()
        .replace(
          /\B(?=(\d{3})+(?!\d))/g,
          "."
        )},${String(Math.abs(c) % 100).padStart(2, "0")}`

const lista = (campos: ReadonlyArray<CampoContraste>) =>
  campos.map((c) => `\`${c}\``).join(", ")

const detalleSinComparacion = (
  c: Extract<Causa, { readonly _tag: "SinComparacion" }>
) =>
  [
    c.noExpuestos.length === 0
      ? ""
      : `; el oráculo fija ${lista(c.noExpuestos)} y el motor no lo expone`,
    c.sinCasilla.length === 0
      ? ""
      : `; el oráculo no fija ${lista(c.sinCasilla)}`,
  ].join("")

export const describirCausa = (c: Causa): string => {
  const caso = (x: DeCaso) => `${x.caso} (${x.suite}, ${x.rol})`
  switch (c._tag) {
    case "CatalogoSinAplicacion":
      return c.ordinario
        ? `el catálogo no tiene regla al devengo ${c.devengo}`
        : `el catálogo no tiene regla para el devengo anticipado ${c.devengo}`
    case "CatalogoAnclajeIndeterminado":
      return `anclaje indeterminado en ${c.regla}, tramo ${c.segmento}: ${c.motivo}`
    case "CatalogoAdjudicacionPendiente":
      return `lectura sin adjudicar ${c.aplicacion}: ${c.fundamento}`
    case "EjercicioProvisional":
      return `ejercicio provisional al corte ${c.corte}`
    case "Discrepancia":
      return `${caso(c)}: \`${c.campo}\`${c.casilla === null ? "" : ` (casilla ${c.casilla})`} oráculo ${euros(c.esperado)}, motor ${euros(c.obtenido)}, Δ ${euros(c.delta)}${c.clasificacion === undefined ? "" : ` [${c.clasificacion}]`}`
    case "ErrorMotor":
      return `${caso(c)}: el motor lanza un defecto: ${c.mensaje}`
    case "Inexpresable":
      return `${caso(c)}: inexpresable (${c.motivos.join(", ")})`
    case "MotorNoSoportado":
      return `${caso(c)}: motor no soportado: ${c.mensaje}`
    case "Arrastre":
      return `${caso(c)}: \`${c.campo}\` arrastra la divergencia de ${c.origenes.map((o) => `\`${o}\``).join(", ")}`
    case "EmpateMedioCentimo":
      return `${caso(c)}: \`${c.campo}\` depende de un medio céntimo sin criterio normativo`
    case "LecturaNoFijada":
      return `${caso(c)}: \`${c.campo}\` depende de una lectura de la norma que su texto no fija`
    case "Condicionado":
      return `${caso(c)}: \`${c.campo}\` depende de un hecho no fijado (escenario)`
    case "SinComparacion":
      return `${caso(c)}: sin comparación efectiva${detalleSinComparacion(c)}`
    case "SinOraculo":
      return "ningún oráculo contrasta esta celda"
  }
}

/** Clave para agrupar celdas por causa sin el caso concreto. */
const claseCausa = (c: Causa): string => {
  switch (c._tag) {
    case "Inexpresable":
      return `Inexpresable (${c.rol}): ${c.motivos.join(", ")}`
    case "MotorNoSoportado":
      return `Motor no soportado (${c.rol}): ${c.mensaje}`
    case "Arrastre":
      return `Arrastre (${c.rol}) de ${c.origenes.join(", ")}`
    case "EmpateMedioCentimo":
      return `Empate de medio céntimo (${c.rol})`
    case "LecturaNoFijada":
      return `Lectura de la norma no fijada (${c.rol})`
    case "Condicionado":
      return `Condicionado por escenario (${c.rol})`
    case "SinComparacion":
      return `Sin comparación efectiva (${c.rol})${detalleSinComparacion(c)}`
    default:
      return describirCausa(c)
  }
}

const tabla = (
  cabecera: ReadonlyArray<string>,
  filas: ReadonlyArray<ReadonlyArray<string | number>>
) =>
  [
    `| ${cabecera.join(" | ")} |`,
    `| ${cabecera.map(() => "---").join(" | ")} |`,
    ...filas.map((f) => `| ${f.join(" | ")} |`),
  ].join("\n")

const idCelda = (c: CeldaTerminado) =>
  `${c.ejercicio} ${c.territorio} ${c.componente}`

const compactar = (celdas: ReadonlyArray<CeldaTerminado>) => {
  const porTerritorioYComponente = new Map<string, number[]>()
  for (const c of celdas) {
    const clave = `${c.territorio} ${c.componente}`
    porTerritorioYComponente.set(clave, [
      ...(porTerritorioYComponente.get(clave) ?? []),
      c.ejercicio,
    ])
  }
  return [...porTerritorioYComponente]
    .map(([clave, ejercicios]) => `${clave} (${ejercicios.join(", ")})`)
    .join("; ")
}

/** Matriz de un motor, para comparar líneas base en la cabecera del informe. */
export interface LineaBaseMotor {
  readonly motor: string
  readonly matriz: MatrizTerminado
}

export const matrizTerminadoMarkdown = (
  m: MatrizTerminado,
  {
    motor,
    lineasBase = [],
  }: {
    /** Motor cuyo contraste juzga esta matriz. */
    readonly motor?: string
    /** Matrices de cada motor sobre las mismas suites, para verlas juntas. */
    readonly lineasBase?: ReadonlyArray<LineaBaseMotor>
  } = {}
): string => {
  const total = m.celdas.length
  const rojas = m.celdas.filter((c) => c.estado === "rojo")
  const agrupar = (estado: EstadoTerminado) => {
    const grupos = new Map<string, CeldaTerminado[]>()
    for (const celda of m.celdas.filter((c) => c.estado === estado)) {
      for (const clase of new Set(celda.causas.map(claseCausa))) {
        grupos.set(clase, [...(grupos.get(clase) ?? []), celda])
      }
    }
    return [...grupos]
      .toSorted(
        ([a, x], [b, y]) => y.length - x.length || a.localeCompare(b, "es")
      )
      .map(
        ([clase, celdas]) =>
          `- **${clase}** · ${celdas.length} celdas: ${compactar(celdas)}`
      )
      .join("\n")
  }
  const discrepancias = m.celdas.filter((c) => c.discrepanciaOraculos !== null)
  const conPendientesOpen = m.celdas.filter((c) => c.pendientesOpen.length > 0)
  const nota = (d: DiscrepanciaOraculos) =>
    d.precedencia === "open"
      ? d.open === "discrepa"
        ? `el banco coincide en ${d.casosRegresion.join(", ")} con los mismos hechos, pero manda Open`
        : `Open coincide en ${d.casosOpen.join(", ")} con los mismos hechos y anula la discrepancia del banco en ${d.casosRegresion.join(", ")}`
      : `Open coincide en ${d.casosOpen.join(", ")}, pero sin caso equivalente (mismos hechos y casilla) que anule el rojo del banco en ${d.casosRegresion.join(", ")}`
  return [
    "# Matriz de terminado del Corte 1",
    "",
    `- Celdas: ${total} (${EJERCICIOS_CORTE_1.length} ejercicios × ${residencias.length} territorios de régimen común × ${COMPONENTES_CORTE_1.length} componentes).`,
    `- Terminado y publicable (cero rojos): **${m.terminado ? "sí" : `no, ${m.resumen.rojo} celdas en rojo`}**.`,
    ...(motor === undefined ? [] : [`- Motor juzgado: \`${motor}\`.`]),
    "- Se calcula al vuelo desde el catálogo normativo y las suites de contraste: `bun tests/contraste/cli.ts terminado`. Nadie la edita.",
    "- Jerarquía: Renta WEB Open (`verdad`) > catálogo BOE y Modelo 100 > banco ciego (`regresion`). Si Open discrepa, la celda es roja aunque el banco coincida. Open solo anula una discrepancia del banco sobre los mismos hechos fiscales y la misma casilla; un acierto de Open en otro contribuyente no borra el rojo del banco. Ambos casos se señalan abajo.",
    "",
    ...(lineasBase.length === 0
      ? []
      : [
          "## Líneas base por motor",
          "",
          "Mismas suites y mismo catálogo; solo cambia el motor contrastado.",
          "",
          tabla(
            [
              "Motor",
              ...ESTADOS_TERMINADO.map((e) => TITULO_ESTADO[e]),
              "Terminado",
            ],
            lineasBase.map((l) => [
              `\`${l.motor}\``,
              ...ESTADOS_TERMINADO.map((e) => l.matriz.resumen[e]),
              l.matriz.terminado ? "sí" : "no",
            ])
          ),
          "",
        ]),
    "## Estados",
    "",
    tabla(
      ["Estado", "Marca", "Celdas", "Significado"],
      ESTADOS_TERMINADO.map((e) => [
        TITULO_ESTADO[e],
        MARCA[e],
        m.resumen[e],
        SIGNIFICADO[e],
      ])
    ),
    "",
    "## Por componente",
    "",
    tabla(
      ["Componente", ...ESTADOS_TERMINADO.map((e) => TITULO_ESTADO[e])],
      COMPONENTES_CORTE_1.map((k) => [
        COMPONENTE[k],
        ...ESTADOS_TERMINADO.map((e) => m.porComponente[k][e]),
      ])
    ),
    "",
    ...COMPONENTES_CORTE_1.flatMap((k) => [
      `### ${COMPONENTE[k]}`,
      "",
      `Marcas: ${ESTADOS_TERMINADO.map((e) => `${MARCA[e]} = ${TITULO_ESTADO[e].toLowerCase()}`).join(", ")}.`,
      "",
      tabla(
        ["Territorio", ...EJERCICIOS_CORTE_1.map(String)],
        residencias.map((t) => [
          t,
          ...EJERCICIOS_CORTE_1.map((e) => {
            const celda = m.celdas.find(
              (c) =>
                c.territorio === t && c.ejercicio === e && c.componente === k
            )!
            return MARCA[celda.estado]
          }),
        ])
      ),
      "",
    ]),
    "## Celdas en rojo",
    "",
    rojas.length === 0
      ? "Ninguna."
      : rojas
          .map(
            (c) =>
              `- **${idCelda(c)}**: ${c.causas.map(describirCausa).join("; ")}${c.discrepanciaOraculos === null ? "" : ` · ${nota(c.discrepanciaOraculos)}`}`
          )
          .join("\n"),
    "",
    "## Discrepancias entre oráculos",
    "",
    discrepancias.length === 0
      ? "Ninguna."
      : discrepancias
          .map((c) => {
            const d = c.discrepanciaOraculos!
            return `- **${idCelda(c)}**: Open ${d.open} (${d.casosOpen.join(", ")}), banco ${d.regresion} (${d.casosRegresion.join(", ")}). ${d.precedencia === "open" ? "Mismos hechos: manda Open" : "Hechos o casillas distintos: se mantiene el rojo del banco"}: ${TITULO_ESTADO[c.estado].toLowerCase()}.`
          })
          .join("\n"),
    "",
    "## Casos de Open sin contrastar",
    "",
    "Todo caso de Open que la celda no ha podido usar, también junto a un verde del banco, que solo acredita regresión.",
    "",
    conPendientesOpen.length === 0
      ? "Ninguno."
      : conPendientesOpen
          .map(
            (c) =>
              `- **${idCelda(c)}** (${TITULO_ESTADO[c.estado].toLowerCase()}): ${c.pendientesOpen.map(describirCausa).join("; ")}`
          )
          .join("\n"),
    "",
    "## Causas de las celdas pendientes",
    "",
    agrupar("pendiente") || "Ninguna.",
    "",
    "## Causas de las celdas sin cobertura",
    "",
    agrupar("sin_cobertura") || "Ninguna.",
    "",
  ].join("\n")
}
