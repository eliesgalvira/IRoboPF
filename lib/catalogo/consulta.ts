// Consulta del catálogo (módulo Normativa aplicable): por residencia,
// gravamen, componente y devengo devuelve la regla aplicable con su
// procedencia, las ramas que dependen de una magnitud aún por calcular o la
// lectura pendiente de adjudicación. Nunca recurre a otro ejercicio ni a otra
// residencia: sin aplicación declarada, falla en cerrado.
import {
  aplicaEnDevengo,
  type CatalogoCompilado,
  claveIndice,
  type CondicionDeMagnitud,
  condicionesDeMagnitud,
  ejercicioDe,
  fechasCriticas,
} from "./compilar"
import {
  type Aplicacion,
  type Componente,
  componentes,
  type DecimalCanonico,
  type Edicion,
  type Evidencia,
  type FechaCivil,
  type Gravamen,
  type Magnitud,
  type Regla,
  type Residencia,
  residencias,
} from "./esquema"

export interface Consulta {
  readonly residencia: Residencia
  readonly gravamen: Gravamen
  readonly componente: Componente
  // Fecha civil de devengo: 31 de diciembre o, si fallece el contribuyente,
  // la fecha del fallecimiento. El ejercicio es su año.
  readonly devengo: FechaCivil
}

export type Cierre =
  | { readonly _tag: "Cerrado" }
  | { readonly _tag: "ProvisionalAlCorte"; readonly corte: FechaCivil }

export interface Procedencia {
  readonly evidencia: Evidencia
  readonly edicion: Edicion
}

export interface ReglaAplicada {
  readonly aplicacion: Aplicacion
  readonly regla: Regla
  // Evidencias de la regla, de sus segmentos y de la aplicación, con la
  // edición conservada de la que se leyó cada una.
  readonly procedencia: ReadonlyArray<Procedencia>
}

export type Rama =
  | { readonly _tag: "Aplicable"; readonly regla: ReglaAplicada }
  | {
      // Lectura registrada sin adjudicación aprobada: ningún importe
      // declarable puede depender de ella.
      readonly _tag: "Pendiente"
      readonly lectura: ReglaAplicada
    }

// Las adiciones (complemento de la DA 35.ª en 2012–2014) se discriminan por
// adjudicación igual que la base: una adición pendiente o controvertida es una
// rama `Pendiente` y ningún importe declarable puede sumarla ni omitirla.
export type Resolucion =
  | {
      readonly _tag: "Determinada"
      readonly rama: Rama
      readonly adiciones: ReadonlyArray<Rama>
      readonly cierre: Cierre
    }
  | {
      // La rama depende de una magnitud que calcula la liquidación. El
      // catálogo devuelve ambas; la liquidación evalúa la condición.
      readonly _tag: "Condicionada"
      readonly magnitud: Magnitud
      readonly limite: DecimalCanonico
      readonly hasta: Rama
      readonly superiorA: Rama
      readonly adiciones: ReadonlyArray<Rama>
      readonly cierre: Cierre
    }

export type ResultadoConsulta =
  | { readonly _tag: "Resuelta"; readonly resolucion: Resolucion }
  | { readonly _tag: "SinCobertura"; readonly consulta: Consulta }

export const cierreDe = (
  catalogo: CatalogoCompilado,
  ejercicio: number
): Cierre =>
  `${ejercicio}-12-31` > catalogo.corte
    ? { _tag: "ProvisionalAlCorte", corte: catalogo.corte }
    : { _tag: "Cerrado" }

const procedenciaDe = (
  catalogo: CatalogoCompilado,
  aplicacion: Aplicacion,
  regla: Regla
): ReadonlyArray<Procedencia> => {
  const ids = new Set([
    ...regla.evidencias,
    ...(regla._tag === "Escala"
      ? regla.segmentos.map((segmento) => segmento.evidencia)
      : []),
    ...aplicacion.evidencias,
  ])
  // El compilador garantiza que toda referencia existe.
  return [...ids].map((id) => {
    const evidencia = catalogo.evidencias.get(id) as Evidencia
    return {
      evidencia,
      edicion: catalogo.ediciones.get(evidencia.documentoSha256) as Edicion,
    }
  })
}

