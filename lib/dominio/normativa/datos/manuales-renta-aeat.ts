/**
 * Página de la AEAT que se cita como fuente de la escala autonómica de cada
 * ejercicio. Hasta 2018 es el manual entero en PDF; de 2019 a 2024, el capítulo
 * 15 del manual en HTML, con una página propia por comunidad que se cita en los
 * devengos anteriores a `hasta`; después, la ayuda del Modelo 100.
 */
import type { ComunidadAutonoma } from "../../irpf/caso-fiscal-anual"
import type { AnioFiscal } from "../anio-fiscal"

export interface FuenteEscala {
  readonly titulo: string
  readonly referencia: string
}

const SEDE = "https://sede.agenciatributaria.gob.es"
const BIBLIOTECA_ANTIGUA =
  "http://www.agenciatributaria.es/static_files/AEAT/DIT/Contenidos_Publicos/CAT/AYUWEB/Biblioteca_Virtual/Manuales_practicos/Renta"
const BIBLIOTECA = `${SEDE}/static_files/Sede/Biblioteca/Manual/Practicos/IRPF`

const MANUALES_PDF: Partial<Record<AnioFiscal, string>> = {
  2012: `${BIBLIOTECA_ANTIGUA}/Manual_renta_patrimonio_2012_es_es.pdf`,
  2013: `${BIBLIOTECA_ANTIGUA}/Manual_renta_patrimonio_2013_es_es.pdf`,
  2014: `${BIBLIOTECA}/2014/Manual_Renta_2014_es_es.pdf`,
  2015: `${BIBLIOTECA}/IRPF-2015/Manual_Renta_2015_es_es.pdf`,
  2016: `${BIBLIOTECA}/IRPF-2016/ManualRentaPatrimonio2016_es_es.pdf`,
  2017: `${BIBLIOTECA}/IRPF-2017/ManualRentaPatrimonio2017_es_es.pdf`,
  2018: `${BIBLIOTECA}/IRPF-2018/ManualRentaPatrimonio2018_V8_es_es.pdf`,
}

const MODELO_100_2025: FuenteEscala = {
  titulo: "AEAT Modelo 100 IRPF 2025: cuota íntegra autonómica",
  referencia: `${SEDE}/Sede/ayuda/manuales-videos-folletos/manuales-ayuda-presentacion/irpf-2025/8-cumplimentacion-irpf/8_4-cuota-integra/8_4_3-gravamen-base-liquidable-general/8_4_3_2-cuota-integra-autonomica.html`,
}

const PAGINAS_PROPIAS: Partial<
  Record<
    ComunidadAutonoma,
    {
      readonly titulo: string
      readonly pagina: string
      readonly hasta: string
    }
  >
> = {
  "simulada-estatal": {
    titulo: "Gravamen estatal de la base liquidable general",
    pagina: "gravamen-estatal",
    hasta: "2021-01-01",
  },
  andalucia: {
    titulo: "Escala autonómica de Andalucía",
    pagina: "gravamen-autonomico/comunidad-autonoma-andalucia",
    hasta: "2022-01-01",
  },
  aragon: {
    titulo: "Escala autonómica de Aragón",
    pagina: "gravamen-autonomico/comunidad-autonoma-aragon",
    hasta: "2023-01-01",
  },
  asturias: {
    titulo: "Escala autonómica del Principado de Asturias",
    pagina: "gravamen-autonomico/comunidad-autonoma-principado-asturias",
    hasta: "2025-01-01",
  },
  "illes-balears": {
    titulo: "Escala autonómica de Illes Balears",
    pagina: "gravamen-autonomico/comunidad-autonoma-illes-balears",
    hasta: "2024-01-01",
  },
  canarias: {
    titulo: "Escala autonómica de Canarias",
    pagina: "gravamen-autonomico/comunidad-autonoma-canarias",
    hasta: "2025-01-01",
  },
  cantabria: {
    titulo: "Escala autonómica de Cantabria",
    pagina: "gravamen-autonomico/comunidad-autonoma-cantabria",
    hasta: "2024-01-01",
  },
  "castilla-y-leon": {
    titulo: "Escala autonómica de Castilla y León",
    pagina: "gravamen-autonomico/comunidad-castilla-leon",
    hasta: "2022-01-01",
  },
  catalunya: {
    titulo: "Escala autonómica de Cataluña",
    pagina: "gravamen-autonomico/comunidad-autonoma-cataluna",
    hasta: "2025-01-01",
  },
  extremadura: {
    titulo: "Escala autonómica de Extremadura",
    pagina: "gravamen-autonomico/comunidad-autonoma-extremadura",
    hasta: "2023-09-15",
  },
  galicia: {
    titulo: "Escala autonómica de Galicia",
    pagina: "gravamen-autonomico/comunidad-autonoma-galicia",
    hasta: "2022-01-01",
  },
  madrid: {
    titulo: "Escala autonómica de Madrid",
    pagina: "gravamen-autonomico/comunidad-madrid",
    hasta: "2023-01-01",
  },
  murcia: {
    titulo: "Escala autonómica de la Región de Murcia",
    pagina: "gravamen-autonomico/comunidad-autonoma-region-murcia",
    hasta: "2023-01-01",
  },
  "la-rioja": {
    titulo: "Escala autonómica de La Rioja",
    pagina: "gravamen-autonomico/comunidad-autonoma-rioja",
    hasta: "2024-01-01",
  },
  "comunitat-valenciana": {
    titulo: "Escala autonómica de la Comunitat Valenciana",
    pagina: "gravamen-autonomico/comunitat-valenciana",
    hasta: "2023-01-01",
  },
}

export const fuenteEscalaAutonomica = (
  anio: AnioFiscal,
  comunidadAutonoma: ComunidadAutonoma,
  devengo: string,
  escalaIgualEstatal: boolean
): FuenteEscala => {
  if (anio >= 2025) return MODELO_100_2025

  const pdf = MANUALES_PDF[anio]
  if (pdf !== undefined)
    return {
      titulo: `AEAT Manual práctico Renta ${anio}. Gravamen ${escalaIgualEstatal ? "estatal" : "autonómico"} de la base liquidable general`,
      referencia: pdf,
    }

  const capitulo = `${SEDE}/Sede/ayuda/manuales-videos-folletos/manuales-practicos/irpf-${anio}/${
    anio <= 2021
      ? "capitulo-15-calculo-impuesto-determinacion-integras"
      : "c15-calculo-impuesto-determinacion-cuotas-integras"
  }/gravamen-base-liquidable-general`
  const propia = PAGINAS_PROPIAS[comunidadAutonoma]
  const { pagina, titulo } =
    propia !== undefined && devengo < propia.hasta
      ? propia
      : {
          titulo: "Gravamen autonómico de la base liquidable general",
          pagina: "gravamen-autonomico",
        }
  const anteriorALaReformaValenciana =
    comunidadAutonoma === "comunitat-valenciana" &&
    anio === 2022 &&
    devengo < "2022-10-28"
  return {
    titulo: `AEAT Manual práctico de Renta ${anio}. ${
      anteriorALaReformaValenciana
        ? "Comunitat Valenciana. Escala para fallecidos antes del 28/10/2022"
        : titulo
    }`,
    referencia: `${capitulo}/${pagina}.html`,
  }
}
