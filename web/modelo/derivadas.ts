/**
 * Las tres cifras del pie de la hoja. No son casillas del modelo 100 ni
 * tienen norma propia: son lecturas de la liquidación, cada una con su
 * fórmula y sus entradas.
 */
import Decimal from "decimal.js"

import type {
  GrafoProcedencia,
  IdNodoProcedencia,
} from "@/lib/dominio/irpf/auditoria/grafo-procedencia"

import { type Caso, hechosDe } from "./caso"
import { FILA_CIERRE } from "./hoja"
import type { Marginal } from "./motor"

export type IdDerivada = "efectivo" | "marginal" | "neto"

export interface Parte {
  readonly etiqueta: string
  readonly centimos: bigint
  /** Fila de la hoja de la que sale, si la tiene. */
  readonly fila: string | null
}

export type Derivada =
  | {
      readonly _tag: "Calculada"
      readonly id: IdDerivada
      /** Porcentaje para los tipos, céntimos para el neto. */
      readonly valor:
        | { readonly _tag: "Porcentaje"; readonly exacto: Decimal }
        | { readonly _tag: "Euros"; readonly centimos: bigint }
      readonly ingresos: ReadonlyArray<Parte>
      readonly gastos: ReadonlyArray<Parte>
      readonly cuota: Parte
    }
  | {
      readonly _tag: "NoDisponible"
      readonly id: IdDerivada
      readonly motivo: string
    }

const nodo = (grafo: GrafoProcedencia, id: IdNodoProcedencia) => grafo.porId[id]

type Lectura =
  | {
      readonly _tag: "Leidas"
      readonly ingresos: ReadonlyArray<Parte>
      readonly gastos: ReadonlyArray<Parte>
      /** Por qué los gastos leídos no son todos los pagados, si no lo son. */
      readonly gastosSinLeer: string | null
    }
  | { readonly _tag: "NoLeidas"; readonly motivo: string }

/**
 * Ingresos íntegros y gastos realmente pagados del caso. Los 2.000 € del
 * art. 19.2.f y sus incrementos no son un pago: no se restan del neto.
 */
const ingresosYGastos = (grafo: GrafoProcedencia, caso: Caso): Lectura => {
  const h = hechosDe(caso.entrada)
  if (h.transmisiones.length > 0 || h.gananciasNoTransmision.length > 0) {
    return {
      _tag: "NoLeidas",
      motivo:
        "El caso tiene ganancias patrimoniales: la hoja no separa su valor de transmisión de su ganancia.",
    }
  }
  if (h.capitalInmobiliario.some((inmueble) => inmueble._tag === "Neto")) {
    return {
      _tag: "NoLeidas",
      motivo:
        "Un inmueble llega como rendimiento neto: faltan sus ingresos y sus gastos.",
    }
  }
  const ingresos: Array<Parte> = []
  const gastos: Array<Parte> = []
  let gastosSinLeer: string | null = null
  const integro = nodo(grafo, "trabajo.rendimiento_integro")
  if (integro !== undefined && h.trabajo !== null) {
    ingresos.push({
      etiqueta: "Salario bruto",
      centimos: integro.cifra.centimos,
      fila: "trabajo.rendimiento_integro",
    })
    const g = h.trabajo.gastos
    const pagados =
      g.cotizacionesSeguridadSocialCentimos +
      g.derechosPasivosCentimos +
      g.colegiosHuerfanosCentimos +
      g.cuotasSindicalesCentimos +
      g.colegioProfesionalObligatorioCentimos +
      g.defensaJuridicaCentimos
    gastos.push({
      etiqueta: "Gastos pagados del trabajo",
      centimos: BigInt(pagados),
      fila: null,
    })
  }
  const actividadIngresos = nodo(grafo, "actividad.ingresos")
  const actividadGastos = nodo(grafo, "actividad.gastos_deducibles")
  if (actividadIngresos !== undefined && actividadGastos !== undefined) {
    ingresos.push({
      etiqueta: "Ingresos de la actividad",
      centimos: actividadIngresos.cifra.centimos,
      fila: "actividad.ingresos",
    })
    // La actividad creada en la hoja sólo tiene gastos que se deducen
    // enteros. Una cargada con sus trimestres puede traer primas, manutención
    // o suministros con límite y amortizaciones: el motor da lo deducible, y
    // lo pagado es otra cifra.
    if (caso.entrada.declaracion._tag === "ConActividad") {
      gastosSinLeer =
        "La actividad llega con sus trimestres: de sus gastos la hoja conoce lo que la ley deja deducir, que no siempre es lo pagado (seguros, manutención y suministros tienen límite, y una amortización no es un pago del año)."
    } else {
      gastos.push({
        etiqueta: "Gastos de la actividad",
        centimos: actividadGastos.cifra.centimos,
        fila: null,
      })
    }
  }
  for (const inmueble of h.capitalInmobiliario) {
    if (inmueble._tag !== "IngresosYGastos") continue
    ingresos.push({
      etiqueta: "Ingresos del alquiler",
      centimos: BigInt(inmueble.ingresosIntegrosCentimos),
      fila: "campo:alquiler.ingresos",
    })
    gastos.push({
      etiqueta: "Gastos del alquiler",
      centimos: BigInt(inmueble.gastosDeduciblesCentimos),
      fila: "campo:alquiler.gastos",
    })
  }
  for (const rendimiento of h.capitalMobiliario) {
    const dividendos = rendimiento.origen._tag === "FondosPropios"
    ingresos.push({
      etiqueta: dividendos ? "Dividendos" : "Rendimientos del capital",
      centimos: BigInt(rendimiento.rendimientoIntegroCentimos),
      fila: dividendos ? "campo:ahorro.dividendos" : "campo:ahorro.intereses",
    })
    if (rendimiento.gastosDeduciblesCentimos > 0) {
      gastos.push({
        etiqueta: "Gastos del capital",
        centimos: BigInt(rendimiento.gastosDeduciblesCentimos),
        fila: null,
      })
    }
  }
  if (ingresos.length === 0)
    return {
      _tag: "NoLeidas",
      motivo: "El caso no tiene ingresos que la hoja sepa sumar.",
    }
  return { _tag: "Leidas", ingresos, gastos, gastosSinLeer }
}

