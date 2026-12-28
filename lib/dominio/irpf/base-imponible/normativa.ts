/**
 * Parámetros y reglas versionados de las bases imponible y liquidable
 * (2012-2026), cotejados con el texto consolidado del BOE (API de datos
 * abiertos, todas las redacciones de cada bloque) a 19 de diciembre de 2026.
 *
 * Cada función devuelve el valor aplicable a un ejercicio junto con las
 * redacciones que lo sostienen y su estado de verificación. Las fechas de
 * efectos siguen la nota de vigencia del texto consolidado y, sin cláusula
 * propia, el art. 10.2 LGT (tributos periódicos: períodos iniciados desde la
 * entrada en vigor de la norma).
 */
import Decimal from "decimal.js"

import type { AnioFiscal } from "../../normativa/anio-fiscal"
import type { Centimos } from "./importes"
import {
  pendienteVerificacion,
  verificadoBoe,
  type ParametroNormativo,
  type ReferenciaBoe,
  type TestigoAeat,
  type Verificacion,
} from "./traza"

const LIRPF = {
  norma: "BOE-A-2006-20764",
  tituloNorma:
    "Ley 35/2006, de 28 de noviembre, del Impuesto sobre la Renta de las Personas Físicas",
} as const
const RIRPF = {
  norma: "BOE-A-2007-6820",
  tituloNorma:
    "Real Decreto 439/2007, de 30 de marzo, Reglamento del Impuesto sobre la Renta de las Personas Físicas",
} as const
const CODIGO_CIVIL = {
  norma: "BOE-A-1889-4763",
  tituloNorma: "Real Decreto de 24 de julio de 1889, Código Civil",
} as const
const LEY_PATRIMONIO = {
  norma: "BOE-A-1991-14392",
  tituloNorma: "Ley 19/1991, de 6 de junio, del Impuesto sobre el Patrimonio",
} as const
const LAU = {
  norma: "BOE-A-1994-26003",
  tituloNorma: "Ley 29/1994, de 24 de noviembre, de Arrendamientos Urbanos",
} as const
const LGT = {
  norma: "BOE-A-2003-23186",
  tituloNorma: "Ley 58/2003, de 17 de diciembre, General Tributaria",
} as const

const referencia = (
  norma: { readonly norma: string; readonly tituloNorma: string },
  bloque: string,
  precepto: string,
  redaccion: string,
  aplicableDesde: string
): ReferenciaBoe => ({ ...norma, bloque, precepto, redaccion, aplicableDesde })

const LEY_26_2014 = "BOE-A-2014-12327"
const LEY_16_2012 = "BOE-A-2012-15650"
const LEY_31_2022 = "BOE-A-2022-22128"
const LEY_12_2023 = "BOE-A-2023-12203"
const RDL_29_2026 = "BOE-A-2026-20823"

