/**
 * Evaluador de las deducciones autonómicas de 2025 en aritmética exacta (`BigInt`).
 *
 * - Solo opera para 2025: nunca extrapola sus reglas a otros ejercicios.
 * - Una ficha se calcula con la regla de su comunidad o, si no la tiene, con el importe fijo o el
 *   porcentaje que el catálogo ya da estructurado.
 * - Cualquier ficha admite el importe declarado con su acreditación, y es la única vía de las que
 *   no tienen regla; sin ella se rechaza.
 * - El total no pasa de la cuota íntegra autonómica (art. 77.2 LIRPF).
 */
import { Result, Schema } from "effect"

import type { Residencia } from "../../../catalogo/esquema"
import {
  DEDUCCIONES_AUTONOMICAS_2025_POR_COMUNIDAD,
  type CategoriaDeduccionAutonomica,
  type FichaDeduccionAutonomica,
} from "../../normativa/datos/deducciones-autonomicas-2025"
import type { Comunidad2025, Incompatibilidad2025 } from "./comunidad"
import { type Cuantia, eur, eurosBigInt } from "./cuantia"
import {
  type CifrasLiquidacion,
  DECLARA_EL_IMPORTE,
  Hechos,
  Interrupcion,
  type Regla2025,
} from "./hechos"
import { conLecturas } from "./lecturas"
import { andalucia } from "./reglas/andalucia"
import { aragon } from "./reglas/aragon"
import { asturias } from "./reglas/asturias"
import { canarias } from "./reglas/canarias"
import { cantabria } from "./reglas/cantabria"
import { castillaLaMancha } from "./reglas/castilla-la-mancha"
import { castillaYLeon } from "./reglas/castilla-y-leon"
import { catalunya } from "./reglas/catalunya"
import { comunitatValenciana } from "./reglas/comunitat-valenciana"
import { extremadura } from "./reglas/extremadura"
import { galicia } from "./reglas/galicia"
import { illesBalears } from "./reglas/illes-balears"
import { laRioja } from "./reglas/la-rioja"
import { madrid } from "./reglas/madrid"
import { murcia } from "./reglas/murcia"
import {
  type DeduccionAutonomica2025Aplicada,
  EntradaDeduccionesAutonomicas2025,
  type ModoEvaluacion2025,
  type ResultadoDeduccionesAutonomicas2025,
  type Solicitud,
} from "./solicitud"

export const COMUNIDADES: ReadonlyArray<Comunidad2025> = [
  andalucia,
  aragon,
  asturias,
  illesBalears,
  canarias,
  cantabria,
  castillaLaMancha,
  castillaYLeon,
  catalunya,
  extremadura,
  galicia,
  madrid,
  murcia,
  laRioja,
  comunitatValenciana,
]

interface FichaEvaluable {
  readonly territorio: Residencia
  readonly ficha: FichaDeduccionAutonomica
  /** Sin regla, la ficha solo admite el importe declarado. */
  readonly regla: Regla2025 | undefined
}

const REGLAS = new Map(
  COMUNIDADES.flatMap(({ reglas }) => Object.entries(reglas))
)

const FICHAS: ReadonlyMap<string, FichaEvaluable> = new Map(
  Object.entries(DEDUCCIONES_AUTONOMICAS_2025_POR_COMUNIDAD).flatMap(
    ([territorio, fichas]) =>
      fichas.map((ficha) => [
        ficha.codigo,
        {
          territorio: territorio as Residencia,
          ficha,
          regla:
            REGLAS.get(ficha.codigo) ??
            (ficha.cuantia.tipo === "mixta"
              ? undefined
              : (h: Hechos) => h.catalogo()),
        },
      ])
  )
)

const INCOMPATIBILIDADES: ReadonlyArray<Incompatibilidad2025> =
  COMUNIDADES.flatMap(({ incompatibles }) => incompatibles ?? [])

const rechazar = (motivo: Interrupcion["motivo"], detalle: string): never => {
  throw new Interrupcion(motivo, detalle)
}

type Entrada = typeof EntradaDeduccionesAutonomicas2025.Type

