/**
 * La deducción por obtención de rendimientos del trabajo (DA 61.ª LIRPF),
 * pedida al cierre con las cifras de la propia liquidación.
 *
 * El motor la calcula (`calcularDeduccionDa61`) cuando quien liquida le da
 * sus cinco datos. Todos salen de una liquidación sin ella: el cierre no
 * vuelve sobre el trabajo, las bases ni las cuotas íntegras, así que la
 * segunda liquidación, ya con la deducción, tiene los mismos datos. Las
 * cuantías, los umbrales y el límite son del motor; aquí sólo se leen sus
 * datos de la liquidación.
 *
 * Cada dato frente al texto de la DA 61.ª.1 (redacción de la Ley 5/2025 y,
 * desde 2026, del RDL 5/2026):
 *
 * - «Rendimientos íntegros del trabajo, derivados de la prestación efectiva
 *   de servicios correspondientes a una relación laboral o estatutaria»: el
 *   íntegro del trabajo. Los hechos del motor no separan un salario de una
 *   pensión o una prestación, así que todo el trabajo cuenta como relación
 *   laboral, salvo el que el caso declara prestaciones del art. 32.2.2.º e),
 *   que no la es.
 * - «Rentas, excluidas las exentas, distintas de las del trabajo antes
 *   referidas»: las rentas distintas del trabajo que el motor ya lee para el
 *   art. 20 (`rentasDistintasDelTrabajo`), por su neto sin reducciones, como
 *   pide el Manual de Renta 2025 para la misma frase, y también con ellas.
 * - «Rendimientos netos del trabajo […] computados para la determinación de
 *   las bases liquidables»: el neto reducido que entra en la base (la lectura
 *   del motor para la misma frase del art. 68.4), el neto del art. 19 y el
 *   íntegro menos los gastos de las letras a) a e) del art. 19.2 (Manual de
 *   Renta 2025, ejemplo 3: «minorados exclusivamente en aquellos gastos
 *   deducibles vinculados a ellos»).
 * - Base liquidable general: casilla 0500.
 * - «Suma de las cuotas íntegras estatal y autonómica» que corresponde a esos
 *   rendimientos: la de la base general (0532 + 0533). La del ahorro grava
 *   otras rentas.
 *
 * Donde la ley no fija una sola lectura se calculan todas. Si la deducción
 * cambia entre ellas el caso no se liquida, como hace el motor con el art. 20.
 */
import Decimal from "decimal.js"
import { Effect } from "effect"

import {
  type DeduccionDa61,
  type EntradaDeduccionArt80Bis,
  type EntradaDeduccionDa61,
  calcularDeduccionDa61,
  rigeDeduccionDa61,
} from "@/lib/dominio/irpf/cuota-diferencial/deducciones-cuota-liquida"
import type { IdNodoProcedencia } from "@/lib/dominio/irpf/auditoria/grafo-procedencia"
import { rentasDistintasDelTrabajo } from "@/lib/dominio/irpf/integracion/bases-corte1"
import type { OpcionesCierreCuotaDiferencial } from "@/lib/dominio/irpf/cuota-diferencial/cierre-cuota-diferencial"
import type {
  EntradaLiquidacionAnualUnificada,
  LiquidacionAnualUnificada,
} from "@/lib/dominio/irpf/liquidar-anual-unificada"

export const NODO_DEDUCCION_TRABAJO: IdNodoProcedencia =
  "cierre.deduccion_obtencion_rendimientos_trabajo_da_61"

/** La deducción que la hoja pidió al cierre y lo que el motor calculó con ella. */
export interface DeduccionTrabajo {
  readonly entrada: EntradaDeduccionDa61
  readonly calculada: DeduccionDa61
  /** Otras lecturas de la ley dan otra cuantía o límite, pero la misma deducción. */
  readonly otrasLecturas: boolean
}

export type Pedido =
  | { readonly _tag: "SinDeduccion" }
  | {
      readonly _tag: "Pedir"
      readonly entrada: EntradaDeduccionDa61
      readonly otrasLecturas: boolean
    }
  /** Importes de la deducción con cada lectura, en euros. */
  | { readonly _tag: "NoDeterminada"; readonly importes: ReadonlyArray<string> }

const euros = (centimos: number) => new Decimal(centimos).div(100)

/**
 * El motor no admite datos negativos, y cero da la misma deducción: unas
 * rentas negativas no superan los 6.500 € y, con rendimientos o base que no
 * son positivos, el límite es cero.
 */
const noNegativo = (centimos: number) => euros(Math.max(0, centimos))

type DeduccionDelTrabajo = Pick<
  OpcionesCierreCuotaDiferencial,
  "deduccionObtencionRendimientosTrabajo" | "deduccionArt80Bis"
>

const declaradaEnElCaso = (
  entrada: EntradaLiquidacionAnualUnificada,
  clave: keyof DeduccionDelTrabajo
) =>
  entrada.cierre?.[clave] !== undefined ||
  (entrada.declaracion._tag === "ConActividad" &&
    entrada.declaracion.hechos.cierreDiferencial?.[clave] !== undefined)

const soloPrestaciones = (entrada: EntradaLiquidacionAnualUnificada) => {
  if (entrada.declaracion._tag !== "ConActividad") return false
  const { reducciones } = entrada.declaracion.hechos.actividad
  return (
    "prestacionesTrabajoCompatiblesArt32_2" in reducciones &&
    reducciones.prestacionesTrabajoCompatiblesArt32_2 === true
  )
}