/** Referencias BOE usadas por el módulo, por precepto y redacción. */
export const REFERENCIAS = {
  devengo: referencia(
    LIRPF,
    "a12",
    "art. 12.2 LIRPF (devengo a 31 de diciembre)",
    LIRPF.norma,
    "2007-01-01"
  ),
  ambitoTemporalNormasTributarias: referencia(
    LGT,
    "a10",
    "art. 10.2 LGT (tributos periódicos: períodos iniciados desde la entrada en vigor)",
    LGT.norma,
    "2004-07-01"
  ),
  computoPlazosCivil: referencia(
    CODIGO_CIVIL,
    "art5",
    "art. 5.1 Código Civil (plazos en años, de fecha a fecha)",
    "BOE-A-1974-1083",
    "1974-07-29"
  ),
  rentaGeneral: referencia(
    LIRPF,
    "a45",
    "art. 45 LIRPF (renta general)",
    LIRPF.norma,
    "2007-01-01"
  ),
  rentaAhorro2009: referencia(
    LIRPF,
    "a46",
    "art. 46 LIRPF (renta del ahorro; transmisiones al ahorro)",
    "BOE-A-2009-17000",
    "2009-01-01"
  ),
  rentaAhorro2013: referencia(
    LIRPF,
    "a46",
    "art. 46.b) LIRPF (transmisiones de elementos adquiridos con más de un año de antelación)",
    LEY_16_2012,
    "2013-01-01"
  ),
  rentaAhorro2015: referencia(
    LIRPF,
    "a46",
    "art. 46 LIRPF (renta del ahorro; todas las transmisiones al ahorro)",
    LEY_26_2014,
    "2015-01-01"
  ),
  compensacionGeneral2007: referencia(
    LIRPF,
    "a48",
    "art. 48.b) LIRPF (límite del 25 por ciento)",
    LIRPF.norma,
    "2007-01-01"
  ),
  compensacionGeneral2013: referencia(
    LIRPF,
    "a48",
    "art. 48.b) LIRPF (límite del 10 por ciento)",
    LEY_16_2012,
    "2013-01-01"
  ),
  compensacionGeneral2015: referencia(
    LIRPF,
    "a48",
    "art. 48.b) LIRPF (límite del 25 por ciento)",
    LEY_26_2014,
    "2015-01-01"
  ),
  compensacionAhorro2007: referencia(
    LIRPF,
    "a49",
    "art. 49.1 LIRPF (saldos del ahorro sin compensación cruzada)",
    LIRPF.norma,
    "2007-01-01"
  ),
  compensacionAhorro2015: referencia(
    LIRPF,
    "a49",
    "art. 49.1 LIRPF (compensación cruzada del 25 por ciento)",
    LEY_26_2014,
    "2015-01-01"
  ),
  porcentajeCompensacionAhorroTransitorio: referencia(
    LIRPF,
    "daduodecima",
    "disp. adic. 12.ª LIRPF (10, 15 y 20 por ciento en 2015, 2016 y 2017)",
    LEY_26_2014,
    "2015-01-01"
  ),
  partidasPendientes2013: referencia(
    LIRPF,
    "dtseptima",
    "disp. trans. 7.ª.5 y 6 LIRPF (pérdidas de 2009-2012 con el 25 por ciento)",
    LEY_16_2012,
    "2013-01-01"
  ),
  partidasPendientes2015: referencia(
    LIRPF,
    "dtseptima",
    "disp. trans. 7.ª.5, 6 y 7 LIRPF (saldos pendientes a 1 de enero de 2015)",
    LEY_26_2014,
    "2015-01-01"
  ),
  baseLiquidable2008: referencia(
    LIRPF,
    "a50",
    "art. 50 LIRPF (orden: arts. 51, 53, 54, 55, 61 bis y disp. adic. 11.ª)",
    "BOE-A-2007-22295",
    "2008-01-16"
  ),
  baseLiquidable2015: referencia(
    LIRPF,
    "a50",
    "art. 50 LIRPF (orden: arts. 51, 53, 54, 55 y disp. adic. 11.ª)",
    LEY_26_2014,
    "2015-01-01"
  ),
  pensionesCompensatorias: referencia(
    LIRPF,
    "a55",
    "art. 55 LIRPF (pensiones compensatorias y anualidades por alimentos)",
    LIRPF.norma,
    "2007-01-01"
  ),
  partidosPoliticos: referencia(
    LIRPF,
    "a61bis",
    "art. 61 bis LIRPF (cuotas a partidos políticos, máximo 600 euros)",
    "BOE-A-2007-13022",
    "2007-07-06"
  ),
  partidosPoliticosSuprimido: referencia(
    LIRPF,
    "a61bis",
    "art. 61 bis LIRPF (suprimido desde 2015)",
    LEY_26_2014,
    "2015-01-01"
  ),
  tributacionConjunta: referencia(
    LIRPF,
    "a84",
    "art. 84.2.3.º y 4.º LIRPF (3.400 y 2.150 euros; redacción original sin cambios en 2009 y 2010)",
    LIRPF.norma,
    "2007-01-01"
  ),
  rendimientosIntegrosInmobiliario: referencia(
    LIRPF,
    "a22",
    "art. 22 LIRPF (rendimientos íntegros del capital inmobiliario)",
    LIRPF.norma,
    "2007-01-01"
  ),
  gastosInmobiliario2011: referencia(
    LIRPF,
    "a23",
    "art. 23 LIRPF (gastos deducibles y reducciones)",
    "BOE-A-2010-19703",
    "2011-01-01"
  ),
  gastosInmobiliario2015: referencia(
    LIRPF,
    "a23",
    "art. 23 LIRPF (gastos deducibles y reducciones)",
    LEY_26_2014,
    "2015-01-01"
  ),
  gastosInmobiliario2021: referencia(
    LIRPF,
    "a23",
    "art. 23 LIRPF (redacción vigente a 31 de diciembre de 2021)",
    "BOE-A-2021-11473",
    "2021-07-11"
  ),
  gastosInmobiliario2024: referencia(
    LIRPF,
    "a23",
    "art. 23.2 LIRPF (reducciones del 90, 70, 60 y 50 por ciento)",
    LEY_12_2023,
    "2024-01-01"
  ),
  arrendamientoViviendaTransitorio2024: referencia(
    LIRPF,
    "dt-6",
    "disp. trans. 38.ª LIRPF (contratos anteriores al 26 de mayo de 2023)",
    LEY_12_2023,
    "2024-01-01"
  ),
  arrendamientoViviendaTransitorio2026: referencia(
    LIRPF,
    "dt-6",
    "disp. trans. 38.ª.2 LIRPF (contratos del 26 de mayo de 2023 al 1 de diciembre de 2026)",
    RDL_29_2026,
    "2026-10-08"
  ),
  arrendamientoVivienda2026: referencia(
    LIRPF,
    "a23",
    "art. 23.2 LIRPF (régimen del Real Decreto-ley 29/2026)",
    RDL_29_2026,
    "2026-10-08"
  ),
  limiteRentaZonaTensionada: referencia(
    LAU,
    "a17",
    "art. 17.6 LAU (renta de los nuevos contratos en zonas de mercado residencial tensionado)",
    LEY_12_2023,
    "2023-05-26"
  ),
  incrementoArrendatarioJovenRendimientoNegativo: referencia(
    RIRPF,
    "a16",
    "art. 16.2 RIRPF (sin incremento al 100 por ciento si el rendimiento neto es negativo)",
    RIRPF.norma,
    "2007-04-01"
  ),
  arrendatariosJovenesTransitorio: referencia(
    LIRPF,
    "dtdecimonovena",
    "disp. trans. 19.ª LIRPF (contratos anteriores a 2011: edad hasta 35 años)",
    "BOE-A-2010-19703",
    "2011-01-01"
  ),
  excesosGastosInmobiliario: referencia(
    RIRPF,
    "a13",
    "art. 13.a) RIRPF (exceso deducible en los cuatro años siguientes)",
    RIRPF.norma,
    "2007-04-01"
  ),
  amortizacionInmuebles: referencia(
    RIRPF,
    "a14",
    "art. 14.2.a) RIRPF (3 por ciento del mayor de coste o valor catastral, sin suelo)",
    RIRPF.norma,
    "2007-04-01"
  ),
  parentesco: referencia(
    LIRPF,
    "a24",
    "art. 24 LIRPF (rendimiento mínimo en caso de parentesco)",
    LIRPF.norma,
    "2007-01-01"
  ),
  rentasVitaliciasYTemporales: referencia(
    LIRPF,
    "a25",
    "art. 25.3.a).2.º y 3.º LIRPF (porcentajes de rentas vitalicias y temporales inmediatas)",
    LIRPF.norma,
    "2007-01-01"
  ),
  exencionViviendaMayor65: referencia(
    LIRPF,
    "a33",
    "art. 33.4.b) LIRPF (exención de ganancia patrimonial por transmisión de vivienda habitual por mayores de 65 años o gran dependencia)",
    LIRPF.norma,
    "2007-01-01"
  ),
  recompraValoresHomogeneos: referencia(
    LIRPF,
    "a33",
    "art. 33.5.f) y g) LIRPF (no cómputo de pérdidas patrimoniales con recompra de valores homogéneos)",
    LIRPF.norma,
    "2007-01-01"
  ),
  cuantificacionGanancias: referencia(
    LIRPF,
    "a34",
    "arts. 34 a 37 LIRPF (cuantificación de ganancias y pérdidas patrimoniales: valor de transmisión menos valor de adquisición)",
    LIRPF.norma,
    "2007-01-01"
  ),
  reinversionViviendaHabitual: referencia(
    LIRPF,
    "a38",
    "art. 38.1 LIRPF y art. 41 RIRPF (exención por reinversión en vivienda habitual)",
    LIRPF.norma,
    "2007-01-01"
  ),
  reinversionRentaVitalicia: referencia(
    LIRPF,
    "a38",
    "art. 38.3 LIRPF y art. 42 RIRPF (exención por reinversión en renta vitalicia mayores de 65 años, máximo 240.000 euros)",
    LEY_26_2014,
    "2015-01-01"
  ),
  seguroColectivoDependencia: referencia(
    LIRPF,
    "a52",
    "art. 52.1.b) último párrafo LIRPF (límite adicional independiente de 5.000 euros anuales para primas de seguros colectivos de dependencia)",
    "BOE-A-2012-15650",
    "2013-01-01"
  ),
  previsionSocialDiscapacidad: referencia(
    LIRPF,
    "a53",
    "art. 53 LIRPF (reducciones por aportaciones a sistemas de previsión social a favor de personas con discapacidad: 24.250 / 10.000 euros)",
    LIRPF.norma,
    "2007-01-01"
  ),
  patrimonioProtegidoDiscapacidad: referencia(
    LIRPF,
    "a54",
    "art. 54 LIRPF (reducciones por aportaciones a patrimonios protegidos de personas con discapacidad: 10.000 / 24.250 euros)",
    LIRPF.norma,
    "2007-01-01"
  ),
  mutualidadDeportistas: referencia(
    LIRPF,
    "da-11",
    "disp. adic. 11.ª LIRPF (mutualidad de previsión social de deportistas profesionales y de alto nivel: 24.250 euros)",
    LIRPF.norma,
    "2007-01-01"
  ),
  rendimientosCapitalMobiliario2007: referencia(
    LIRPF,
    "a25",
    "art. 25 LIRPF (rendimientos íntegros del capital mobiliario)",
    LIRPF.norma,
    "2007-01-01"
  ),
  exencionDividendos2007: referencia(
    LIRPF,
    "a7",
    "art. 7.y) LIRPF (dividendos y participaciones en beneficios exentos hasta 1.500 euros anuales)",
    LIRPF.norma,
    "2007-01-01"
  ),
  exencionDividendosSuprimida: referencia(
    LIRPF,
    "a7",
    "art. 7.y) LIRPF (exención de dividendos suprimida)",
    LEY_26_2014,
    "2015-01-01"
  ),
  rendimientosCapitalMobiliario2015: referencia(
    LIRPF,
    "a25",
    "art. 25 LIRPF (rendimientos íntegros del capital mobiliario)",
    LEY_26_2014,
    "2015-01-01"
  ),
  gastosCapitalMobiliario2007: referencia(
    LIRPF,
    "a26",
    "art. 26 LIRPF (gastos deducibles; reducción del 40 por ciento)",
    LIRPF.norma,
    "2007-01-01"
  ),
  gastosCapitalMobiliario2015: referencia(
    LIRPF,
    "a26",
    "art. 26 LIRPF (gastos deducibles; reducción del 30 por ciento, base máxima 300.000 euros)",
    LEY_26_2014,
    "2015-01-01"
  ),
  actividadesReglasGenerales: referencia(
    LIRPF,
    "a28",
    "art. 28 LIRPF (rendimiento neto de actividades económicas)",
    LIRPF.norma,
    "2007-01-01"
  ),
  estimacionDirecta2015: referencia(
    LIRPF,
    "a30",
    "art. 30.2.4.ª LIRPF (provisiones y gastos de difícil justificación hasta 2.000 euros)",
    LEY_26_2014,
    "2015-01-01"
  ),
  estimacionDirectaSimplificada2007: referencia(
    RIRPF,
    "a30",
    "art. 30.2.ª RIRPF (5 por ciento del rendimiento neto)",
    RIRPF.norma,
    "2007-04-01"
  ),
  estimacionDirectaSimplificada2015: referencia(
    RIRPF,
    "a30",
    "art. 30.2.ª RIRPF (5 por ciento con un máximo de 2.000 euros)",
    "BOE-A-2015-7770",
    "2015-01-01"
  ),
  gastosDificilJustificacion2023: referencia(
    LIRPF,
    "da-12",
    "disp. adic. 56.ª LIRPF (7 por ciento en 2023)",
    LEY_31_2022,
    "2023-01-01"
  ),
  imputacionRentas2007: referencia(
    LIRPF,
    "a85",
    "art. 85.1 LIRPF (2 por ciento; 1,1 por ciento si la revisión entró en vigor desde 1994)",
    LIRPF.norma,
    "2007-01-01"
  ),
  imputacionRentas2015: referencia(
    LIRPF,
    "a85",
    "art. 85.1 LIRPF (2 por ciento; 1,1 por ciento si la revisión entró en vigor en el período o en los diez anteriores)",
    LEY_26_2014,
    "2015-01-01"
  ),
  valorInmueblesPatrimonio: referencia(
    LEY_PATRIMONIO,
    "a10",
    "art. 10.Uno Ley 19/1991 (mayor de valor catastral, comprobado o de adquisición)",
    LEY_PATRIMONIO.norma,
    "1992-01-01"
  ),
  imputacionRentas2023: referencia(
    LIRPF,
    "da-10",
    "disp. adic. 55.ª LIRPF (1,1 por ciento si la revisión entró en vigor desde 2012; ejercicio 2023)",
    LEY_31_2022,
    "2023-01-01"
  ),
  imputacionRentas2024: referencia(
    LIRPF,
    "da-10",
    "disp. adic. 55.ª LIRPF según el Real Decreto-ley 9/2024 (en vigor a 31-12-2024; derogado el 22-01-2025)",
    "BOE-A-2024-26915",
    "2024-01-01"
  ),
  imputacionRentas2025: referencia(
    LIRPF,
    "da-10",
    "disp. adic. 55.ª LIRPF según el Real Decreto-ley 16/2025 (en vigor a 31-12-2025; derogado el 27-01-2026)",
    "BOE-A-2025-26458",
    "2025-01-01"
  ),
  imputacionRentas2026: referencia(
    LIRPF,
    "da-10",
    "disp. adic. 55.ª LIRPF según el Real Decreto-ley 29/2026 (ejercicios 2023 a 2026)",
    RDL_29_2026,
    "2026-01-01"
  ),
  previsionSocialConyuge2007: referencia(
    LIRPF,
    "a51",
    "art. 51.7 LIRPF (aportaciones a favor del cónyuge, máximo 2.000 euros)",
    LIRPF.norma,
    "2007-01-01"
  ),
  previsionSocialConyuge2013: referencia(
    LIRPF,
    "a51",
    "art. 51.7 LIRPF (aportaciones a favor del cónyuge, máximo 2.000 euros)",
    "BOE-A-2011-13242",
    "2013-01-01"
  ),
  previsionSocialConyuge2015: referencia(
    LIRPF,
    "a51",
    "art. 51.7 LIRPF (aportaciones a favor del cónyuge, máximo 2.500 euros)",
    LEY_26_2014,
    "2015-01-01"
  ),
  previsionSocialConyuge2021: referencia(
    LIRPF,
    "a51",
    "art. 51.7 LIRPF (aportaciones a favor del cónyuge, máximo 1.000 euros)",
    "BOE-A-2020-17339",
    "2021-01-01"
  ),
  previsionSocialConyuge2022: referencia(
    LIRPF,
    "a51",
    "art. 51.7 LIRPF (aportaciones a favor del cónyuge, máximo 1.000 euros)",
    "BOE-A-2021-21653",
    "2022-01-01"
  ),
  limitePrevision2007: referencia(
    LIRPF,
    "a52",
    "art. 52 LIRPF (30 o 50 por ciento; 10.000 o 12.500 euros)",
    LIRPF.norma,
    "2007-01-01"
  ),
  limitePrevision2013: referencia(
    LIRPF,
    "a52",
    "art. 52 LIRPF (30 o 50 por ciento; 10.000 o 12.500 euros)",
    "BOE-A-2011-13242",
    "2013-01-01"
  ),
  limitePrevision2015: referencia(
    LIRPF,
    "a52",
    "art. 52 LIRPF (30 por ciento; 8.000 euros)",
    LEY_26_2014,
    "2015-01-01"
  ),
  limitePrevision2021: referencia(
    LIRPF,
    "a52",
    "art. 52 LIRPF (30 por ciento; 2.000 euros más 8.000 de contribuciones empresariales)",
    "BOE-A-2020-17339",
    "2021-01-01"
  ),
  limitePrevision2022: referencia(
    LIRPF,
    "a52",
    "art. 52 LIRPF (30 por ciento; 1.500 euros más 8.500 por contribuciones empresariales o aportaciones del trabajador no superiores a ellas)",
    "BOE-A-2021-21653",
    "2022-01-01"
  ),
  limitePrevisionLey12_2022: referencia(
    LIRPF,
    "a52",
    "art. 52 LIRPF (coeficientes 2,5/2/1,5/1 e incremento de 4.250 euros; en vigor el 2-7-2022)",
    "BOE-A-2022-10852",
    "2022-07-02"
  ),
  limitePrevision2023: referencia(
    LIRPF,
    "a52",
    "art. 52 LIRPF (30 por ciento; 1.500 euros más 8.500 según cuadro de aportación máxima del trabajador, y 4.250 de autónomos)",
    LEY_31_2022,
    "2023-01-01"
  ),
  excesosPrevision2007: referencia(
    RIRPF,
    "a51",
    "art. 51 RIRPF (excesos de años anteriores, en primer lugar)",
    RIRPF.norma,
    "2007-04-01"
  ),
  excesosPrevision2021: referencia(
    RIRPF,
    "a51",
    "art. 51 RIRPF (excesos con los límites de cada aportación; procedencia proporcional entre aportaciones del contribuyente y contribuciones del promotor)",
    "BOE-A-2021-17046",
    "2021-10-21"
  ),
  excesosPrevision2022: referencia(
    RIRPF,
    "a51",
    "art. 51 RIRPF (excesos de años anteriores, en primer lugar)",
    "BOE-A-2021-17046",
    "2022-01-01"
  ),
  excesosPrevisionTransitorio2016a2020: referencia(
    RIRPF,
    "dt-2",
    "disp. trans. 19.ª RIRPF (excesos de 2016 a 2020: contribuciones del promotor hasta su importe, el resto aportaciones del contribuyente)",
    "BOE-A-2021-17046",
    "2021-10-21"
  ),
  excesosPrevision2023: referencia(
    RIRPF,
    "a51",
    "art. 51 RIRPF (excesos con el límite total incrementado del art. 52.1.b)",
    "BOE-A-2022-23042",
    "2023-01-01"
  ),
} as const

