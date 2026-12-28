import {
  discapacidad33a64,
  discapacidad65OMas,
  sinDiscapacidad,
  type CasoFiscalAnual,
  type ComunidadAutonoma,
  type DiscapacidadFiscal,
  type GananciaPatrimonialTransmision,
} from "../../lib/dominio/irpf/caso-fiscal-anual"
import type { AnioFiscal } from "../../lib/dominio/normativa/anio-fiscal"
import type {
  CasoContraste,
  Discapacidad,
  HechosCaso,
  Tenencia,
} from "./modelo"

/**
 * Traduce los hechos del banco al contrato público del motor
 * (`CasoFiscalAnual`). Nunca aproxima: si un hecho no cabe en el contrato, el
 * caso es inexpresable y se dice por qué. Las únicas licencias son las
 * sustituciones declaradas abajo, fiscalmente equivalentes en las condiciones
 * que comprueba cada una.
 */

export const SUSTITUCIONES = {
  INTERESES_COMO_GANANCIA_AHORRO:
    "Intereses del capital mobiliario introducidos como ganancia patrimonial a largo plazo sin exención, porque el contrato no tiene capital mobiliario. Ambas rentas integran la base del ahorro; solo se aplica sin pérdidas que compensar y fuera de Ceuta y Melilla.",
  NETO_LOCAL_COMO_INTEGRO:
    "Rendimiento neto acreditado del local introducido como íntegro: el contrato no recibe gastos y toma el íntegro como neto.",
} as const

export const MOTIVOS_INEXPRESABLE = {
  COTIZACIONES_REALES: {
    descripcion:
      "El contrato anual solo recibe el íntegro del trabajo y calcula la cotización del empleado con el modelo legacy de la Seguridad Social; el banco fija la cotización real (0 si no consta).",
    defectos: [],
  },
  PROLONGACION_LABORAL: {
    descripcion: "No hay campo para la continuidad laboral tras los 65 años.",
    defectos: ["TR-02"],
  },
  GASTOS_TRABAJO_A_E: {
    descripcion:
      "No hay campo para gastos del trabajo distintos del fijo (defensa jurídica, cuotas sindicales o de colegio…).",
    defectos: ["TR-05"],
  },
  CAPITAL_MOBILIARIO_CON_COMPENSACION: {
    descripcion:
      "Intereses junto a pérdidas: sin capital mobiliario propio no se puede representar la compensación entre cestas del art. 49.",
    defectos: ["IN-06"],
  },
  CAPITAL_MOBILIARIO_CEUTA_MELILLA: {
    descripcion:
      "Intereses en Ceuta o Melilla: la sustitución por ganancia alteraría la deducción del art. 68.4 (cuentas en la península frente a bienes muebles locales).",
    defectos: [],
  },
  PERDIDA_NO_TRANSMISION: {
    descripcion:
      "El contrato solo admite ganancias y pérdidas por transmisión; no hay campo para pérdidas sin transmisión (siniestro).",
    defectos: [],
  },
  SALDOS_PENDIENTES: {
    descripcion:
      "No hay campo para saldos negativos de ejercicios anteriores pendientes de compensar.",
    defectos: ["IN-05"],
  },
  GASTOS_CAPITAL_INMOBILIARIO: {
    descripcion:
      "El contrato no recibe gastos del capital inmobiliario por separado del íntegro.",
    defectos: ["IN-08"],
  },
  PRORRATEO_MINIMO_DESCENDIENTES: {
    descripcion:
      "No hay campo para varios titulares con igual derecho al mínimo por descendientes.",
    defectos: ["MF-01"],
  },
  FALLECIMIENTO_DESCENDIENTE: {
    descripcion:
      "No hay campo para el fallecimiento de un descendiente en el ejercicio.",
    defectos: ["MF-05"],
  },
  ADOPCION: {
    descripcion: "No hay campo para la fecha de adopción o inscripción.",
    defectos: ["MF-03"],
  },
  CONVIVENCIA_PARCIAL_ASCENDIENTE: {
    descripcion:
      "El contrato presume convivencia anual con el ascendiente; no recibe los meses de convivencia.",
    defectos: ["MF-04"],
  },
  ANUALIDADES_ALIMENTOS: {
    descripcion:
      "No hay campo para anualidades por alimentos a los hijos (arts. 64 y 75).",
    defectos: [],
  },
  REDUCCIONES_BASE: {
    descripcion:
      "`reducciones` solo admite un array vacío: no se pueden declarar aportaciones a planes de pensiones.",
    defectos: ["IN-07"],
  },
} as const satisfies Record<
  string,
  { readonly descripcion: string; readonly defectos: ReadonlyArray<string> }
