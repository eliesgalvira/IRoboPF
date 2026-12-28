import { crearImporteMonetario } from "../../dinero/importe-monetario"
import type { AnioFiscal } from "../anio-fiscal"

export const BASE_MAXIMA_COTIZACION_LEGACY: Readonly<
  Record<AnioFiscal, ReturnType<typeof crearImporteMonetario>>
> = {
  2012: crearImporteMonetario("39150.0"),
  2013: crearImporteMonetario("41108.4"),
  2014: crearImporteMonetario("43164.0"),
  2015: crearImporteMonetario("43272.0"),
  2016: crearImporteMonetario("43704.0"),
  2017: crearImporteMonetario("45014.4"),
  2018: crearImporteMonetario("45014.4"),
  2019: crearImporteMonetario("48841.2"),
  2020: crearImporteMonetario("48841.2"),
  2021: crearImporteMonetario("48841.2"),
  2022: crearImporteMonetario("49672.8"),
  2023: crearImporteMonetario("53946.0"),
  2024: crearImporteMonetario("56646.0"),
  2025: crearImporteMonetario("58914.0"),
  2026: crearImporteMonetario("61214.4"),
}

/**
 * Bases máximas mensuales de 2018, el único año con dos: 3.751,20 € de enero
 * a julio (Orden ESS/55/2018) y 3.803,70 € desde agosto (Ley 6/2018, art.
 * 130.Uno.1). El modo legacy conserva el tope anual del Excel histórico.
 */
export const BASES_MAXIMAS_MENSUALES_2018 = [
  { meses: 7, base: crearImporteMonetario("3751.2") },
  { meses: 5, base: crearImporteMonetario("3803.7") },
] as const
