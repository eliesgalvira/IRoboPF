/**
 * Procedencia normativa de cada paso del cierre de la cuota diferencial.
 *
 * Cada referencia apunta a un bloque del texto consolidado del BOE (API de
 * datos abiertos) y a la redacción concreta (`redaccion`, el `id_norma` de la
 * versión) cuyo texto se ha leído. `verificado_boe` significa que la cifra o la
 * regla se ha cotejado con ese texto; `pendiente_verificacion`, que procede de
 * un testigo (Manual o algoritmo de la AEAT) o de una interpretación que el BOE
 * no zanja por sí solo. La nota explica cuál.
 */

export type EstadoVerificacion = "verificado_boe" | "pendiente_verificacion"

export interface ReferenciaNormativa {
  readonly _tag: "ReferenciaNormativa"
  readonly norma: string
  readonly precepto: string
  readonly idBoe: string
  readonly bloque: string
  readonly redaccion: string
  readonly efectosDesde: string
  readonly estado: EstadoVerificacion
  readonly nota: string
}

export interface TestigoAeat {
  readonly _tag: "TestigoAeat"
  readonly titulo: string
  readonly referencia: string
}

export interface ProcedenciaPaso {
  readonly referencias: ReadonlyArray<ReferenciaNormativa>
  readonly testigos: ReadonlyArray<TestigoAeat>
  readonly estado: EstadoVerificacion
}

export const urlBloqueConsolidado = (referencia: ReferenciaNormativa) =>
  `https://www.boe.es/datosabiertos/api/legislacion-consolidada/id/${referencia.idBoe}/texto/bloque/${referencia.bloque}`

const LIRPF = "Ley 35/2006, del IRPF"
const ID_LIRPF = "BOE-A-2006-20764"
const RIRPF = "Real Decreto 439/2007, Reglamento del IRPF"
const ID_RIRPF = "BOE-A-2007-6820"

const referencia = ({
  bloque,
  efectosDesde,
  estado = "verificado_boe",
  idBoe,
  nota = "",
  norma,
  precepto,
  redaccion,
}: {
  readonly bloque: string
  readonly efectosDesde: string
  readonly estado?: EstadoVerificacion
  readonly idBoe: string
  readonly nota?: string
  readonly norma: string
  readonly precepto: string
  readonly redaccion: string
}): ReferenciaNormativa => ({
  _tag: "ReferenciaNormativa",
  norma,
  precepto,
  idBoe,
  bloque,
  redaccion,
  efectosDesde,
  estado,
  nota,
})

const lirpf = (
  precepto: string,
  bloque: string,
  redaccion: string,
  efectosDesde: string,
  nota = ""
) =>
  referencia({
    norma: LIRPF,
    idBoe: ID_LIRPF,
    precepto,
    bloque,
    redaccion,
    efectosDesde,
    nota,
  })

const rirpf = (
  precepto: string,
  bloque: string,
  redaccion: string,
  efectosDesde: string,
  nota = ""
) =>
  referencia({
    norma: RIRPF,
    idBoe: ID_RIRPF,
    precepto,
    bloque,
    redaccion,
    efectosDesde,
    nota,
  })