const suma = (partes: ReadonlyArray<Parte>) =>
  partes.reduce((total, p) => total + p.centimos, 0n)

export const derivadas = (
  grafo: GrafoProcedencia,
  caso: Caso,
  marginal: Marginal
): Readonly<Record<IdDerivada, Derivada>> => {
  const cierre = nodo(grafo, FILA_CIERRE)
  const cuota: Parte = {
    etiqueta: "Cuota resultante",
    centimos: cierre?.cifra.centimos ?? 0n,
    fila: FILA_CIERRE,
  }
  const lectura = ingresosYGastos(grafo, caso)
  const efectivo: Derivada =
    lectura._tag === "NoLeidas"
      ? { _tag: "NoDisponible", id: "efectivo", motivo: lectura.motivo }
      : suma(lectura.ingresos) <= 0n
        ? {
            _tag: "NoDisponible",
            id: "efectivo",
            motivo: "Sin ingresos íntegros no hay tipo efectivo.",
          }
        : {
            _tag: "Calculada",
            id: "efectivo",
            valor: {
              _tag: "Porcentaje",
              exacto: new Decimal(cuota.centimos.toString())
                .div(suma(lectura.ingresos).toString())
                .mul(100),
            },
            ingresos: lectura.ingresos,
            gastos: [],
            cuota,
          }
  const neto: Derivada =
    lectura._tag === "NoLeidas"
      ? { _tag: "NoDisponible", id: "neto", motivo: lectura.motivo }
      : lectura.gastosSinLeer !== null
        ? { _tag: "NoDisponible", id: "neto", motivo: lectura.gastosSinLeer }
        : {
            _tag: "Calculada",
            id: "neto",
            valor: {
              _tag: "Euros",
              centimos:
                suma(lectura.ingresos) - suma(lectura.gastos) - cuota.centimos,
            },
            ingresos: lectura.ingresos,
            gastos: lectura.gastos,
            cuota,
          }
  const tipoMarginal: Derivada =
    marginal._tag === "Calculado"
      ? {
          _tag: "Calculada",
          id: "marginal",
          valor: {
            _tag: "Porcentaje",
            exacto: new Decimal(
              (
                marginal.cuotaIncrementadaCentimos - marginal.cuotaCentimos
              ).toString()
            )
              .div(marginal.incrementoCentimos.toString())
              .mul(100),
          },
          ingresos: [
            {
              etiqueta: "Salario con 100 € más",
              centimos: marginal.incrementoCentimos,
              fila: "trabajo.rendimiento_integro",
            },
          ],
          gastos: [],
          cuota: {
            etiqueta: "Cuota resultante con 100 € más",
            centimos: marginal.cuotaIncrementadaCentimos,
            fila: null,
          },
        }
      : {
          _tag: "NoDisponible",
          id: "marginal",
          motivo:
            marginal._tag === "SinTrabajo"
              ? "El tipo marginal se mide subiendo el salario 100 €, y este caso no tiene salario."
              : "La liquidación con 100 € más de salario no se pudo hacer.",
        }
  return { efectivo, marginal: tipoMarginal, neto }
}
