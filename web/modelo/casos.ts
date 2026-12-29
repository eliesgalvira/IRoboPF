/**
 * Los casos del menú. Cada uno es una entrada del motor con hechos
 * declarados: los de sindicato, dos empleos y arquitecto técnico son los que
 * fijan las pruebas de la hoja, con sus cifras.
 */
import Decimal from "decimal.js"
import { Effect, Exit } from "effect"

import { parsearEntradaLiquidacionJson } from "@/cli/formato-entrada"
import { PROFESIONAL_SUJETA_IVA } from "@/lib/dominio/irpf/autonomos/perfiles-actividad"
import {
  discapacidad33a64,
  sinDiscapacidad,
} from "@/lib/dominio/irpf/caso-fiscal-anual"
import type { HechosCorte1 } from "@/lib/dominio/irpf/liquidar-corte1"
import type {
  HechosCorte2,
  TrimestreCorte2,
} from "@/lib/dominio/irpf/liquidar-corte2"
import {
  conMovilidad,
  sinMovilidad,
  todoElTrabajo,
} from "@/lib/dominio/irpf/trabajo/rendimiento-trabajo"
import { DEVENGO_ORDINARIO } from "@/lib/dominio/irpf/trabajo/traza-normativa"

import {
  ACTIVIDAD_INICIAL,
  type Caso,
  type IdCaso,
  alternarDespliegue,
  casoCargado,
  conNumeroDeHijos,
  hijo,
} from "./caso"
import { type MotivoNoLiquidada, motivoDeFallo } from "./motor"

const SIN_GASTOS = {
  cotizacionesSeguridadSocialCentimos: 0,
  derechosPasivosCentimos: 0,
  colegiosHuerfanosCentimos: 0,
  cuotasSindicalesCentimos: 0,
  colegioProfesionalObligatorioCentimos: 0,
  defensaJuridicaCentimos: 0,
}

const SIN_OTRAS_RENTAS = {
  capitalInmobiliario: [],
  capitalMobiliario: [],
  transmisiones: [],
  gananciasNoTransmision: [],
  saldosPendientesGananciasAhorro: [],
  descendientes: [],
  ascendientes: [],
  anualidadesAlimentosHijos: null,
  ceutaMelilla: null,
} as const

/** Sueldo de 28.000 € en Madrid. Cotización y retenciones nacen precargadas. */
const HECHOS_SUELDO: HechosCorte1 = {
  ejercicio: 2025,
  residencia: "madrid",
  devengo: DEVENGO_ORDINARIO,
  contribuyente: { edad: 40, discapacidad: sinDiscapacidad },
  trabajo: {
    rendimientoIntegroCentimos: 2_800_000,
    gastos: SIN_GASTOS,
    movilidadGeografica: sinMovilidad,
    discapacidadTrabajadorActivo: sinDiscapacidad,
    atribucionIncrementos: todoElTrabajo,
    prolongacionActividadLaboral: false,
    irregularConReduccionCentimos: 0,
    obtenidoEnCeutaMelilla: false,
  },
  ...SIN_OTRAS_RENTAS,
  aportacionesPrevisionSocialCentimos: 0,
}

/** Trabajador de 32.000 € en Castilla-La Mancha con 1.000 € a planes de pensiones. */
const HECHOS_N024: HechosCorte1 = {
  ...HECHOS_SUELDO,
  residencia: "castilla-la-mancha",
  trabajo: { ...HECHOS_SUELDO.trabajo!, rendimientoIntegroCentimos: 3_200_000 },
  aportacionesPrevisionSocialCentimos: 100_000,
}

const caso = (id: IdCaso, hechos: HechosCorte1, precargas: boolean): Caso =>
  casoCargado(
    id,
    { declaracion: { _tag: "General", hechos, pagosACuenta: [] } },
    precargas
  )

const sueldo = (): Caso => caso("sueldo", HECHOS_SUELDO, true)