const MANUAL_2025 = "Manual práctico de Renta 2025. Parte 1 (AEAT)"
const FUENTE_MANUAL_2025 = "docs/fuentes/aeat/manual-renta-2025-parte-1.md"

const testigo = (ubicacion: string): TestigoAeat => ({
  manual: MANUAL_2025,
  ubicacion,
  fuente: FUENTE_MANUAL_2025,
})

export const TESTIGOS_AEAT = {
  integracionCompensacion: testigo(
    "Capítulo 12. Integración y compensación de rentas, págs. 822-832 (reglas y caso práctico)"
  ),
  baseLiquidableOrden: testigo(
    "Capítulo 13. Base liquidable, págs. 833-836 (orden de reducciones y tributación conjunta)"
  ),
  limitePrevisionRendimientos: testigo(
    "Capítulo 13. Base liquidable, pág. 849 (rendimiento neto del trabajo del art. 19 y de actividades antes del art. 32)"
  ),
  gastosFinanciacionPendientesPrimero: testigo(
    "Capítulo 4. Rendimientos del capital inmobiliario, págs. 274-275 (excesos pendientes con prioridad)"
  ),
  reduccionesArrendamiento2025: testigo(
    "Capítulo 4. Rendimientos del capital inmobiliario, págs. 287-290 (cuadro de reducciones, irregulares tras la reducción por vivienda, mínimo por parentesco tras reducciones)"
  ),
  casoParentesco: testigo(
    "Capítulo 4. Rendimientos del capital inmobiliario, págs. 303-304 (vivienda arrendada a un familiar)"
  ),
  imputacionRentas2025: testigo(
    "Capítulo 10. Imputación de rentas inmobiliarias, págs. 626-629 (1,1 por ciento en 2023, 2024 y 2025)"
  ),
  estimacionDirectaSimplificada: testigo(
    "Capítulo 7. Estimación directa simplificada, pág. 449 (5 por ciento actividad por actividad, 2.000 euros para el conjunto)"
  ),
} as const

