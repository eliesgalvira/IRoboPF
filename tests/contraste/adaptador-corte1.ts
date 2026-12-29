import type { Residencia } from "../../lib/catalogo/esquema"
import {
  discapacidad33a64,
  discapacidad65OMas,
  sinDiscapacidad,
  type DiscapacidadFiscal,
} from "../../lib/dominio/irpf/caso-fiscal-anual"
import type {
  AntiguedadTransmision,
  TransmisionCorte1,
} from "../../lib/dominio/irpf/integracion/bases-corte1"
import type {
  HechosCorte1,
  PerceptorAnualidades,
} from "../../lib/dominio/irpf/liquidar-corte1"
import {
  sinMovilidad,
  todoElTrabajo,
} from "../../lib/dominio/irpf/trabajo/rendimiento-trabajo"
import {
  DEVENGO_ORDINARIO,
  diasDesdeInicioDelAnio,
  esAnterior,
  type FechaCivil,
} from "../../lib/dominio/irpf/trabajo/traza-normativa"
import type { AnioFiscal } from "../../lib/dominio/normativa/anio-fiscal"
import type {
  CasoContraste,
  Discapacidad,
  Tenencia,
  Transmision,
} from "./modelo"

/**
 * Traduce los hechos del banco al contrato de `liquidarCorte1`
 * (`HechosCorte1`). Aplica las convenciones del banco que fijan hechos
 * (cotización 0 si no consta; trabajo y alquiler de locales sin rentas
 * irregulares; intereses de cuentas sin vinculación; descendientes sin
 * rentas que conviven; sin descendientes a cargo, el hijo que percibe las
 * anualidades por alimentos no da derecho al mínimo; en Ceuta y Melilla,
 * residencia exacta del ejercicio, trabajo y alquileres allí, cuentas y
 * acciones en la península y pérdidas por siniestro de bienes muebles
 * locales) y nunca aproxima: si un hecho no cabe en el contrato o una fecha
 * imprecisa decide una regla, el caso es inexpresable.
 */

export const SUSTITUCIONES_CORTE1 = {
  MESES_CONVIVENCIA_EN_DIAS:
    "Meses de convivencia con el ascendiente convertidos en días (meses × días del año ÷ 12, redondeado): el contrato mide la convivencia del art. 61.5.ª en días.",
} as const

export const MOTIVOS_INEXPRESABLE_CORTE1 = {
  DEDUCCION_AUTONOMICA_CUANTIFICADA: {
    descripcion:
      "Deducción autonómica ya cuantificada como dato: el Corte 1 liquida la cuota líquida sin deducciones autonómicas.",
    defectos: [],
  },
  INMUEBLE_EN_CEUTA_MELILLA: {
    descripcion:
      "Transmisión de un inmueble por un residente en Ceuta o Melilla: la convención del banco no fija si se obtiene allí (art. 68.4.3.º).",
    defectos: [],
  },
  FECHA_IMPRECISA_DECIDE_REGLA: {
    descripcion:
      "La precisión de las fechas de la transmisión no basta para decidir la antigüedad del art. 46.b (2013-2014) o la ventana de la DA 37.ª.",
    defectos: [],
  },
  VIVIENDA_HABITUAL_NO_CONSTA: {
    descripcion:
      "Transmisión de un inmueble urbano que el enunciado no describe como local: el contrato exige saber si es la vivienda habitual (arts. 33.4.b y 38.1).",
    defectos: [],
  },
  PERCEPTORES_ANUALIDADES_NO_CONSTAN: {
    descripcion:
      "Anualidades por alimentos con descendientes a cargo sin que el enunciado diga cuáles las perciben: el contrato exige saber si el perceptor da derecho al mínimo por descendientes (arts. 64 y 75).",
    defectos: [],
  },
} as const satisfies Record<
  string,
  { readonly descripcion: string; readonly defectos: ReadonlyArray<string> }
>

export type SustitucionCorte1 = keyof typeof SUSTITUCIONES_CORTE1
export type MotivoInexpresableCorte1 = keyof typeof MOTIVOS_INEXPRESABLE_CORTE1

export type AdaptacionCorte1 =
  | {
      readonly _tag: "Expresable"
      readonly hechos: HechosCorte1
      readonly sustituciones: ReadonlyArray<SustitucionCorte1>
    }
  | {
      readonly _tag: "Inexpresable"
      readonly motivos: ReadonlyArray<MotivoInexpresableCorte1>
    }