/** Todas las lecturas de los cinco datos; la primera es la que enseña la hoja. */
export const lecturasDeduccionTrabajo = (
  entrada: EntradaLiquidacionAnualUnificada,
  liquidacion: LiquidacionAnualUnificada
): ReadonlyArray<EntradaDeduccionDa61> => {
  const trabajo = liquidacion.corte1.trabajo
  if (
    !rigeDeduccionDa61(liquidacion.ejercicio) ||
    declaradaEnElCaso(entrada, "deduccionObtencionRendimientosTrabajo") ||
    trabajo === null ||
    soloPrestaciones(entrada)
  )
    return []
  const { bases, cuotaGeneral } = liquidacion.corte1
  const otras = bases.componentes.filter((c) => c.concepto !== "trabajo")
  const sinReducir = otras.map((c) => ({
    ...c,
    centimos: c.rendimientoNetoSinReduccionCentimos ?? c.centimos,
  }))
  const rentas = [
    ...new Set([
      ...rentasDistintasDelTrabajo(sinReducir),
      ...rentasDistintasDelTrabajo(otras),
    ]),
  ]
  const netos = [
    ...new Set([
      trabajo.rendimientoNetoReducido.centimos,
      trabajo.rendimientoNeto.centimos,
      trabajo.rendimientoNetoPrevio.centimos,
    ]),
  ]
  return rentas.flatMap((otrasRentas) =>
    netos.map(
      (neto): EntradaDeduccionDa61 => ({
        anio: liquidacion.ejercicio,
        rendimientosIntegrosTrabajoRelacionLaboral: euros(
          trabajo.integro.centimos
        ),
        rentasDistintasNoExentas: noNegativo(otrasRentas),
        rendimientosNetosTrabajoComputados: noNegativo(neto),
        baseLiquidableGeneral: noNegativo(bases.baseLiquidableGeneral),
        cuotaIntegraGeneral: euros(
          cuotaGeneral.estatal.cuota.centimos +
            cuotaGeneral.autonomico.cuota.centimos
        ),
      })
    )
  )
}

/** Qué pedir al cierre tras una liquidación sin la deducción. */
export const pedirDeduccionTrabajo = Effect.fn("hoja.pedirDeduccionTrabajo")(
  function* (
    entrada: EntradaLiquidacionAnualUnificada,
    liquidacion: LiquidacionAnualUnificada
  ) {
    const lecturas = lecturasDeduccionTrabajo(entrada, liquidacion)
    const [principal] = lecturas
    if (principal === undefined)
      return { _tag: "SinDeduccion" } satisfies Pedido
    const calculadas = yield* Effect.forEach(lecturas, calcularDeduccionDa61)
    const importes = [
      ...new Set(calculadas.map((c) => c.deduccion.liquidado.toFixed(2))),
    ]
    if (importes.length > 1)
      return { _tag: "NoDeterminada", importes } satisfies Pedido
    if (calculadas[0]!.deduccion.liquidado.isZero())
      return { _tag: "SinDeduccion" } satisfies Pedido
    const cifras = new Set(
      calculadas.map(
        (c) => `${c.importeSegunRendimientos.toFixed()}|${c.limite.toFixed()}`
      )
    )
    return {
      _tag: "Pedir",
      entrada: principal,
      otrasLecturas: cifras.size > 1,
    } satisfies Pedido
  }
)

/** La entrada con la deducción en las opciones de cierre que use el caso. */
export const conDeduccionTrabajo = (
  entrada: EntradaLiquidacionAnualUnificada,
  deduccion: DeduccionDelTrabajo
): EntradaLiquidacionAnualUnificada => {
  const { declaracion } = entrada
  if (
    declaracion._tag === "ConActividad" &&
    declaracion.hechos.cierreDiferencial !== undefined
  ) {
    return {
      ...entrada,
      declaracion: {
        ...declaracion,
        hechos: {
          ...declaracion.hechos,
          cierreDiferencial: {
            ...declaracion.hechos.cierreDiferencial,
            ...deduccion,
          },
        },
      },
    }
  }
  return {
    ...entrada,
    cierre: {
      ...entrada.cierre,
      ...deduccion,
    },
  }
}

/**
 * La deducción del art. 80 bis LIRPF (2012-2014), pedida como la de la DA
 * 61.ª con las cifras de una liquidación sin ella: la base imponible general
 * y del ahorro, el trabajo y las actividades por lo que entran en la base,
 * ya con las reducciones de los arts. 20 y 32, y las cuotas íntegras de la
 * base general, que en 2012-2014 incluyen el gravamen complementario, como
 * el tipo medio del art. 63.2 en el Manual de Renta 2014. Null si no rige,
 * si el caso ya la declara o si la base imponible llega a 12.000 €.
 */
export const pedirArt80Bis = (
  entrada: EntradaLiquidacionAnualUnificada,
  liquidacion: LiquidacionAnualUnificada
): EntradaDeduccionArt80Bis | null => {
  const anio = liquidacion.ejercicio
  if (anio > 2014 || declaradaEnElCaso(entrada, "deduccionArt80Bis"))
    return null
  const { bases, cuotaGeneral, trabajo } = liquidacion.corte1
  const baseImponible = noNegativo(
    bases.baseImponibleGeneral + bases.baseImponibleAhorro
  )
  if (baseImponible.gte(12000)) return null
  const actividades = bases.componentes
    .filter((c) => c.concepto === "actividadEconomica")
    .reduce((suma, c) => suma + c.centimos, 0)
  return {
    anio,
    baseImponible,
    rendimientosNetosReducidosTrabajoYActividades: noNegativo(
      (trabajo?.rendimientoNetoReducido.centimos ?? 0) + actividades
    ),
    cuotaIntegraGeneralEstatal: euros(cuotaGeneral.estatal.cuota.centimos),
    cuotaIntegraGeneralAutonomica: euros(
      cuotaGeneral.autonomico.cuota.centimos
    ),
    baseLiquidableGeneral: noNegativo(bases.baseLiquidableGeneral),
  }
}