>

export type Sustitucion = keyof typeof SUSTITUCIONES
export type MotivoInexpresable = keyof typeof MOTIVOS_INEXPRESABLE

export type Adaptacion =
  | {
      readonly _tag: "Expresable"
      readonly caso: CasoFiscalAnual
      readonly sustituciones: ReadonlyArray<Sustitucion>
    }
  | {
      readonly _tag: "Inexpresable"
      readonly motivos: ReadonlyArray<MotivoInexpresable>
    }

/** Nombre del territorio en las suites → identificador del motor (y del catálogo). */
export const COMUNIDADES: Record<string, ComunidadAutonoma> = {
  Andalucía: "andalucia",
  Aragón: "aragon",
  Asturias: "asturias",
  Canarias: "canarias",
  Cantabria: "cantabria",
  "Castilla y León": "castilla-y-leon",
  "Castilla-La Mancha": "castilla-la-mancha",
  Cataluña: "catalunya",
  Ceuta: "ceuta",
  "Comunitat Valenciana": "comunitat-valenciana",
  Extremadura: "extremadura",
  Galicia: "galicia",
  "Illes Balears": "illes-balears",
  "La Rioja": "la-rioja",
  Madrid: "madrid",
  Melilla: "melilla",
  Murcia: "murcia",
}

const discapacidad = (hecho: Discapacidad | null): DiscapacidadFiscal => {
  if (hecho === null || hecho.grado < 33) return sinDiscapacidad
  if (hecho.grado >= 65) return discapacidad65OMas
  return discapacidad33a64({
    necesitaAyudaOMovilidadReducida: hecho.asistencia,
  })
}

/**
 * Fechas concretas que respetan la tenencia descrita. Para «más de N años»
 * cualquier par de fechas con esa distancia es una instancia fiel del hecho.
 */
const fechas = (
  tenencia: Tenencia,
  ejercicio: number
): Pick<
  GananciaPatrimonialTransmision,
  "fechaAdquisicion" | "fechaTransmision"
> => {
  switch (tenencia._tag) {
    case "Fechas":
      return {
        fechaAdquisicion: tenencia.adquisicion,
        fechaTransmision: tenencia.transmision,
      }
    case "MasDeAnios":
      return {
        fechaAdquisicion: `${ejercicio - tenencia.anios - 1}-07-01`,
        fechaTransmision: `${ejercicio}-07-01`,
      }
    case "NoConsta":
      return {}
  }
}

const motivosInexpresable = (
  hechos: HechosCaso,
  territorio: string
): MotivoInexpresable[] => {
  const hayPerdidas =
    hechos.transmisiones.some((t) => t.resultado < 0) ||
    hechos.perdidasNoTransmision > 0 ||
    hechos.saldosPendientesPerdidasAhorro.length > 0
  const hayIntereses = hechos.interesesCapitalMobiliario > 0
  return [
    ...(hechos.trabajo === null ? [] : (["COTIZACIONES_REALES"] as const)),
    ...(hechos.trabajo?.prolongacionLaboralTras65 === true
      ? (["PROLONGACION_LABORAL"] as const)
      : []),
    ...((hechos.trabajo?.gastosDefensaJuridica ?? 0) > 0 ||
    (hechos.trabajo?.cuotasSindicales ?? 0) > 0 ||
    (hechos.trabajo?.cuotasColegioProfesionalObligatorio ?? 0) > 0
      ? (["GASTOS_TRABAJO_A_E"] as const)
      : []),
    ...(hayIntereses && hayPerdidas
      ? (["CAPITAL_MOBILIARIO_CON_COMPENSACION"] as const)
      : []),
    ...(hayIntereses && (territorio === "Ceuta" || territorio === "Melilla")
      ? (["CAPITAL_MOBILIARIO_CEUTA_MELILLA"] as const)
      : []),
    ...(hechos.perdidasNoTransmision > 0
      ? (["PERDIDA_NO_TRANSMISION"] as const)
      : []),
    ...(hechos.saldosPendientesPerdidasAhorro.length > 0
      ? (["SALDOS_PENDIENTES"] as const)
      : []),
    ...(hechos.alquilerLocal?._tag === "IngresosYGastos"
      ? (["GASTOS_CAPITAL_INMOBILIARIO"] as const)
      : []),
    ...(hechos.descendientes.length > 0 &&
    hechos.titularesMinimoDescendientes > 1
      ? (["PRORRATEO_MINIMO_DESCENDIENTES"] as const)
      : []),
    ...(hechos.descendientes.some((d) => d.fallecimiento !== null)
      ? (["FALLECIMIENTO_DESCENDIENTE"] as const)
      : []),
    ...(hechos.descendientes.some((d) => d.adopcion !== null)
      ? (["ADOPCION"] as const)
      : []),
    ...(hechos.ascendientes.some((a) => a.mesesConvivencia < 12)
      ? (["CONVIVENCIA_PARCIAL_ASCENDIENTE"] as const)
      : []),
    ...(hechos.anualidadesAlimentosHijos > 0
      ? (["ANUALIDADES_ALIMENTOS"] as const)
      : []),
    ...(hechos.aportacionesPlanPensiones > 0
      ? (["REDUCCIONES_BASE"] as const)
      : []),
  ]
}