export const RESIDENCIAS: Readonly<Record<string, Residencia>> = {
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

/** Territorios donde el banco fija residencia efectiva en Ceuta o Melilla. */
const CIUDADES_68_4 = new Set(["Ceuta", "Melilla"])

const discapacidad = (hecho: Discapacidad | null): DiscapacidadFiscal => {
  if (hecho === null || hecho.grado < 33) return sinDiscapacidad
  if (hecho.grado >= 65) return discapacidad65OMas
  return discapacidad33a64({
    necesitaAyudaOMovilidadReducida: hecho.asistencia,
  })
}

const fechaCivil = (texto: string): FechaCivil => {
  const [anio, mes, dia] = texto.split("-").map(Number)
  return { anio: anio!, mes: mes!, dia: dia! }
}

const ultimoDia = (anio: number, mes: number) =>
  mes === 12
    ? 31
    : diasDesdeInicioDelAnio({ anio, mes: mes + 1, dia: 1 }) -
      diasDesdeInicioDelAnio({ anio, mes, dia: 1 })

/**
 * Intervalo de fechas compatible con el enunciado. El banco fija lo que no
 * consta a mitad de periodo (día 15 si solo consta el mes; 1 de julio si
 * solo consta el año); una fecha distinta de ese relleno consta exacta.
 */
const intervalo = (
  fecha: FechaCivil,
  precision: "dia" | "mes" | "anio"
): readonly [FechaCivil, FechaCivil] => {
  if (precision === "mes" && fecha.dia === 15) {
    return [
      { ...fecha, dia: 1 },
      { ...fecha, dia: ultimoDia(fecha.anio, fecha.mes) },
    ]
  }
  if (precision === "anio" && fecha.mes === 7 && fecha.dia === 1) {
    return [
      { anio: fecha.anio, mes: 1, dia: 1 },
      { anio: fecha.anio, mes: 12, dia: 31 },
    ]
  }
  return [fecha, fecha]
}

const masDeUnAnio = (adquisicion: FechaCivil, transmision: FechaCivil) =>
  esAnterior({ ...adquisicion, anio: adquisicion.anio + 1 }, transmision)

const enVentanaDA37 = (adquisicion: FechaCivil) =>
  !esAnterior(adquisicion, { anio: 2012, mes: 5, dia: 12 }) &&
  !esAnterior({ anio: 2012, mes: 12, dia: 31 }, adquisicion)

/** Antigüedad para el contrato, o null si la precisión no decide la regla. */
const antiguedad = (
  t: Transmision,
  ejercicio: number
): AntiguedadTransmision | null => {
  const tenencia: Tenencia = t.tenencia
  switch (tenencia._tag) {
    case "MasDeAnios":
      return tenencia.anios >= 1
        ? { _tag: "MasDeUnAnio" }
        : { _tag: "NoConsta" }
    case "NoConsta":
      return { _tag: "NoConsta" }
    case "Fechas": {
      const adquisicion = fechaCivil(tenencia.adquisicion)
      const transmision = fechaCivil(tenencia.transmision)
      const [adqMin, adqMax] = intervalo(adquisicion, tenencia.precision)
      const [trMin, trMax] = intervalo(transmision, tenencia.precision)
      const decideAntiguedad =
        (ejercicio !== 2013 && ejercicio !== 2014) ||
        masDeUnAnio(adqMin, trMax) === masDeUnAnio(adqMax, trMin)
      const decideDA37 =
        t.elemento !== "inmueble_urbano" ||
        enVentanaDA37(adqMin) === enVentanaDA37(adqMax)
      return decideAntiguedad && decideDA37
        ? { _tag: "Fechas", adquisicion, transmision }
        : null
    }
  }
}

const diasDelAnio = (anio: number) =>
  diasDesdeInicioDelAnio({ anio, mes: 12, dia: 31 })

/**
 * Hijos que perciben las anualidades. Sin descendientes a cargo, el hijo no
 * da derecho al mínimo (convención del banco: sin familiares a cargo salvo
 * dato expreso). Con descendientes, solo el enunciado de custodia compartida
 * del banco dice que el único descendiente es el perceptor; si no, no consta.
 */
const perceptoresAnualidades = (
  caso: CasoContraste
): ReadonlyArray<PerceptorAnualidades> | null => {
  const { descendientes, anualidadesAlimentosDetalle } = caso.hechos
  if (
    anualidadesAlimentosDetalle !== undefined &&
    anualidadesAlimentosDetalle.length > 0
  ) {
    return anualidadesAlimentosDetalle.map((d): PerceptorAnualidades => {
      const periodosAnualidad = d.periodosAnualidad?.map((p) => ({
        desde: p.desde,
        hasta: p.hasta,
        importeCentimos: p.importe,
      }))
      if (d.descendienteIndice !== null) {
        return {
          _tag: "Descendiente",
          indice: d.descendienteIndice,
          obligacionJudicial: d.obligacionJudicial,
          ...(d.periodosConvivencia === undefined
            ? {}
            : { periodosConvivencia: d.periodosConvivencia }),
          ...(periodosAnualidad === undefined ? {} : { periodosAnualidad }),
        }
      }
      return {
        _tag: "SinMinimo",
        obligacionJudicial: d.obligacionJudicial,
        ...(d.importe === undefined ? {} : { importeCentimos: d.importe }),
        ...(periodosAnualidad === undefined ? {} : { periodosAnualidad }),
      }
    })
  }
  if (descendientes.length === 0) return [{ _tag: "SinMinimo" }]
  return descendientes.length === 1 &&
    /custodia compartida e igual derecho al mínimo por hijo/.test(
      caso.hechosTexto
    )
    ? [{ _tag: "Descendiente", indice: 0 }]
    : null
}

export const adaptarCasoCorte1 = (caso: CasoContraste): AdaptacionCorte1 => {
  const { hechos } = caso
  const enCiudad = CIUDADES_68_4.has(caso.territorio)
  const transmisiones = hechos.transmisiones.map(
    (t): TransmisionCorte1 | null => {
      const antig = antiguedad(t, caso.ejercicio)
      if (antig === null) return null
      return {
        naturaleza: t.elemento === "acciones" ? "valores" : "inmuebleUrbano",
        resultadoCentimos: t.resultado,
        antiguedad: antig,
        adquisicionOnerosa: t.adquisicionOnerosa,
        operacionConVinculado: t.vinculada,
        recompraValoresHomogeneos: t.recompra,
        reinversionRentaVitalicia: t.reinversionRentaVitalicia !== null,
        // Solo llega aquí un inmueble que el enunciado describe como local.
        viviendaHabitual: false,
        // Convención: cuentas y acciones depositadas en la península.
        obtenidaEnCeutaMelilla: false,
      }
    }
  )
  const perceptores =
    hechos.anualidadesAlimentosHijos > 0 ? perceptoresAnualidades(caso) : []
  const viviendaNoConsta =
    hechos.transmisiones.some((t) => t.elemento === "inmueble_urbano") &&
    !/\blocal\b/i.test(caso.hechosTexto)
  const motivos: Array<MotivoInexpresableCorte1> = [
    ...(enCiudad &&
    hechos.transmisiones.some((t) => t.elemento === "inmueble_urbano")
      ? (["INMUEBLE_EN_CEUTA_MELILLA"] as const)
      : []),
    ...(transmisiones.some((t) => t === null)
      ? (["FECHA_IMPRECISA_DECIDE_REGLA"] as const)
      : []),
    ...(viviendaNoConsta ? (["VIVIENDA_HABITUAL_NO_CONSTA"] as const) : []),
    ...(perceptores === null
      ? (["PERCEPTORES_ANUALIDADES_NO_CONSTAN"] as const)
      : []),
  ]
  if (motivos.length > 0 || perceptores === null) {
    return { _tag: "Inexpresable", motivos }
  }

  const ejercicio = caso.ejercicio as AnioFiscal
  const alquiler = hechos.alquilerLocal
  return {
    _tag: "Expresable",
    sustituciones: hechos.ascendientes.some((a) => a.mesesConvivencia < 12)
      ? ["MESES_CONVIVENCIA_EN_DIAS"]
      : [],
    hechos: {
      ejercicio,
      residencia: RESIDENCIAS[caso.territorio]!,
      devengo: DEVENGO_ORDINARIO,
      contribuyente: {
        edad: hechos.edad,
        discapacidad: discapacidad(hechos.discapacidadContribuyente),
      },
      trabajo:
        hechos.trabajo === null
          ? null
          : {
              rendimientoIntegroCentimos: hechos.trabajo.integro,
              gastos: {
                cotizacionesSeguridadSocialCentimos:
                  hechos.trabajo.cotizacionesTrabajador,
                derechosPasivosCentimos: 0,
                colegiosHuerfanosCentimos: 0,
                // Ausente = 0 (modelo.ts); el motor aplica el límite del colegio.
                cuotasSindicalesCentimos: hechos.trabajo.cuotasSindicales ?? 0,
                colegioProfesionalObligatorioCentimos:
                  hechos.trabajo.cuotasColegioProfesionalObligatorio ?? 0,
                defensaJuridicaCentimos: hechos.trabajo.gastosDefensaJuridica,
              },
              movilidadGeografica: sinMovilidad,
              discapacidadTrabajadorActivo: discapacidad(
                hechos.discapacidadContribuyente
              ),
              atribucionIncrementos: todoElTrabajo,
              prolongacionActividadLaboral:
                hechos.trabajo.prolongacionLaboralTras65,
              // Convención: trabajo dependiente con un único íntegro ordinario.
              irregularConReduccionCentimos: 0,
              obtenidoEnCeutaMelilla: enCiudad,
            },
      capitalInmobiliario:
        alquiler === null
          ? []
          : [
              alquiler._tag === "Neto"
                ? {
                    _tag: "Neto",
                    rendimientoNetoCentimos: alquiler.neto,
                    irregularConReduccionCentimos: 0,
                    obtenidoEnCeutaMelilla: enCiudad,
                  }
                : {
                    _tag: "IngresosYGastos",
                    ingresosIntegrosCentimos: alquiler.ingresos,
                    gastosDeduciblesCentimos: alquiler.gastos,
                    irregularConReduccionCentimos: 0,
                    obtenidoEnCeutaMelilla: enCiudad,
                  },
            ],
      capitalMobiliario:
        hechos.interesesCapitalMobiliario > 0
          ? [
              {
                rendimientoIntegroCentimos: hechos.interesesCapitalMobiliario,
                gastosDeduciblesCentimos: 0,
                // Convención: intereses de cuentas en entidades financieras.
                origen: { _tag: "CesionCapitales", entidadVinculada: false },
                obtenidoEnCeutaMelilla: false,
              },
            ]
          : [],
      transmisiones: transmisiones.filter((t) => t !== null),
      gananciasNoTransmision:
        hechos.perdidasNoTransmision > 0
          ? [
              {
                resultadoCentimos: -hechos.perdidasNoTransmision,
                // Convención: el siniestro afecta a bienes muebles locales.
                obtenidaEnCeutaMelilla: enCiudad,
              },
            ]
          : [],
      saldosPendientesGananciasAhorro:
        hechos.saldosPendientesPerdidasAhorro.map((s) => ({
          ejercicioOrigen: s.ejercicioOrigen,
          importeCentimos: s.importe,
        })),
      descendientes: hechos.descendientes.map((d) => ({
        edad: d.edad,
        discapacidad: sinDiscapacidad,
        rentasAnualesExcluidasExentasCentimos: 0,
        // Convención explícita del banco normativo (casos.json): descendientes sin rentas.
        rentasBrutasAnualesCentimos: 0,
        presentaDeclaracionConRentasSuperioresA1800: false,
        titulares: hechos.titularesMinimoDescendientes,
        convive: true,
        ...(d.periodosConvivencia === undefined
          ? {}
          : { periodosConvivencia: d.periodosConvivencia }),
        fallecidoEnElEjercicio: d.fallecimiento !== null,
        adopcionOAcogimiento: d.adopcion,
        fechaNacimiento: null,
      })),
      ascendientes: hechos.ascendientes.map((a) => ({
        edad: a.edad,
        discapacidad: discapacidad(a.discapacidad),
        rentasAnualesExcluidasExentasCentimos: 0,
        rentasBrutasAnualesCentimos: 0,
        presentaDeclaracionConRentasSuperioresA1800: false,
        titulares: 1,
        diasConvivencia:
          a.mesesConvivencia >= 12
            ? diasDelAnio(ejercicio)
            : Math.round((a.mesesConvivencia * diasDelAnio(ejercicio)) / 12),
        fallecimiento: null,
      })),
      aportacionesPrevisionSocialCentimos: hechos.aportacionesPlanPensiones,
      anualidadesAlimentosHijos:
        hechos.anualidadesAlimentosHijos > 0
          ? {
              importeCentimos: hechos.anualidadesAlimentosHijos,
              perceptores,
            }
          : null,
      ceutaMelilla: enCiudad ? { _tag: "Residente" } : null,
      ...(hechos.deduccionAutonomicaCuantificada > 0
        ? {
            deduccionesEstatales: {
              ajenas: {
                articulo68EstatalCentimos: 0,
                articulo68AutonomicaCentimos: 0,
                autonomicasCentimos: hechos.deduccionAutonomicaCuantificada,
              },
            },
          }
        : {}),
    },
  }
}