/** La entrada decodificada, con lo que no depende de una sola ficha ya comprobado. */
const comprobar = (cruda: EntradaDeduccionesAutonomicas2025): Entrada => {
  if (cruda.ejercicio !== 2025)
    rechazar(
      "EjercicioFueraDeVigencia2025",
      `El catálogo de deducciones autonómicas 2025 solo rige en 2025 y nunca se extrapola al ejercicio ${String(cruda.ejercicio)}.`
    )
  const decodificada = Schema.decodeUnknownResult(
    EntradaDeduccionesAutonomicas2025
  )(cruda, { onExcessProperty: "error" })
  if (Result.isFailure(decodificada))
    return rechazar(
      "ParametrosInvalidos",
      `Datos no válidos en las deducciones autonómicas de 2025: ${String(decodificada.failure)}`
    )
  const entrada = decodificada.success

  const solicitudes = new Map<string, Solicitud>()
  for (const s of entrada.solicitudes) {
    if (solicitudes.has(s.codigo))
      rechazar(
        "CodigoDuplicado",
        `La deducción autonómica '${s.codigo}' aparece duplicada en la misma liquidación.`
      )
    solicitudes.set(s.codigo, s)
    const territorio = FICHAS.get(s.codigo)?.territorio
    if (territorio === undefined)
      rechazar(
        "CodigoDesconocido",
        `Código de deducción autonómica 2025 desconocido: '${s.codigo}'.`
      )
    if (territorio !== entrada.residencia)
      rechazar(
        "TerritorioIncompatible",
        `La deducción '${s.codigo}' pertenece a '${territorio}', no a la residencia '${entrada.residencia}'.`
      )
  }

  const presente = new Set([
    ...solicitudes.keys(),
    ...(entrada.deduccionesEstatales ?? []),
  ])
  for (const { fichas, con, motivo, mismoHecho } of INCOMPATIBILIDADES) {
    const presentes = fichas.flatMap((c) => solicitudes.get(c) ?? [])
    const chocan =
      con === undefined
        ? presentes.length > 1
        : presentes.length > 0 && con.some((c) => presente.has(c))
    if (!chocan) continue
    if (mismoHecho === undefined) rechazar("IncompatibilidadMutua", motivo)
    const dudosas = presentes.filter(
      (s) => s.importeAcreditadoCentimos === undefined && mismoHecho?.(s)
    )
    if (dudosas.length > 0)
      rechazar(
        "RequiereAcreditacionManual2025",
        `${motivo} La solicitud no dice si es el mismo caso: declara el importe de ${dudosas.map((s) => `'${s.codigo}'`).join(" y ")} ${DECLARA_EL_IMPORTE}.`
      )
  }
  return entrada
}

/** Las cifras de la liquidación en `bigint`; las tres primeras son obligatorias. */
const cifrasDe = (
  e: Entrada,
  derechoSalvo: CifrasLiquidacion["derechoSalvo"]
): CifrasLiquidacion => ({
  biGeneral: e.baseImponibleGeneralCentimos,
  biAhorro: e.baseImponibleAhorroCentimos,
  cuotaIntegra: e.cuotaIntegraAutonomicaCentimos,
  cuotaIntegraEstatal: e.cuotaIntegraEstatalCentimos ?? null,
  cuotaGeneralEstatal: e.cuotaGeneralEstatalCentimos ?? null,
  cuotaGeneralAutonomica: e.cuotaGeneralAutonomicaCentimos ?? null,
  baseGeneralGravada: e.baseLiquidableGeneralGravadaCentimos ?? null,
  minimoAutonomico: e.minimoPersonalFamiliarAutonomicoCentimos ?? null,
  minimoEstatal: e.minimoPersonalFamiliarEstatalCentimos ?? null,
  minimoContribuyenteEstatal: e.minimoContribuyenteEstatalCentimos ?? null,
  minimoDescendientesAutonomico:
    e.minimoDescendientesAutonomicoCentimos ?? null,
  minimoDescendientesEstatal: e.minimoDescendientesEstatalCentimos ?? null,
  baseLiquidable: e.baseLiquidableGeneralYAhorroCentimos ?? null,
  baseLiquidableAhorro: e.baseLiquidableAhorroCentimos ?? null,
  integroTrabajo: e.rendimientoIntegroTrabajoCentimos ?? null,
  netoReducidoTrabajo: e.rendimientoNetoReducidoTrabajoCentimos ?? null,
  restoRentas: e.restoRentasCentimos ?? null,
  soloTrabajoYActividades: e.soloTrabajoYActividades === true,
  deduccionesPrevias: e.deduccionesPreviasCuotaAutonomicaCentimos ?? null,
  fechaDevengo: e.fechaDevengo ?? null,
  edad: e.edadContribuyente,
  discapacidad: e.discapacidadContribuyente,
  solicitudes: e.solicitudes,
  deduccionesEstatales: e.deduccionesEstatales ?? [],
  derechoSalvo,
})

