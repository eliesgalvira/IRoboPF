import Decimal from "decimal.js"

import { redondearImporteLiquidado } from "../../dinero/importe-monetario"
import type { ExcesoPendiente } from "./entrada"
import {
  consignar,
  type ImporteConsignado,
  type Interpretacion,
  type PasoDeduccion,
} from "./traza"

export type ClaveDeduccion =
  | "vivienda-habitual"
  | "alquiler-vivienda-habitual"
  | "donativos"
  | "empresas-nueva-creacion"
  | "eficiencia-energetica"
  | "vehiculos-electricos"
  | "inversion-empresarial"
  | "patrimonio-historico"
  | "cuenta-ahorro-empresa"
  | "autoconsumo-2026"

/**
 * Orden de resta en la cuota íntegra estatal: primero la suma del art. 67.1
 * (art. 68 y sus regímenes transitorios) y después las disposiciones
 * adicionales 50.ª y 58.ª, que se restan «después de las deducciones
 * previstas en los apartados 1 [...] del artículo 68».
 */
export type GrupoAplicacion = "articulo-67-1" | "disposiciones-adicionales"

export interface ArrastreRehabilitacion {
  readonly excesosPendientes: ReadonlyArray<ExcesoPendiente>
  readonly excesosCaducados: ReadonlyArray<ExcesoPendiente>
  /** Excesos de ejercicios anteriores a 2021: la DA 50.ª no pudo generarlos. */
  readonly excesosRechazados: ReadonlyArray<ExcesoPendiente>
  readonly baseAcumuladaCentimos: number
}

export type ResultadoDeduccion =
  | {
      readonly _tag: "Calculada"
      readonly clave: ClaveDeduccion
      readonly grupo: GrupoAplicacion
      readonly estatal: ImporteConsignado
      readonly autonomica: ImporteConsignado
      readonly pasos: ReadonlyArray<PasoDeduccion>
      readonly arrastre: ArrastreRehabilitacion | null
    }
  | {
      readonly _tag: "NoAplicable"
      readonly clave: ClaveDeduccion
      readonly motivo: string
      readonly pasos: ReadonlyArray<PasoDeduccion>
    }
  | {
      /** La norma no determina el importe con los hechos dados. */
      readonly _tag: "Pendiente"
      readonly clave: ClaveDeduccion
      readonly causa: string
      readonly pasos: ReadonlyArray<PasoDeduccion>
    }

export const CERO = new Decimal(0)
export const CIEN = new Decimal(100)

export const desdeCentimos = (centimos: number): Decimal =>
  new Decimal(centimos).div(100)

export const porcentajeDe = (base: Decimal, porcentaje: Decimal.Value) =>
  base.mul(porcentaje).div(CIEN)

export const minimo = (a: Decimal, b: Decimal): Decimal => Decimal.min(a, b)

export const sumar = (valores: ReadonlyArray<Decimal>): Decimal =>
  valores.reduce((total, valor) => total.plus(valor), CERO)

/** Muestra importes al céntimo y conserva los decimales de un exacto. */
export const fmt = (valor: Decimal): string =>
  valor.decimalPlaces() <= 2 ? valor.toFixed(2) : valor.toString()

export const ninguno: ImporteConsignado = consignar(CERO)

/**
 * Parte estatal y autonómica de una deducción que los arts. 67.1 y 77.1
 * reparten al 50 %. Cada parte se consigna al céntimo por separado; si la
 * mitad exacta obliga a redondear y las dos partes no suman el total
 * redondeado, el reparto queda pendiente de contraste.
 */
export const repartirPorMitad = (
  total: Decimal
): {
  readonly estatal: ImporteConsignado
  readonly autonomica: ImporteConsignado
  readonly interpretaciones: ReadonlyArray<Interpretacion>
} => {
  const mitad = consignar(total.div(2))
  const totalCentimos = redondearImporteLiquidado(total).mul(100).toNumber()
  return {
    estatal: mitad,
    autonomica: mitad,
    interpretaciones:
      mitad.centimos * 2 === totalCentimos
        ? []
        : [
            {
              id: "redondeo-reparto-mitad",
              regla:
                "Cada mitad se consigna al céntimo con redondeo half-up por separado.",
              motivo: `El total ${fmt(total)} € no se reparte al céntimo: las partes suman ${(mitad.centimos * 2) / 100} € frente a ${totalCentimos / 100} €. El BOE no fija el redondeo; falta contrastarlo con Renta WEB.`,
            },
          ],
  }
}
