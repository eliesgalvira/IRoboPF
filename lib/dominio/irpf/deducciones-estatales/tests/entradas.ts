import type {
  DonativoLey49,
  Donativos,
  EntradaDeduccionesEstatales,
} from "../entrada"
import type { ResultadoDeduccion } from "../resultado"

/** Entrada sin deducciones, con cuotas holgadas para que nada tope. */
export const entradaVacia = (
  ejercicio: number,
  cambios: Partial<EntradaDeduccionesEstatales> = {}
): EntradaDeduccionesEstatales => ({
  ejercicio,
  bases: {
    imponibleGeneralCentimos: 2_000_000,
    imponibleAhorroCentimos: 0,
    liquidableGeneralCentimos: 2_000_000,
    liquidableAhorroCentimos: 0,
  },
  cuotasIntegras: { estatalCentimos: 1_000_000, autonomicaCentimos: 1_000_000 },
  viviendaHabitual: null,
  alquilerViviendaHabitual: null,
  donativos: null,
  empresasNuevaCreacion: [],
  eficienciaEnergetica: null,
  vehiculosElectricos: null,
  ajenas: {
    articulo68EstatalCentimos: 0,
    articulo68AutonomicaCentimos: 0,
    autonomicasCentimos: 0,
  },
  ...cambios,
})

export const donativo = (
  importeCentimos: number,
  cambios: Partial<DonativoLey49> = {}
): DonativoLey49 => ({
  entidad: "Entidad A",
  importeCentimos,
  plurianual: false,
  actividadPrioritaria: false,
  ...cambios,
})

export const donativos = (cambios: Partial<Donativos> = {}): Donativos => ({
  ley49: [],
  fundacionesNoLey49Centimos: 0,
  partidosPoliticosCentimos: 0,
  ...cambios,
})

/** Céntimos estatal y autonómico de una deducción calculada. */
export const cuotas = (
  resultado: ResultadoDeduccion
): { readonly estatal: number; readonly autonomica: number } | string =>
  resultado._tag === "Calculada"
    ? {
        estatal: resultado.estatal.centimos,
        autonomica: resultado.autonomica.centimos,
      }
    : resultado._tag

export const idsPasos = (
  resultado: ResultadoDeduccion
): ReadonlyArray<string> => resultado.pasos.map((p) => p.id)