export const adaptarCaso = (caso: CasoContraste): Adaptacion => {
  const { hechos } = caso
  const motivos = motivosInexpresable(hechos, caso.territorio)
  if (motivos.length > 0) return { _tag: "Inexpresable", motivos }

  const intereses: GananciaPatrimonialTransmision[] =
    hechos.interesesCapitalMobiliario > 0
      ? [
          {
            importeGananciaCentimos: hechos.interesesCapitalMobiliario,
            tratamientoMayores65: { _tag: "SinExencionMayores65" },
            ...fechas({ _tag: "MasDeAnios", anios: 1 }, caso.ejercicio),
          },
        ]
      : []
  const transmisiones = hechos.transmisiones.map(
    (t): GananciaPatrimonialTransmision => ({
      importeGananciaCentimos: t.resultado,
      tratamientoMayores65:
        t.reinversionRentaVitalicia === null
          ? { _tag: "SinExencionMayores65" }
          : {
              _tag: "ReinversionRentaVitaliciaMayores65",
              importeTransmisionCentimos:
                t.reinversionRentaVitalicia.importeTransmision,
              importeReinvertidoRentaVitaliciaCentimos:
                t.reinversionRentaVitalicia.importeReinvertido,
              reinversionesPreviasRentaVitaliciaCentimos: 0,
            },
      ...fechas(t.tenencia, caso.ejercicio),
      ...(t.elemento === "inmueble_urbano" && t.tenencia._tag === "Fechas"
        ? {
            exencionInmuebleUrbanoAdquirido2012: {
              inmuebleUrbano: true,
              tituloOneroso: t.adquisicionOnerosa,
              fechaAdquisicion: t.tenencia.adquisicion,
              operacionConPersonaOEntidadVinculada: t.vinculada,
            },
          }
        : {}),
    })
  )
  const local =
    hechos.alquilerLocal?._tag === "Neto" ? hechos.alquilerLocal.neto : 0

  return {
    _tag: "Expresable",
    sustituciones: [
      ...(intereses.length > 0
        ? (["INTERESES_COMO_GANANCIA_AHORRO"] as const)
        : []),
      ...(local > 0 ? (["NETO_LOCAL_COMO_INTEGRO"] as const) : []),
    ],
    caso: {
      anio: caso.ejercicio as AnioFiscal,
      comunidadAutonoma: COMUNIDADES[caso.territorio]!,
      situacionFamiliar: {
        tipo: "individual",
        edad: hechos.edad,
        descendientes: hechos.descendientes.map((d) => ({
          edad: d.edad,
          discapacidad: sinDiscapacidad,
        })),
        ascendientes: hechos.ascendientes.map((a) => ({
          edad: a.edad,
          discapacidad: discapacidad(a.discapacidad),
        })),
        discapacidad: discapacidad(hechos.discapacidadContribuyente),
      },
      rendimientos: {
        trabajo: [],
        capitalInmobiliario:
          local > 0 ? [{ importeIntegroCentimos: local }] : [],
        gananciasPatrimoniales: [...intereses, ...transmisiones],
      },
      reducciones: [],
      deducciones: [],
      ...(hechos.deduccionAutonomicaCuantificada > 0
        ? {
            deduccionAutonomicaAgregadaCentimos:
              hechos.deduccionAutonomicaCuantificada,
          }
        : {}),
      retencionesSoportadasCentimos: 0,
      pagosACuentaCentimos: 0,
    },
  }
}