/** Los cinco despliegues a la vez sobre un sueldo de 31.500 €. */
const familia = (): Caso => {
  const base = caso(
    "familia",
    {
      ...HECHOS_SUELDO,
      trabajo: {
        ...HECHOS_SUELDO.trabajo!,
        rendimientoIntegroCentimos: 3_150_000,
      },
    },
    true
  )
  const conHijos = conNumeroDeHijos(base, 2)
  const conTodo = (["alquiler", "ahorro", "plan"] as const).reduce(
    alternarDespliegue,
    conHijos
  )
  return { ...conTodo, actividad: ACTIVIDAD_INICIAL }
}

/**
 * Familia de Madrid con 31.500 € de sueldo, dos hijos de 7 y 2 años, 240 € de
 * cuotas sindicales y 1.500 € aportados a un plan de pensiones. Cotización y
 * retenciones son las del certificado de la empresa. Es el caso de la
 * declaración de ejemplo de Auditar.
 */
export const HECHOS_PLAN: HechosCorte1 = {
  ...HECHOS_SUELDO,
  trabajo: {
    ...HECHOS_SUELDO.trabajo!,
    rendimientoIntegroCentimos: 3_150_000,
    gastos: {
      ...SIN_GASTOS,
      cotizacionesSeguridadSocialCentimos: 204_120,
      cuotasSindicalesCentimos: 24_000,
    },
  },
  descendientes: [
    {
      ...hijo(7, 2025, 0),
      titulares: 1,
      fechaNacimiento: { anio: 2018, mes: 5, dia: 10 },
    },
    {
      ...hijo(2, 2025, 1),
      titulares: 1,
      fechaNacimiento: { anio: 2023, mes: 5, dia: 10 },
    },
  ],
  aportacionesPrevisionSocialCentimos: 150_000,
}

const plan = (): Caso =>
  casoCargado(
    "plan",
    {
      declaracion: {
        _tag: "General",
        hechos: HECHOS_PLAN,
        pagosACuenta: [
          {
            clase: "rendimientos_trabajo",
            importe: new Decimal("5200"),
            origen: "certificado",
          },
        ],
      },
    },
    false
  )

/** 100 € de cuotas sindicales: gastos del trabajo de 2.100 €. */
const sindical = (): Caso =>
  caso(
    "sindical",
    {
      ...HECHOS_N024,
      trabajo: {
        ...HECHOS_N024.trabajo!,
        gastos: { ...SIN_GASTOS, cuotasSindicalesCentimos: 10_000 },
      },
    },
    false
  )

/** Dos empleos: la movilidad la genera uno y la discapacidad el otro (art. 11.2 RIRPF). */
const dosEmpleos = (): Caso =>
  caso(
    "dos-empleos",
    {
      ...HECHOS_N024,
      contribuyente: {
        ...HECHOS_N024.contribuyente,
        discapacidad: discapacidad33a64(),
      },
      trabajo: {
        ...HECHOS_N024.trabajo!,
        movilidadGeografica: conMovilidad,
        discapacidadTrabajadorActivo: discapacidad33a64(),
        atribucionIncrementos: {
          _tag: "PorTrabajo",
          trabajos: [
            {
              rendimientoPrevioCentimos: 10_000,
              generaMovilidad: true,
              generaDiscapacidad: false,
            },
            {
              rendimientoPrevioCentimos: 350_000,
              generaMovilidad: false,
              generaDiscapacidad: true,
            },
          ],
        },
      },
    },
    false
  )

const d = (valor: Decimal.Value) => new Decimal(valor)