/** Referencias cotejadas con el texto consolidado del BOE. */
export const REFERENCIAS = {
  lirpfArt79Hasta2014: lirpf(
    "art. 79 (cuota diferencial, con la deducción del art. 80 bis)",
    "a79",
    "BOE-A-2008-6994",
    "2008-01-01"
  ),
  lirpfArt79Desde2015: lirpf(
    "art. 79 (cuota diferencial)",
    "a79",
    "BOE-A-2014-12327",
    "2015-01-01"
  ),
  lirpfArt80: lirpf(
    "art. 80 (deducción por doble imposición internacional)",
    "a80",
    "BOE-A-2014-12327",
    "2015-01-01",
    "Los apartados 1 y 2 no cambian desde la redacción original de 2007; la de 2015 sólo modifica el apartado 3."
  ),
  lirpfArt80Bis: lirpf(
    "art. 80 bis (deducción por obtención de rendimientos del trabajo o de actividades económicas)",
    "a80bis",
    "BOE-A-2009-20765",
    "2010-01-01",
    "Suprimido con efectos de 1 de enero de 2015 por la Ley 26/2014 (BOE-A-2014-12327)."
  ),
  lirpfArt81Hasta2017: lirpf(
    "art. 81 (deducción por maternidad)",
    "a81",
    ID_LIRPF,
    "2007-01-01"
  ),
  lirpfArt81Desde2018: lirpf(
    "art. 81 (maternidad e incremento por gastos de custodia)",
    "a81",
    "BOE-A-2018-9268",
    "2018-01-01"
  ),
  lirpfArt81Desde2023: lirpf(
    "art. 81 (maternidad, Ley 31/2022)",
    "a81",
    "BOE-A-2022-22128",
    "2023-01-01"
  ),
  lirpfArt81Bis2015: lirpf(
    "art. 81 bis (familia numerosa o personas con discapacidad a cargo)",
    "a81bis",
    "BOE-A-2015-8469",
    "2015-01-01",
    "Redacción del RDL 1/2015 y la Ley 25/2015, ambas con efectos de 1 de enero de 2015."
  ),
  lirpfArt81Bis2018: lirpf(
    "art. 81 bis (cónyuge con discapacidad e incremento de 600 euros por hijo que exceda del mínimo)",
    "a81bis",
    "BOE-A-2018-9268",
    "2018-07-05",
    "La Ley 6/2018 no fija efectos retroactivos para el apartado 1: rige desde su entrada en vigor."
  ),
  lirpfDa42: lirpf(
    "DA 42.ª (perceptores de prestaciones: sin límite de cotizaciones)",
    "dacuadragesimasegunda",
    "BOE-A-2018-9268",
    "2015-01-01"
  ),
  lirpfArt103Hasta2014: lirpf(
    "art. 103 (devolución del exceso de pagos a cuenta y deducción por maternidad)",
    "a103",
    "BOE-A-2010-19703",
    "2011-01-01"
  ),
  lirpfArt103Desde2015: lirpf(
    "art. 103 (devolución del exceso de pagos a cuenta y deducciones de los arts. 81 y 81 bis)",
    "a103",
    "BOE-A-2014-12327",
    "2015-01-01"
  ),
  lirpfArt101Desde2015: lirpf(
    "art. 101 (escala de retención y porcentajes de pagos a cuenta)",
    "a101",
    "BOE-A-2014-12327",
    "2015-01-01"
  ),
  lirpfArt101Hasta2014: lirpf(
    "art. 101 (porcentajes de pagos a cuenta antes de 2015)",
    "a101",
    "BOE-A-2012-9364",
    "2012-07-15",
    "El RDL 20/2012 eleva los apartados 3 y 5.a) con efectos de 1 de septiembre de 2012."
  ),
  lirpfArt101Desde2021: lirpf(
    "art. 101.1 (escala de retención con tramo del 47 por ciento)",
    "a101",
    "BOE-A-2020-17339",
    "2021-01-01"
  ),
  lirpfArt101Desde2023: lirpf(
    "art. 101.3 y 101.4 (7 por ciento para obras y 15 por ciento por propiedad intelectual de no autor)",
    "a101",
    "BOE-A-2022-22128",
    "2023-01-01"
  ),
  lirpfDa31: lirpf(
    "DA 31.ª (escalas y tipos de retención aplicables en 2015)",
    "datrigesimaprimera",
    "BOE-A-2015-7765",
    "2015-01-01",
    "El RDL 9/2015 fija el corte del 12 de julio de 2015 para la escala y los porcentajes."
  ),
  lirpfDa35: lirpf(
    "DA 35.ª (gravamen complementario y retenciones de 2012 a 2014)",
    "datrigesimaquinta",
    "BOE-A-2013-13616",
    "2014-01-01",
    "Redacción de la Ley 22/2013, que extiende a 2014 la de la Ley 2/2012 (BOE-A-2012-8745)."
  ),
  lirpfDa47: lirpf(
    "DA 47.ª (reducción del trabajo y tipo de retención en 2018 y 2023)",
    "da",
    "BOE-A-2022-22128",
    "2018-07-05"
  ),
  lirpfDa61: lirpf(
    "DA 61.ª (deducción por obtención de rendimientos del trabajo)",
    "da-15",
    "BOE-A-2026-3810",
    "2025-01-01",
    "Ley 5/2025 (BOE-A-2025-15424) para 2025; RDL 5/2026 actualiza las cuantías para 2026."
  ),
  lirpfArt19: lirpf(
    "art. 19.2.f) (otros gastos deducibles)",
    "a19",
    "BOE-A-2014-12327",
    "2015-01-01"
  ),
  lirpfArt20Hasta2014: lirpf(
    "art. 20 (reducción por obtención de rendimientos del trabajo)",
    "a20",
    "BOE-A-2010-19703",
    "2011-01-01"
  ),
  lirpfArt20Desde2015: lirpf(
    "art. 20 (reducción por obtención de rendimientos del trabajo)",
    "a20",
    "BOE-A-2014-12327",
    "2015-01-01"
  ),
  lirpfArt20Desde2018: lirpf(
    "art. 20 (redacción de la Ley 6/2018)",
    "a20",
    "BOE-A-2018-9268",
    "2018-07-05"
  ),
  lirpfArt20Desde2023: lirpf(
    "art. 20 (redacción de la Ley 31/2022)",
    "a20",
    "BOE-A-2022-22128",
    "2023-01-01"
  ),
  lirpfArt20Desde2024: lirpf(
    "art. 20 (redacción del RDL 4/2024)",
    "a20",
    "BOE-A-2024-12944",
    "2024-01-01"
  ),
  lirpfMinimosHasta2014: lirpf(
    "arts. 57 a 60 (mínimos personal y familiar)",
    "a57",
    "BOE-A-2010-19703",
    "2011-01-01"
  ),
  lirpfMinimosDesde2015: lirpf(
    "arts. 57 a 60 (mínimos personal y familiar)",
    "a57",
    "BOE-A-2014-12327",
    "2015-01-01"
  ),
  rirpfArt60Hasta2017: rirpf(
    "art. 60 (cómputo mensual de la deducción por maternidad)",
    "a60",
    ID_RIRPF,
    "2007-04-01"
  ),
  rirpfArt60Desde2018: rirpf(
    "art. 60 (límites del incremento por gastos de custodia)",
    "a60",
    "BOE-A-2018-17601",
    "2018-12-23"
  ),
  rirpfArt60Desde2023: rirpf(
    "art. 60 (maternidad tras la Ley 31/2022)",
    "a60",
    "BOE-A-2023-24841",
    "2023-12-07"
  ),
  rirpfArt80Hasta2014: rirpf(
    "art. 80 (tipos fijos y tipo previo en Ceuta y Melilla)",
    "a80",
    "BOE-A-2008-8997",
    "2008-06-01"
  ),
  rirpfArt80Desde2015: rirpf(
    "art. 80.1 (tipos fijos de retención del trabajo)",
    "a80",
    "BOE-A-2015-7770",
    "2015-01-01"
  ),
  rirpfArt82: rirpf(
    "art. 82 (procedimiento general: importe = tipo × retribuciones)",
    "a82",
    "BOE-A-2014-12730",
    "2015-01-01",
    "La redacción de 2008 (BOE-A-2008-8997), vigente en 2012-2014, contiene la misma operación 5.ª."
  ),
  rirpfArt81Hasta2014: rirpf(
    "art. 81 (límite cuantitativo excluyente: cuadro de 2010 a 2014)",
    "a81",
    "BOE-A-2009-21046",
    "2010-01-01",
    "Cuadro del RD 2004/2009, vigente hasta el 31-12-2014."
  ),
  rirpfArt81Desde2015: rirpf(
    "art. 81 (límite cuantitativo excluyente: cuadro de 2015 a 2018)",
    "a81",
    "BOE-A-2014-12730",
    "2015-01-01",
    "Cuadro del RD 1003/2014; desde el 5-7-2018 la DA 47.ª LIRPF lo sustituye salvo para quien opte por diferir."
  ),
  rirpfArt81Desde2019: rirpf(
    "art. 81 (límite cuantitativo excluyente: cuadro de 2019 a 2022)",
    "a81",
    "BOE-A-2018-17601",
    "2019-01-01",
    "Cuadro del RD 1461/2018; lo siguen los rendimientos de enero de 2023 (DA 47.ª.3 LIRPF)."
  ),
  rirpfArt81Desde2023: rirpf(
    "art. 81 (límite cuantitativo excluyente: cuadro de 2023)",
    "a81",
    "BOE-A-2022-23042",
    "2023-01-01",
    "Cuadro del RD 1039/2022; lo siguen los pagos hasta el 7-2-2024 (DT 21.ª RIRPF)."
  ),
  rirpfArt81: rirpf(
    "art. 81 (límite cuantitativo excluyente: cuadro desde el 8-2-2024)",
    "a81",
    "BOE-A-2024-2249",
    "2024-02-08",
    "Cuadro del RD 142/2024."
  ),
  rirpfArt83: rirpf(
    "art. 83 (base para calcular el tipo de retención)",
    "a83",
    "BOE-A-2024-2249",
    "2024-02-08",
    "Redacciones de 2014 (BOE-A-2013-12771), 2015 (BOE-A-2014-12730 y BOE-A-2015-7770) y 2024."
  ),
  rirpfArt84: rirpf(
    "art. 84 (mínimo personal y familiar para calcular el tipo)",
    "a84",
    ID_RIRPF,
    "2007-04-01"
  ),
  rirpfArt85: rirpf(
    "art. 85 (cuota de retención y límite del apartado 3)",
    "a85",
    "BOE-A-2022-23042",
    "2023-01-01",
    "Redacciones de 2011 (BOE-A-2010-20141), 2014 (BOE-A-2013-12771), 2015 (BOE-A-2014-12730), 2021 (BOE-A-2021-17046) y 2023."
  ),
  rirpfArt85Bis: rirpf(
    "art. 85 bis (deducción por obtención de rendimientos del trabajo para el tipo)",
    "a85bis",
    "BOE-A-2009-21046",
    "2010-01-01",
    "Suprimido desde 2015 por el RD 1003/2014."
  ),
  rirpfArt86Hasta2014: rirpf(
    "art. 86 (tipo previo entero, importe previo y tipo con dos decimales)",
    "a86",
    "BOE-A-2013-12771",
    "2013-01-01",
    "En 2012 rige la redacción del RD 1788/2010 (BOE-A-2010-20141), cuyo umbral de 22.000 euros para la vivienda sólo alcanza a los rendimientos de enero: desde febrero la DA 23.ª LIRPF lo fija en 33.007,20 euros."
  ),
  rirpfArt86Minimos2015: rirpf(
    "art. 86.2 (tipos mínimos de 2015 a 2018)",
    "a86",
    "BOE-A-2014-12730",
    "2015-01-01",
    "1 % y 8 % en Ceuta y Melilla."
  ),
  rirpfArt86Minimos2019: rirpf(
    "art. 86.2 (tipos mínimos de 2019 al 25-1-2023)",
    "a86",
    "BOE-A-2018-17601",
    "2019-01-01",
    "0,8 % y 6 % en Ceuta y Melilla; los artistas siguen en las relaciones especiales."
  ),
  rirpfArt86Desde2015: rirpf(
    "art. 86 (tipo de retención con dos decimales y tipos mínimos)",
    "a86",
    "BOE-A-2023-2023",
    "2023-01-26",
    "Redacciones de 2015 (BOE-A-2014-12730), 2019 (BOE-A-2018-17601) y 2023 (artistas)."
  ),
  rirpfDt13: rirpf(
    "DT 13.ª (tipos de retención aplicables en 2015)",
    "dtdecimotercera",
    "BOE-A-2015-7770",
    "2015-01-01"
  ),
  rirpfDt21: rirpf(
    "DT 21.ª (tipo de retención en 2024 antes y después del RD 142/2024)",
    "dt-4",
    "BOE-A-2024-2249",
    "2024-02-08"
  ),
  lirpfDa23Vivienda2012: lirpf(
    "DA 23.ª (cuantía de 33.007,20 euros para la deducción por vivienda en los pagos a cuenta; enero de 2012 con la de 2011)",
    "davigesimatercera",
    "BOE-A-2011-20638",
    "2012-01-01",
    "Añadida por la DF 2.ª.Segundo.Dos del RDL 20/2011: los rendimientos de enero de 2012 siguen la cuantía de 22.000 euros; los satisfechos desde febrero, salvo que correspondan a enero, la de 33.007,20 euros."
  ),
  ley46De1998Art11: referencia({
    norma: "Ley 46/1998, sobre introducción del euro",
    idBoe: "BOE-A-1998-29216",
    precepto: "art. 11 (redondeo al céntimo; la mitad, a la cifra superior)",
    bloque: "a11",
    redaccion: "BOE-A-2001-10565",
    efectosDesde: "1999-01-01",
    estado: "pendiente_verificacion",
    nota: "Texto cotejado, pero escrito para la conversión a euros: aplicarlo a las casillas del Modelo 100 o al importe de la retención es una analogía (la que hace el algoritmo AEAT con su REDONDEAR1) que ninguna orden ni el RIRPF establecen.",
  }),
} as const satisfies Readonly<Record<string, ReferenciaNormativa>>