const parametro = <T>(
  valor: T,
  referencias: ReadonlyArray<ReferenciaBoe>,
  {
    verificacion = verificadoBoe,
    testigos = [],
    notas = [],
  }: {
    readonly verificacion?: Verificacion
    readonly testigos?: ReadonlyArray<TestigoAeat>
    readonly notas?: ReadonlyArray<string>
  } = {}
): ParametroNormativo<T> => ({
  valor,
  referencias,
  verificacion,
  testigos,
  notas,
})

/** Plazo de compensación de saldos negativos, pérdidas y excesos de gastos. */
export const ANIOS_COMPENSACION_SALDOS_NEGATIVOS = 4
/** Plazo de reducción de excesos de aportaciones a previsión social (art. 52.2). */
export const ANIOS_EXCESOS_PREVISION_SOCIAL = 5

// --- Integración de ganancias y pérdidas patrimoniales (arts. 45 y 46) ---

export type ReglaIntegracionTransmisiones =
  | "transmisiones-al-ahorro"
  | "solo-transmisiones-de-mas-de-un-anio-al-ahorro"

export const reglaIntegracionTransmisiones = (
  anio: AnioFiscal
): ParametroNormativo<ReglaIntegracionTransmisiones> => {
  if (anio === 2012) {
    return parametro("transmisiones-al-ahorro", [
      REFERENCIAS.rentaGeneral,
      REFERENCIAS.rentaAhorro2009,
    ])
  }
  if (anio <= 2014) {
    return parametro("solo-transmisiones-de-mas-de-un-anio-al-ahorro", [
      REFERENCIAS.rentaGeneral,
      REFERENCIAS.rentaAhorro2013,
      REFERENCIAS.computoPlazosCivil,
    ])
  }
  return parametro("transmisiones-al-ahorro", [
    REFERENCIAS.rentaGeneral,
    REFERENCIAS.rentaAhorro2015,
  ])
}

/**
 * Participación que se presume cuando la vinculación con la entidad no se
 * define por la relación socio-entidad (art. 46.a LIRPF): 5 por ciento hasta
 * 2014 y 25 por ciento desde 2015.
 */
export const participacionPresuntaEntidadVinculada = (
  anio: AnioFiscal
): ParametroNormativo<Decimal> =>
  anio <= 2014
    ? parametro(new Decimal("0.05"), [REFERENCIAS.rentaAhorro2009])
    : parametro(new Decimal("0.25"), [REFERENCIAS.rentaAhorro2015])