const trimestreArquitectoTecnico = (numero: 1 | 2 | 3 | 4): TrimestreCorte2 => {
  const fraccion = d(numero).div(4)
  return {
    rendimiento: {
      ingresos: fraccion.mul(46_000),
      gastos: [
        {
          concepto: "alquiler del estudio",
          base: fraccion.mul(8712),
          cuotaIva: d(0),
        },
        {
          concepto: "material de oficina",
          base: fraccion.mul(1452),
          cuotaIva: d(0),
        },
        {
          concepto: "seguro de responsabilidad civil",
          base: fraccion.mul(300),
          cuotaIva: d(0),
        },
        {
          concepto: "colegio profesional",
          base: fraccion.mul(240),
          cuotaIva: d(0),
        },
        {
          concepto: "gestoría",
          base: fraccion.mul(726),
          cuotaIva: d(0),
        },
      ],
      cuotasSeguridadSocial: d("345.40").mul(3 * numero),
      primasSeguroEnfermedad: [
        { asegurado: "titular", prima: fraccion.mul(600), discapacidad: false },
      ],
      suministrosVivienda: null,
      manutencion: [],
      amortizaciones: [],
    },
    rendimientoIrregularAcumulado: d(0),
    retencionesAcumuladas: fraccion.mul(12_000).mul("0.15"),
    ingresosConRetencionAcumulados: fraccion.mul(12_000),
  }
}

/** Arquitecto técnico en Madrid en estimación directa simplificada, con su modelo 130. */
const arquitectoTecnico = (): Caso => {
  const { cuotasSeguridadSocial, ...datos } =
    trimestreArquitectoTecnico(4).rendimiento
  const hechos: HechosCorte2 = {
    ...HECHOS_SUELDO,
    contribuyente: { edad: 45, discapacidad: sinDiscapacidad },
    trabajo: null,
    actividad: {
      perfil: PROFESIONAL_SUJETA_IVA,
      metodo: "directa-simplificada",
      enAtribucionRentas: false,
      obtenidaEnCeutaMelilla: false,
      datos: { ...datos, optaReduccionArt32_2: false },
      reta: { cuotasPagadas: cuotasSeguridadSocial, basesProvisionales: null },
      reducciones: {
        rendimientoIrregular: d(0),
        irregularObtenidoDeFormaHabitual: false,
        hechosDependiente: {
          clienteUnicoOTrade: false,
          obligacionesFormales: true,
        },
        inicioActividad: null,
      },
      modelo130: {
        trimestres: [
          trimestreArquitectoTecnico(1),
          trimestreArquitectoTecnico(2),
          trimestreArquitectoTecnico(3),
          trimestreArquitectoTecnico(4),
        ],
        referenciaDispensa: {
          _tag: "EjercicioAnterior",
          ingresos: d(42_000),
          ingresosConRetencion: d(12_000),
        },
        rendimientoEjercicioAnterior: { _tag: "Conocido", importe: d(24_000) },
      },
    },
    pagosACuenta: {
      retencionesTrabajoCentimos: 0,
      otrasRetencionesCentimos: 0,
    },
  }
  return casoCargado(
    "arquitecto-tecnico",
    { declaracion: { _tag: "ConActividad", hechos } },
    false
  )
}

export const CASOS: ReadonlyArray<{
  readonly id: Exclude<IdCaso, "json">
  readonly crear: () => Caso
}> = [
  { id: "sueldo", crear: sueldo },
  { id: "familia", crear: familia },
  { id: "plan", crear: plan },
  { id: "arquitecto-tecnico", crear: arquitectoTecnico },
  { id: "sindical", crear: sindical },
  { id: "dos-empleos", crear: dosEmpleos },
]

export const casoInicial = (id: Exclude<IdCaso, "json">): Caso =>
  (CASOS.find((c) => c.id === id) ?? CASOS[0]!).crear()

/**
 * Un caso en el mismo JSON que acepta `irobopf liquidar`, leído en el
 * navegador. Sus cifras son las del fichero: nada se precarga.
 */
export const casoDesdeJson = (
  texto: string
):
  | { readonly _tag: "Leido"; readonly caso: Caso }
  | { readonly _tag: "NoLeido"; readonly motivo: MotivoNoLiquidada } => {
  const salida = Effect.runSyncExit(parsearEntradaLiquidacionJson(texto))
  if (Exit.isFailure(salida))
    return { _tag: "NoLeido", motivo: motivoDeFallo(salida.cause) }
  return {
    _tag: "Leido",
    caso: casoCargado("json", salida.value, false),
  }
}