/** El importe declarado, entre los titulares; exige que la solicitud acredite los requisitos. */
const importeDeclarado = (
  s: Solicitud,
  { ficha, regla }: FichaEvaluable,
  titulares: bigint
): Cuantia => {
  const importe = s.importeAcreditadoCentimos
  if (s.requisitosAcreditados !== true || importe === undefined) {
    const donde = `'${s.codigo}' (Manual Renta 2025 Parte 2, págs. ${ficha.fuenteManual.paginas.join(", ")})`
    return rechazar(
      "RequiereAcreditacionManual2025",
      regla === undefined
        ? `La ficha ${donde} no se puede calcular con los hechos de una solicitud y exige 'requisitosAcreditados: true' e 'importeAcreditadoCentimos'.`
        : `La solicitud de ${donde} trae un importe propio o 'requisitosAcreditados: false': sin requisitos acreditados no hay importe que calcular, y un importe propio exige 'requisitosAcreditados: true' e 'importeAcreditadoCentimos'.`
    )
  }
  return eur(importe).entre(titulares)
}

const calcular = (regla: Regla2025, h: Hechos) => {
  try {
    const cuantia = regla(h)
    const derecho = cuantia.redondeada
    return {
      derecho,
      operacion: `${cuantia.texto} = ${eurosBigInt(derecho)} €`,
    }
  } catch (e) {
    if (e instanceof Interrupcion && e.motivo === "SinDerecho")
      return { derecho: 0n, operacion: `${e.detalle} → 0,00 €` }
    throw e
  }
}

const evaluar = (
  entrada: Entrada
): ReadonlyArray<DeduccionAutonomica2025Aplicada> => {
  const aplicadas = new Map<string, DeduccionAutonomica2025Aplicada>()
  // Las reglas sobre la cuota restante piden el derecho de las demás; ninguna de estas lo pide.
  const cifras = cifrasDe(entrada, (excluidas) =>
    entrada.solicitudes
      .filter((s) => !excluidas.includes(s.codigo))
      .reduce((suma, s) => suma + aplicar(s).derechoCentimos, 0n)
  )
  const aplicar = (s: Solicitud): DeduccionAutonomica2025Aplicada => {
    const previa = aplicadas.get(s.codigo)
    if (previa !== undefined) return previa
    const evaluable = FICHAS.get(s.codigo)!
    const { ficha, regla, territorio } = evaluable
    const conRegla =
      s.importeAcreditadoCentimos === undefined &&
      s.requisitosAcreditados !== false
        ? regla
        : undefined
    const { leida, sinLeer } = conLecturas(s)
    const { derecho, operacion } = calcular(
      conRegla === undefined
        ? (h) => importeDeclarado(s, evaluable, h.titulares)
        : (h) => {
            const cuantia = conRegla(h)
            const sobran = sinLeer()
            return sobran.length === 0 || cuantia.redondeada === 0n
              ? cuantia
              : h.exige(
                  `la solicitud sin ${sobran.map((c) => `'${c}'`).join(", ")}: el cálculo no lo usa`
                )
          },
      new Hechos(ficha, leida, cifras)
    )
    const aplicada: DeduccionAutonomica2025Aplicada = {
      codigo: ficha.codigo,
      nombre: ficha.nombre,
      territorio,
      categoria: ficha.categoria,
      modo:
        conRegla === undefined
          ? "acreditacion_manual_trazada"
          : "regla_calculada",
      derechoCentimos: derecho,
      operacion:
        conRegla === undefined
          ? `importe acreditado Manual Renta 2025 (págs. ${ficha.fuenteManual.paginas.join(", ")}): ${operacion}`
          : operacion,
      normativa: ficha.normativa,
      paginasManual: ficha.fuenteManual.paginas,
    }
    aplicadas.set(s.codigo, aplicada)
    return aplicada
  }
  return entrada.solicitudes.map(aplicar)
}