// --- Integración y compensación (arts. 48 y 49, DA 12.ª y DT 7.ª) ---

/** Último ejercicio en que pueden quedar partidas de 2013-2014 (DT 7.ª). */
const ULTIMO_EJERCICIO_TRANSITORIO_2015 = 2018

export interface RegimenCompensacionGeneral {
  /** Límite de compensación del saldo negativo de ganancias y pérdidas contra rendimientos. */
  readonly porcentajeLimite: Decimal
  /**
   * DT 7.ª.6 (2013-2014): pérdidas de 2009-2012 compensables con el 25 por
   * ciento, sin que la suma con las nuevas exceda ese 25 por ciento.
   */
  readonly porcentajePerdidasHasta2012: Decimal | undefined
  /**
   * DT 7.ª.6 (2015-2018): la parte del saldo negativo de 2013-2014 derivada
   * de transmisiones se compensa con el saldo de ganancias del ahorro.
   */
  readonly transmisiones2013y2014AlAhorro: boolean
}

export const regimenCompensacionGeneral = (
  anio: AnioFiscal
): ParametroNormativo<RegimenCompensacionGeneral> => {
  if (anio === 2012) {
    return parametro(
      {
        porcentajeLimite: new Decimal("0.25"),
        porcentajePerdidasHasta2012: undefined,
        transmisiones2013y2014AlAhorro: false,
      },
      [REFERENCIAS.compensacionGeneral2007]
    )
  }
  if (anio <= 2014) {
    return parametro(
      {
        porcentajeLimite: new Decimal("0.10"),
        porcentajePerdidasHasta2012: new Decimal("0.25"),
        transmisiones2013y2014AlAhorro: false,
      },
      [REFERENCIAS.compensacionGeneral2013, REFERENCIAS.partidasPendientes2013]
    )
  }
  const transitorio = anio <= ULTIMO_EJERCICIO_TRANSITORIO_2015
  return parametro(
    {
      porcentajeLimite: new Decimal("0.25"),
      porcentajePerdidasHasta2012: undefined,
      transmisiones2013y2014AlAhorro: transitorio,
    },
    transitorio
      ? [
          REFERENCIAS.compensacionGeneral2015,
          REFERENCIAS.partidasPendientes2015,
        ]
      : [REFERENCIAS.compensacionGeneral2015],
    { testigos: [TESTIGOS_AEAT.integracionCompensacion] }
  )
}

export interface RegimenCompensacionAhorro {
  /** Porcentaje de compensación cruzada entre rendimientos y ganancias del ahorro. */
  readonly porcentajeCruzado: Decimal
  /**
   * DT 7.ª.7: los saldos negativos del ahorro anteriores a este ejercicio de
   * origen solo se compensan con su propio componente.
   */
  readonly primerOrigenConCompensacionCruzada: number
}

export const regimenCompensacionAhorro = (
  anio: AnioFiscal
): ParametroNormativo<RegimenCompensacionAhorro> => {
  if (anio <= 2014) {
    return parametro(
      {
        porcentajeCruzado: new Decimal(0),
        primerOrigenConCompensacionCruzada: 2015,
      },
      [REFERENCIAS.compensacionAhorro2007]
    )
  }
  const transitorio: Partial<Record<AnioFiscal, string>> = {
    2015: "0.10",
    2016: "0.15",
    2017: "0.20",
  }
  const porcentajeTransitorio = transitorio[anio]
  if (porcentajeTransitorio !== undefined) {
    return parametro(
      {
        porcentajeCruzado: new Decimal(porcentajeTransitorio),
        primerOrigenConCompensacionCruzada: 2015,
      },
      [
        REFERENCIAS.compensacionAhorro2015,
        REFERENCIAS.porcentajeCompensacionAhorroTransitorio,
        REFERENCIAS.partidasPendientes2015,
      ]
    )
  }
  return parametro(
    {
      porcentajeCruzado: new Decimal("0.25"),
      primerOrigenConCompensacionCruzada: 2015,
    },
    anio <= ULTIMO_EJERCICIO_TRANSITORIO_2015
      ? [REFERENCIAS.compensacionAhorro2015, REFERENCIAS.partidasPendientes2015]
      : [REFERENCIAS.compensacionAhorro2015],
    { testigos: [TESTIGOS_AEAT.integracionCompensacion] }
  )
}

// --- Capital inmobiliario (arts. 22 a 24) ---

export const referenciasGastosInmobiliario = (
  anio: AnioFiscal
): ReadonlyArray<ReferenciaBoe> => {
  if (anio <= 2014) {
    return [
      REFERENCIAS.rendimientosIntegrosInmobiliario,
      REFERENCIAS.gastosInmobiliario2011,
    ]
  }
  if (anio <= 2021) {
    return [
      REFERENCIAS.rendimientosIntegrosInmobiliario,
      REFERENCIAS.gastosInmobiliario2015,
    ]
  }
  return [
    REFERENCIAS.rendimientosIntegrosInmobiliario,
    REFERENCIAS.gastosInmobiliario2021,
  ]
}

export type RegimenReduccionArrendamientoVivienda =
  | {
      /** 2011-2014: 60 por ciento sobre el rendimiento neto, positivo o negativo; 100 si arrendatario joven. */
      readonly _tag: "Reduccion60O100SobreRendimientoNeto"
      readonly porcentajeGeneral: Decimal
      readonly porcentajeArrendatarioJoven: Decimal
    }
  | {
      /** 2015-2023 y contratos anteriores al 26-05-2023: 60 por ciento del rendimiento neto positivo. */
      readonly _tag: "Reduccion60SobreRendimientoPositivo"
      readonly porcentaje: Decimal
    }
  | {
      /** Contratos desde el 26-05-2023 (ejercicios 2024 a 2026): 90/70/60/50 por ciento. */
      readonly _tag: "ReduccionEscalonadaLey12_2023"
    }
  | {
      /** Contratos posteriores al 1-12-2026: régimen del Real Decreto-ley 29/2026, no modelado. */
      readonly _tag: "RegimenRealDecretoLey29_2026"
    }

/** Fecha de entrada en vigor de la Ley 12/2023 (publicada el 25-05-2023). */
export const ENTRADA_EN_VIGOR_LEY_12_2023 = "2023-05-26"
/** Último día de celebración cubierto por la DT 38.ª.2. */
export const LIMITE_CONTRATOS_DT_38_2 = "2026-12-01"