const aplicada = (
  catalogo: CatalogoCompilado,
  aplicacion: Aplicacion
): ReglaAplicada => {
  const regla = catalogo.reglas.get(aplicacion.regla) as Regla
  return {
    aplicacion,
    regla,
    procedencia: procedenciaDe(catalogo, aplicacion, regla),
  }
}

const rama = (catalogo: CatalogoCompilado, aplicacion: Aplicacion): Rama =>
  aplicacion.adjudicacion.estado === "aprobada"
    ? { _tag: "Aplicable", regla: aplicada(catalogo, aplicacion) }
    : { _tag: "Pendiente", lectura: aplicada(catalogo, aplicacion) }

export const consultar = (
  catalogo: CatalogoCompilado,
  consulta: Consulta
): ResultadoConsulta => {
  const ejercicio = ejercicioDe(consulta.devengo)
  const vigentes = (
    catalogo.indice.get(
      claveIndice(
        consulta.componente,
        consulta.gravamen,
        consulta.residencia,
        ejercicio
      )
    ) ?? []
  ).filter((aplicacion) => aplicaEnDevengo(aplicacion, consulta.devengo))
  const bases = vigentes.filter((a) => a.funcion === "base")
  const adiciones = vigentes
    .filter((a) => a.funcion === "adicion")
    .map((a) => rama(catalogo, a))
  const cierre = cierreDe(catalogo, ejercicio)

  // El compilador garantiza una base sin condiciones de magnitud o dos que
  // parten la misma magnitud por el mismo límite.
  const [primera, segunda] = bases
  if (primera === undefined) {
    return { _tag: "SinCobertura", consulta }
  }
  if (segunda === undefined) {
    return {
      _tag: "Resuelta",
      resolucion: {
        _tag: "Determinada",
        rama: rama(catalogo, primera),
        adiciones,
        cierre,
      },
    }
  }
  const condicion = condicionesDeMagnitud(primera)[0] as CondicionDeMagnitud
  const [hasta, superiorA] =
    condicion._tag === "MagnitudHasta" ? [primera, segunda] : [segunda, primera]
  return {
    _tag: "Resuelta",
    resolucion: {
      _tag: "Condicionada",
      magnitud: condicion.magnitud,
      limite: condicion.limite,
      hasta: rama(catalogo, hasta),
      superiorA: rama(catalogo, superiorA),
      adiciones,
      cierre,
    },
  }
}

// ---------------------------------------------------------------------------
// Cobertura: una celda es la parte estatal de un ejercicio o la autonómica de
// una residencia en un ejercicio (18 × 15 = 270 entre 2012 y 2026).

export type Jurisdiccion = "estado" | Residencia

export type PendienteLocalizado =
  | {
      readonly _tag: "SinAplicacion"
      readonly componente: Componente
      readonly residencia: Residencia
      readonly devengo: FechaCivil
    }
  | {
      readonly _tag: "AnclajeIndeterminado"
      readonly componente: Componente
      readonly regla: string
      readonly segmento: number
      readonly literal: string
      readonly motivo: string
    }
  | {
      readonly _tag: "AdjudicacionPendiente"
      readonly componente: Componente
      readonly aplicacion: string
      readonly fundamento: string
    }

export interface CeldaCobertura {
  readonly jurisdiccion: Jurisdiccion
  readonly ejercicio: number
  // Completa si al devengo ordinario (31 de diciembre) todos los componentes,
  // con sus adiciones, resuelven sin anclajes indeterminados ni lecturas
  // pendientes.
  readonly devengoOrdinario: "completa" | "incompleta"
  readonly cierre: Cierre
  // Pendientes de cualquier devengo del ejercicio, incluidos los anticipados
  // por fallecimiento.
  readonly pendientes: ReadonlyArray<PendienteLocalizado>
}

export interface CoberturaCatalogo {
  readonly celdas: ReadonlyArray<CeldaCobertura>
  readonly resumen: {
    readonly celdas: number
    readonly completasAlDevengoOrdinario: number
    readonly incompletasAlDevengoOrdinario: number
    readonly provisionales: number
    readonly pendientesLocalizados: number
  }
}

// Ramas de la base y de cada adición: todas cuentan para la cobertura.
const ramasDe = (resolucion: Resolucion): ReadonlyArray<Rama> => [
  ...(resolucion._tag === "Determinada"
    ? [resolucion.rama]
    : [resolucion.hasta, resolucion.superiorA]),
  ...resolucion.adiciones,
]