export const evaluarDeduccionesAutonomicas2025 = (
  cruda: EntradaDeduccionesAutonomicas2025
): ResultadoDeduccionesAutonomicas2025 => {
  try {
    // Sin solicitudes no hay nada que calcular, en 2025 ni en otro ejercicio.
    const vacia =
      Array.isArray(cruda.solicitudes) && cruda.solicitudes.length === 0
    const entrada = vacia ? null : comprobar(cruda)
    const deducciones = entrada === null ? [] : evaluar(entrada)
    const derechoTotalCentimos = deducciones.reduce(
      (suma, d) => suma + d.derechoCentimos,
      0n
    )
    // Techo del art. 77.2 LIRPF: la cuota líquida autonómica nunca puede ser negativa.
    const techo = entrada?.cuotaIntegraAutonomicaCentimos ?? 0n
    const aplicadoEnCuotaCentimos =
      derechoTotalCentimos < techo ? derechoTotalCentimos : techo
    return {
      _tag: "Calculadas",
      deducciones,
      derechoTotalCentimos,
      aplicadoEnCuotaCentimos,
      noAplicadoCentimos: derechoTotalCentimos - aplicadoEnCuotaCentimos,
    }
  } catch (e) {
    if (e instanceof Interrupcion && e.motivo !== "SinDerecho")
      return { _tag: "Rechazadas", motivo: e.motivo, detalle: e.detalle }
    throw e
  }
}

export interface AuditoriaCatalogoAutonomicas2025 {
  readonly totalFichas: number
  readonly porModoEvaluacion: Readonly<Record<ModoEvaluacion2025, number>>
  readonly porCategoria: Readonly<Record<CategoriaDeduccionAutonomica, number>>
  readonly porTerritorio: Readonly<Record<Residencia, number>>
  /** Fichas que solo admiten el importe declarado. */
  readonly soloDeclaradas: ReadonlyArray<string>
  readonly fichasSinPaginasManual: ReadonlyArray<string>
  readonly incompatibilidadesRegistradas: number
}

/** Cuenta qué fichas del catálogo se calculan y cuáles solo admiten el importe declarado. */
export const auditarCatalogoAutonomicas2025 =
  (): AuditoriaCatalogoAutonomicas2025 => {
    const fichas = [...FICHAS.values()]
    const contar = <const C extends string>(clave: (f: FichaEvaluable) => C) =>
      Object.fromEntries(
        [...Map.groupBy(fichas, clave)].map(([c, grupo]) => [c, grupo.length])
      ) as Record<C, number>
    const codigos = (cumple: (f: FichaEvaluable) => boolean) =>
      fichas.filter(cumple).map((f) => f.ficha.codigo)
    return {
      totalFichas: fichas.length,
      porModoEvaluacion: contar((f) =>
        f.regla === undefined
          ? "acreditacion_manual_trazada"
          : "regla_calculada"
      ),
      porCategoria: contar((f) => f.ficha.categoria),
      porTerritorio: Object.fromEntries(
        Object.entries(DEDUCCIONES_AUTONOMICAS_2025_POR_COMUNIDAD).map(
          ([territorio, lista]) => [territorio, lista.length]
        )
      ) as Record<Residencia, number>,
      soloDeclaradas: codigos((f) => f.regla === undefined),
      fichasSinPaginasManual: codigos(
        (f) => f.ficha.fuenteManual.paginas.length === 0
      ),
      incompatibilidadesRegistradas: INCOMPATIBILIDADES.length,
    }
  }