export const regimenReduccionArrendamientoVivienda = (
  anio: AnioFiscal,
  fechaCelebracionContrato: string
): ParametroNormativo<RegimenReduccionArrendamientoVivienda> => {
  if (anio <= 2014) {
    return parametro(
      {
        _tag: "Reduccion60O100SobreRendimientoNeto",
        porcentajeGeneral: new Decimal("0.60"),
        porcentajeArrendatarioJoven: new Decimal(1),
      },
      [
        REFERENCIAS.gastosInmobiliario2011,
        REFERENCIAS.arrendatariosJovenesTransitorio,
        REFERENCIAS.incrementoArrendatarioJovenRendimientoNegativo,
      ]
    )
  }
  if (anio <= 2023) {
    return parametro(
      {
        _tag: "Reduccion60SobreRendimientoPositivo",
        porcentaje: new Decimal("0.60"),
      },
      anio <= 2021
        ? [REFERENCIAS.gastosInmobiliario2015]
        : [REFERENCIAS.gastosInmobiliario2021]
    )
  }
  if (fechaCelebracionContrato < ENTRADA_EN_VIGOR_LEY_12_2023) {
    return parametro(
      {
        _tag: "Reduccion60SobreRendimientoPositivo",
        porcentaje: new Decimal("0.60"),
      },
      [
        REFERENCIAS.arrendamientoViviendaTransitorio2024,
        REFERENCIAS.gastosInmobiliario2021,
      ],
      { testigos: [TESTIGOS_AEAT.reduccionesArrendamiento2025] }
    )
  }
  if (anio === 2026 && fechaCelebracionContrato > LIMITE_CONTRATOS_DT_38_2) {
    return parametro({ _tag: "RegimenRealDecretoLey29_2026" }, [
      REFERENCIAS.arrendamientoVivienda2026,
      REFERENCIAS.arrendamientoViviendaTransitorio2026,
    ])
  }
  return parametro(
    { _tag: "ReduccionEscalonadaLey12_2023" },
    anio === 2026
      ? [
          REFERENCIAS.gastosInmobiliario2024,
          REFERENCIAS.arrendamientoViviendaTransitorio2026,
        ]
      : [REFERENCIAS.gastosInmobiliario2024],
    { testigos: [TESTIGOS_AEAT.reduccionesArrendamiento2025] }
  )
}

export const PORCENTAJES_LEY_12_2023 = {
  zonaTensionadaConRebaja: new Decimal("0.90"),
  incrementada: new Decimal("0.70"),
  rehabilitacion: new Decimal("0.60"),
  general: new Decimal("0.50"),
} as const

export interface ReduccionRendimientosIrregulares {
  readonly porcentaje: Decimal
  /** Base máxima anual de la reducción (300.000 euros desde 2015). */
  readonly baseMaximaCentimos: Centimos | undefined
}

export const reduccionIrregularesCapitalInmobiliario = (
  anio: AnioFiscal
): ParametroNormativo<ReduccionRendimientosIrregulares> =>
  anio <= 2014
    ? parametro(
        { porcentaje: new Decimal("0.40"), baseMaximaCentimos: undefined },
        [REFERENCIAS.gastosInmobiliario2011]
      )
    : parametro(
        { porcentaje: new Decimal("0.30"), baseMaximaCentimos: 30_000_000 },
        referenciasGastosInmobiliario(anio),
        { testigos: [TESTIGOS_AEAT.reduccionesArrendamiento2025] }
      )

/** Coeficiente de amortización de inmuebles arrendados (art. 23.1.b LIRPF y 14.2.a RIRPF). */
export const coeficienteAmortizacionInmuebles = (
  anio: AnioFiscal
): ParametroNormativo<Decimal> =>
  parametro(new Decimal("0.03"), [
    ...referenciasGastosInmobiliario(anio),
    REFERENCIAS.amortizacionInmuebles,
  ])

// --- Capital mobiliario (arts. 25 y 26) ---

export const referenciasCapitalMobiliario = (
  anio: AnioFiscal
): ReadonlyArray<ReferenciaBoe> =>
  anio <= 2014
    ? [
        REFERENCIAS.rendimientosCapitalMobiliario2007,
        REFERENCIAS.gastosCapitalMobiliario2007,
      ]
    : [
        REFERENCIAS.rendimientosCapitalMobiliario2015,
        REFERENCIAS.gastosCapitalMobiliario2015,
      ]

/**
 * Límite anual de la exención de dividendos y participaciones en beneficios
 * del art. 25.1.a) y b) (art. 7.y LIRPF): 1.500 euros hasta 2014; suprimida
 * desde 2015 por la Ley 26/2014.
 */
export const limiteExencionDividendos = (
  anio: AnioFiscal
): ParametroNormativo<Centimos | undefined> =>
  anio <= 2014
    ? parametro<Centimos | undefined>(150_000, [
        REFERENCIAS.exencionDividendos2007,
      ])
    : parametro<Centimos | undefined>(undefined, [
        REFERENCIAS.exencionDividendosSuprimida,
      ])

export const reduccionIrregularesCapitalMobiliario = (
  anio: AnioFiscal
): ParametroNormativo<ReduccionRendimientosIrregulares> =>
  anio <= 2014
    ? parametro(
        { porcentaje: new Decimal("0.40"), baseMaximaCentimos: undefined },
        [REFERENCIAS.gastosCapitalMobiliario2007]
      )
    : parametro(
        { porcentaje: new Decimal("0.30"), baseMaximaCentimos: 30_000_000 },
        [REFERENCIAS.gastosCapitalMobiliario2015]
      )

// --- Actividades económicas en estimación directa simplificada ---

export interface ProvisionesYGastosDificilJustificacion {
  readonly porcentaje: Decimal
  readonly topeAnualCentimos: Centimos | undefined
}

export const provisionesYGastosDificilJustificacion = (
  anio: AnioFiscal
): ParametroNormativo<ProvisionesYGastosDificilJustificacion> => {
  if (anio <= 2014) {
    return parametro(
      { porcentaje: new Decimal("0.05"), topeAnualCentimos: undefined },
      [
        REFERENCIAS.actividadesReglasGenerales,
        REFERENCIAS.estimacionDirectaSimplificada2007,
      ]
    )
  }
  const comunes = [
    REFERENCIAS.actividadesReglasGenerales,
    REFERENCIAS.estimacionDirecta2015,
    REFERENCIAS.estimacionDirectaSimplificada2015,
  ]
  if (anio === 2023) {
    return parametro(
      { porcentaje: new Decimal("0.07"), topeAnualCentimos: 200_000 },
      [...comunes, REFERENCIAS.gastosDificilJustificacion2023]
    )
  }
  return parametro(
    { porcentaje: new Decimal("0.05"), topeAnualCentimos: 200_000 },
    comunes,
    {
      testigos:
        anio === 2025 ? [TESTIGOS_AEAT.estimacionDirectaSimplificada] : [],
    }
  )
}

// --- Imputación de rentas inmobiliarias (art. 85 y DA 55.ª) ---

export type RevisionValorCatastral =
  | { readonly _tag: "SinRevisionColectiva" }
  | {
      readonly _tag: "RevisionColectiva"
      /** Año en que entraron en vigor los valores revisados, modificados o determinados. */
      readonly anioEntradaEnVigor: number
    }

