import { reparto } from "./evidencias"
import type { EvidenciaBoe } from "./evidencias"

// Redacción de los arts. 67.1 y 77.1 que rige el devengo de cada ejercicio.

/** Deducciones del art. 68 que van al 50 % a cada cuota (arts. 67.1.b y 77.1). */
export const evidenciasMitad = (
  ejercicio: number
): ReadonlyArray<EvidenciaBoe> => {
  if (ejercicio === 2012) {
    return [reparto.estatal2010, reparto.autonomica2010]
  }
  if (ejercicio <= 2014) {
    return [reparto.estatal2013, reparto.autonomica2013]
  }
  return ejercicio === 2026
    ? [reparto.estatal2026, reparto.autonomica2015]
    : [reparto.estatal2015, reparto.autonomica2015]
}

/** Deducciones íntegramente estatales del art. 67.1.a) desde 2013. */
export const evidenciaSoloEstatal = (ejercicio: number): EvidenciaBoe => {
  if (ejercicio <= 2014) {
    return reparto.estatalEmpresas2013
  }
  return ejercicio === 2026
    ? reparto.estatalApartados1y6de2026
    : reparto.estatalEmpresas2015
}

export const evidenciasSuelo = (
  ejercicio: number
): {
  readonly estatal: EvidenciaBoe
  readonly autonomica: EvidenciaBoe
} => {
  if (ejercicio === 2012) {
    return {
      estatal: reparto.estatalSuelo2010,
      autonomica: reparto.autonomicaSuelo2010,
    }
  }
  if (ejercicio <= 2014) {
    return {
      estatal: reparto.estatalSuelo2013,
      autonomica: reparto.autonomicaSuelo2013,
    }
  }
  return {
    estatal:
      ejercicio === 2026 ? reparto.estatalSuelo2026 : reparto.estatalSuelo2015,
    autonomica: reparto.autonomicaSuelo2015,
  }
}