export const TESTIGOS = {
  manualRenta2025: {
    _tag: "TestigoAeat",
    titulo:
      "Manual práctico de Renta 2025. Parte 1, capítulo 18 (cuota líquida, cuota resultante, cuota diferencial y resultado)",
    referencia: "docs/fuentes/aeat/manual-renta-2025-parte-1.md",
  },
  algoritmoRetenciones2026: {
    _tag: "TestigoAeat",
    titulo: "Algoritmo de cálculo del tipo de retención 2026 (AEAT)",
    referencia: "docs/fuentes/aeat/algoritmo-retenciones-2026.md",
  },
} as const satisfies Readonly<Record<string, TestigoAeat>>

/** Marca una referencia como interpretación pendiente, conservando su cita. */
export const comoPendiente = (
  referencia: ReferenciaNormativa,
  nota: string
): ReferenciaNormativa => ({
  ...referencia,
  estado: "pendiente_verificacion",
  nota,
})

/** Sin ninguna evidencia no hay nada cotejado: un paso sin referencias queda pendiente. */
export const combinarEstados = (
  estados: ReadonlyArray<EstadoVerificacion>
): EstadoVerificacion =>
  estados.length > 0 && estados.every((estado) => estado === "verificado_boe")
    ? "verificado_boe"
    : "pendiente_verificacion"

export const procedencia = (
  referencias: ReadonlyArray<ReferenciaNormativa>,
  testigos: ReadonlyArray<TestigoAeat> = []
): ProcedenciaPaso => ({
  referencias,
  testigos,
  estado: combinarEstados(referencias.map(({ estado }) => estado)),
})

/** Paso al que le falta una evidencia sin cita posible (p. ej., una orden aún no publicada). */
export const comoPasoPendiente = (
  procedenciaPaso: ProcedenciaPaso
): ProcedenciaPaso => ({ ...procedenciaPaso, estado: "pendiente_verificacion" })