const DA_55_POR_EJERCICIO: Partial<Record<AnioFiscal, ReferenciaBoe>> = {
  2023: REFERENCIAS.imputacionRentas2023,
  2024: REFERENCIAS.imputacionRentas2024,
  2025: REFERENCIAS.imputacionRentas2025,
  2026: REFERENCIAS.imputacionRentas2026,
}

export const NOTA_DA_55_DEROGADA_TRAS_EL_DEVENGO =
  "La redacción de la disp. adic. 55.ª que cubre este ejercicio estaba en vigor a su devengo (art. 12.2 LIRPF) y se derogó después por no convalidación; el Manual AEAT 2025 la aplica a 2024 y 2025."

export const porcentajeImputacionConValorCatastral = (
  anio: AnioFiscal,
  revision: RevisionValorCatastral
): ParametroNormativo<Decimal> => {
  const general = new Decimal("0.02")
  const reducido = new Decimal("0.011")

  if (anio <= 2014) {
    const reducidoAplica =
      revision._tag === "RevisionColectiva" &&
      revision.anioEntradaEnVigor >= 1994
    return parametro(reducidoAplica ? reducido : general, [
      REFERENCIAS.imputacionRentas2007,
    ])
  }

  const dentroDeDiezPeriodos =
    revision._tag === "RevisionColectiva" &&
    revision.anioEntradaEnVigor >= anio - 10 &&
    revision.anioEntradaEnVigor <= anio
  const disposicionAdicional55 = DA_55_POR_EJERCICIO[anio]

  if (dentroDeDiezPeriodos || disposicionAdicional55 === undefined) {
    return parametro(dentroDeDiezPeriodos ? reducido : general, [
      REFERENCIAS.imputacionRentas2015,
    ])
  }

  const desde2012 =
    revision._tag === "RevisionColectiva" &&
    revision.anioEntradaEnVigor >= 2012 &&
    revision.anioEntradaEnVigor <= anio
  const derogadaTrasElDevengo = anio === 2024 || anio === 2025

  return parametro(
    desde2012 ? reducido : general,
    [REFERENCIAS.imputacionRentas2015, disposicionAdicional55],
    {
      testigos:
        desde2012 && derogadaTrasElDevengo
          ? [TESTIGOS_AEAT.imputacionRentas2025]
          : [],
      notas:
        desde2012 && derogadaTrasElDevengo
          ? [NOTA_DA_55_DEROGADA_TRAS_EL_DEVENGO]
          : [],
    }
  )
}

export const imputacionSinValorCatastral = (
  anio: AnioFiscal
): ParametroNormativo<{
  readonly porcentaje: Decimal
  readonly fraccionBase: Decimal
}> =>
  parametro(
    { porcentaje: new Decimal("0.011"), fraccionBase: new Decimal("0.50") },
    anio <= 2014
      ? [REFERENCIAS.imputacionRentas2007, REFERENCIAS.valorInmueblesPatrimonio]
      : [REFERENCIAS.imputacionRentas2015],
    { testigos: anio === 2025 ? [TESTIGOS_AEAT.imputacionRentas2025] : [] }
  )

// --- Reducciones de la base imponible (arts. 50 a 55, 61 bis y 84) ---

export type ReduccionBaseImponible =
  | "tributacion-conjunta"
  | "prevision-social"
  | "prevision-social-conyuge"
  | "prevision-discapacidad"
  | "patrimonio-protegido"
  | "pensiones-compensatorias"
  | "mutualidad-deportistas"
  | "partidos-politicos"

export interface OrdenReducciones {
  readonly orden: ReadonlyArray<ReduccionBaseImponible>
  /** Reducciones cuyo remanente minora la base imponible del ahorro. */
  readonly conRemanenteEnAhorro: ReadonlyArray<ReduccionBaseImponible>
}

/**
 * Orden legal de las reducciones de la base imponible (arts. 50 a 55, 61 bis,
 * 84.2 y DA 11.ª LIRPF).
 */
export const ordenReducciones = (
  anio: AnioFiscal
): ParametroNormativo<OrdenReducciones> =>
  anio <= 2014
    ? parametro(
        {
          orden: [
            "tributacion-conjunta",
            "prevision-social",
            "prevision-social-conyuge",
            "prevision-discapacidad",
            "patrimonio-protegido",
            "pensiones-compensatorias",
            "mutualidad-deportistas",
            "partidos-politicos",
          ],
          conRemanenteEnAhorro: [
            "tributacion-conjunta",
            "pensiones-compensatorias",
            "partidos-politicos",
          ],
        },
        [REFERENCIAS.baseLiquidable2008, REFERENCIAS.tributacionConjunta]
      )
    : parametro(
        {
          orden: [
            "tributacion-conjunta",
            "prevision-social",
            "prevision-social-conyuge",
            "prevision-discapacidad",
            "patrimonio-protegido",
            "pensiones-compensatorias",
            "mutualidad-deportistas",
          ],
          conRemanenteEnAhorro: [
            "tributacion-conjunta",
            "pensiones-compensatorias",
          ],
        },
        [REFERENCIAS.baseLiquidable2015, REFERENCIAS.tributacionConjunta],
        { testigos: [TESTIGOS_AEAT.baseLiquidableOrden] }
      )

export type ModalidadUnidadFamiliar = "biparental" | "monoparental"

export const reduccionTributacionConjunta = (
  modalidad: ModalidadUnidadFamiliar
): ParametroNormativo<Centimos> =>
  parametro(
    modalidad === "biparental" ? 340_000 : 215_000,
    [REFERENCIAS.tributacionConjunta],
    { testigos: [TESTIGOS_AEAT.baseLiquidableOrden] }
  )

export const limiteCuotasPartidosPoliticos = (
  anio: AnioFiscal
): ParametroNormativo<Centimos | undefined> =>
  anio <= 2014
    ? parametro(60_000, [
        REFERENCIAS.partidosPoliticos,
        REFERENCIAS.baseLiquidable2008,
      ])
    : parametro(undefined, [REFERENCIAS.partidosPoliticosSuprimido])

export interface LimiteAportacionesConyuge {
  readonly limiteCentimos: Centimos
  readonly umbralRendimientosConyugeCentimos: Centimos
}

export const limiteAportacionesConyuge = (
  anio: AnioFiscal
): ParametroNormativo<LimiteAportacionesConyuge> => {
  const umbralRendimientosConyugeCentimos = 800_000
  const [limiteCentimos, referenciaAplicable] =
    anio === 2012
      ? [200_000, REFERENCIAS.previsionSocialConyuge2007]
      : anio <= 2014
        ? [200_000, REFERENCIAS.previsionSocialConyuge2013]
        : anio <= 2020
          ? [250_000, REFERENCIAS.previsionSocialConyuge2015]
          : anio === 2021
            ? [100_000, REFERENCIAS.previsionSocialConyuge2021]
            : [100_000, REFERENCIAS.previsionSocialConyuge2022]

  return parametro({ limiteCentimos, umbralRendimientosConyugeCentimos }, [
    referenciaAplicable,
  ])
}