const pendientesDeRama = (
  componente: Componente,
  rama: Rama
): ReadonlyArray<PendienteLocalizado> => {
  if (rama._tag === "Pendiente") {
    return [
      {
        _tag: "AdjudicacionPendiente",
        componente,
        aplicacion: rama.lectura.aplicacion.id,
        fundamento: rama.lectura.aplicacion.adjudicacion.fundamento,
      },
    ]
  }
  const regla = rama.regla.regla
  if (regla._tag !== "Escala") {
    return []
  }
  return regla.segmentos.flatMap((segmento, indice) =>
    segmento.anclaje._tag === "Indeterminado"
      ? [
          {
            _tag: "AnclajeIndeterminado" as const,
            componente,
            regla: regla.id,
            segmento: indice + 1,
            literal: segmento.anclaje.literal,
            motivo: segmento.anclaje.motivo,
          },
        ]
      : []
  )
}

const pendientesDeConsulta = (
  catalogo: CatalogoCompilado,
  consulta: Consulta
): ReadonlyArray<PendienteLocalizado> => {
  const resultado = consultar(catalogo, consulta)
  if (resultado._tag === "SinCobertura") {
    return [
      {
        _tag: "SinAplicacion",
        componente: consulta.componente,
        residencia: consulta.residencia,
        devengo: consulta.devengo,
      },
    ]
  }
  return ramasDe(resultado.resolucion).flatMap((r) =>
    pendientesDeRama(consulta.componente, r)
  )
}

const celda = (
  catalogo: CatalogoCompilado,
  jurisdiccion: Jurisdiccion,
  ejercicio: number
): CeldaCobertura => {
  const gravamen: Gravamen =
    jurisdiccion === "estado" ? "estatal" : "autonomico"
  // La parte estatal debe resolver igual para cualquier residencia.
  const residenciasCelda: ReadonlyArray<Residencia> =
    jurisdiccion === "estado" ? residencias : [jurisdiccion]
  const ordinario = `${ejercicio}-12-31` as FechaCivil

  // El trabajo (arts. 19 y 20 LIRPF) es competencia exclusivamente estatal
  // (Ley 22/2009, art. 46); las celdas autonómicas solo cubren tarifas y mínimos.
  const componentesCelda =
    gravamen === "estatal"
      ? componentes
      : componentes.filter((c) => c !== "trabajo")
  const consultas = residenciasCelda.flatMap((residencia) =>
    componentesCelda.map((componente) => ({ residencia, gravamen, componente }))
  )
  const delOrdinario = consultas.flatMap((c) =>
    pendientesDeConsulta(catalogo, { ...c, devengo: ordinario })
  )
  const deOtrosDevengos = consultas.flatMap((c) => {
    const entradas =
      catalogo.indice.get(
        claveIndice(c.componente, c.gravamen, c.residencia, ejercicio)
      ) ?? []
    return fechasCriticas(entradas, ejercicio).flatMap((devengo) =>
      pendientesDeConsulta(catalogo, { ...c, devengo })
    )
  })

  const unicos = new Map(
    [...delOrdinario, ...deOtrosDevengos].map((p) => [JSON.stringify(p), p])
  )
  return {
    jurisdiccion,
    ejercicio,
    devengoOrdinario: delOrdinario.length === 0 ? "completa" : "incompleta",
    cierre: cierreDe(catalogo, ejercicio),
    pendientes: [...unicos.values()],
  }
}

export const coberturaDe = (catalogo: CatalogoCompilado): CoberturaCatalogo => {
  const jurisdicciones: ReadonlyArray<Jurisdiccion> = ["estado", ...residencias]
  const celdas = catalogo.ejercicios.flatMap((ejercicio) =>
    jurisdicciones.map((jurisdiccion) =>
      celda(catalogo, jurisdiccion, ejercicio)
    )
  )
  return {
    celdas,
    resumen: {
      celdas: celdas.length,
      completasAlDevengoOrdinario: celdas.filter(
        (c) => c.devengoOrdinario === "completa"
      ).length,
      incompletasAlDevengoOrdinario: celdas.filter(
        (c) => c.devengoOrdinario === "incompleta"
      ).length,
      provisionales: celdas.filter(
        (c) => c.cierre._tag === "ProvisionalAlCorte"
      ).length,
      pendientesLocalizados: celdas.reduce(
        (total, c) => total + c.pendientes.length,
        0
      ),
    },
  }
}