export type RegimenLimitePrevisionSocial =
  | {
      /** 2012-2020: un único límite absoluto para todas las aportaciones. */
      readonly _tag: "LimiteUnico"
      readonly porcentajeRendimientos: Decimal
      readonly porcentajeRendimientosMayores50: Decimal
      readonly importeCentimos: Centimos
      readonly importeMayores50Centimos: Centimos
    }
  | {
      /** 2021-2026: límite base con incrementos por contribuciones empresariales. */
      readonly _tag: "LimiteConIncrementos"
      readonly porcentajeRendimientos: Decimal
      readonly importeBaseCentimos: Centimos
      readonly incrementoEmpresarialCentimos: Centimos
      /** Cómo cualifican para el incremento las aportaciones del trabajador al mismo instrumento. */
      readonly aportacionTrabajador:
        | "no-cualifica"
        | "hasta-la-contribucion-empresarial"
        | "cuadro-ley-31-2022"
      /** Incremento propio de autónomos (art. 52.1.b.2.º, desde 2023). */
      readonly incrementoAutonomosCentimos: Centimos | undefined
    }

export const NOTA_LIMITE_PREVISION_2022 =
  "En 2022 concurren dos redacciones del art. 52.1.b): la de la Ley 22/2021 (efectos desde 1-1-2022) y la de la Ley 12/2022 (en vigor el 2-7-2022, sin cláusula de efectos). Por el art. 10.2 LGT se aplica la primera; falta cotejarlo con el Manual AEAT 2022."

export const regimenLimitePrevisionSocial = (
  anio: AnioFiscal
): ParametroNormativo<RegimenLimitePrevisionSocial> => {
  const porcentaje30 = new Decimal("0.30")
  if (anio <= 2014) {
    return parametro(
      {
        _tag: "LimiteUnico",
        porcentajeRendimientos: porcentaje30,
        porcentajeRendimientosMayores50: new Decimal("0.50"),
        importeCentimos: 1_000_000,
        importeMayores50Centimos: 1_250_000,
      },
      [
        anio === 2012
          ? REFERENCIAS.limitePrevision2007
          : REFERENCIAS.limitePrevision2013,
      ]
    )
  }
  if (anio <= 2020) {
    return parametro(
      {
        _tag: "LimiteUnico",
        porcentajeRendimientos: porcentaje30,
        porcentajeRendimientosMayores50: porcentaje30,
        importeCentimos: 800_000,
        importeMayores50Centimos: 800_000,
      },
      [REFERENCIAS.limitePrevision2015]
    )
  }
  if (anio === 2021) {
    return parametro(
      {
        _tag: "LimiteConIncrementos",
        porcentajeRendimientos: porcentaje30,
        importeBaseCentimos: 200_000,
        incrementoEmpresarialCentimos: 800_000,
        aportacionTrabajador: "no-cualifica",
        incrementoAutonomosCentimos: undefined,
      },
      [REFERENCIAS.limitePrevision2021]
    )
  }
  if (anio === 2022) {
    return parametro(
      {
        _tag: "LimiteConIncrementos",
        porcentajeRendimientos: porcentaje30,
        importeBaseCentimos: 150_000,
        incrementoEmpresarialCentimos: 850_000,
        aportacionTrabajador: "hasta-la-contribucion-empresarial",
        incrementoAutonomosCentimos: undefined,
      },
      [
        REFERENCIAS.limitePrevision2022,
        REFERENCIAS.limitePrevisionLey12_2022,
        REFERENCIAS.ambitoTemporalNormasTributarias,
      ],
      { verificacion: pendienteVerificacion(NOTA_LIMITE_PREVISION_2022) }
    )
  }
  return parametro(
    {
      _tag: "LimiteConIncrementos",
      porcentajeRendimientos: porcentaje30,
      importeBaseCentimos: 150_000,
      incrementoEmpresarialCentimos: 850_000,
      aportacionTrabajador: "cuadro-ley-31-2022",
      incrementoAutonomosCentimos: 425_000,
    },
    [REFERENCIAS.limitePrevision2023],
    {
      testigos:
        anio === 2025 ? [TESTIGOS_AEAT.limitePrevisionRendimientos] : [],
    }
  )
}

/**
 * Aportación máxima del trabajador al mismo instrumento que cualifica para
 * el incremento (cuadro del art. 52.1.b.1.º, Ley 31/2022): multiplicador 2,5
 * hasta 500 euros, 1.250 euros más 0,25 del exceso hasta 1.500 euros y 1 por
 * encima; siempre 1 si los rendimientos íntegros del trabajo procedentes de
 * la empresa superan 60.000 euros. Las fracciones de céntimo se descartan:
 * la aportación cualifica mientras no supere el resultado del cuadro.
 */
/** Rendimientos íntegros del trabajo de la empresa por encima de los cuales el multiplicador es 1 (art. 52.1.b.1.º, Ley 31/2022). */
export const UMBRAL_RENDIMIENTOS_EMPRESA_LEY_31_2022: Centimos = 6_000_000

export const aportacionMaximaTrabajadorLey31_2022 = (
  contribucionEmpresarial: Centimos,
  rendimientosTrabajoEmpresaSuperan60000: boolean
): Centimos => {
  if (
    rendimientosTrabajoEmpresaSuperan60000 ||
    contribucionEmpresarial > 150_000
  ) {
    return contribucionEmpresarial
  }
  const resultado =
    contribucionEmpresarial <= 50_000
      ? new Decimal(contribucionEmpresarial).mul("2.5")
      : new Decimal(contribucionEmpresarial - 50_000).mul("0.25").plus(125_000)

  return resultado.toDecimalPlaces(0, Decimal.ROUND_DOWN).toNumber()
}

export type ReglaExcesosPrevisionSocial =
  | "limites-de-cada-aportacion"
  | "limite-total-incrementado"

export const reglaExcesosPrevisionSocial = (
  anio: AnioFiscal
): ParametroNormativo<ReglaExcesosPrevisionSocial> => {
  if (anio <= 2020) {
    return parametro("limites-de-cada-aportacion", [
      REFERENCIAS.excesosPrevision2007,
    ])
  }
  if (anio === 2021) {
    return parametro("limites-de-cada-aportacion", [
      REFERENCIAS.excesosPrevision2021,
      REFERENCIAS.excesosPrevisionTransitorio2016a2020,
      REFERENCIAS.limitePrevision2021,
    ])
  }
  if (anio === 2022) {
    return parametro("limites-de-cada-aportacion", [
      REFERENCIAS.excesosPrevision2022,
      REFERENCIAS.excesosPrevisionTransitorio2016a2020,
      REFERENCIAS.ambitoTemporalNormasTributarias,
    ])
  }
  return parametro("limite-total-incrementado", [
    REFERENCIAS.excesosPrevision2023,
  ])
}
