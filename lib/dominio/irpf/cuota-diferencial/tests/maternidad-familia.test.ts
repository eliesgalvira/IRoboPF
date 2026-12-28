import Decimal from "decimal.js"
import { Effect, Option } from "effect"
import { describe, expect, it } from "@effect/vitest"

import type { AnioFiscal } from "../../../normativa/anio-fiscal"
import {
  calcularDeduccionMaternidad,
  type HijoMaternidad,
} from "../deduccion-maternidad"
import {
  calcularDeduccionesArt81Bis,
  type DeduccionArt81BisDeclarada,
  type MesDeduccionArt81Bis,
} from "../deducciones-familia-discapacidad"

const d = (valor: Decimal.Value) => new Decimal(valor)
const TODOS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]

const hijo = (cambios: Partial<HijoMaternidad>): HijoMaternidad => ({
  identificador: "hijo",
  vinculo: "naturaleza",
  fechaNacimientoOInscripcion: "2025-01-10",
  derechoMinimoDescendientes: true,
  contribuyentesConDerecho: 1,
  cotizacionesPosterioresAlNacimiento: d(0),
  requisitoDesde2023: { _tag: "AlNacimiento", via: "alta_seguridad_social" },
  mesesConComplementoAyudaInfancia: [],
  derechoTransitorioComplemento2022: false,
  gastosCustodia: Option.none(),
  ...cambios,
})

// Ejemplo del Manual 2025: gasto no subvencionado 300 + 3.000 + 250 − 700 − 560 = 2.290.
const custodiaEjemplo = Option.some({
  mesesConGastoMesCompleto: [1, 2, 3, 4, 5, 6],
  gastoEfectivoNoSubvencionado: d(2290),
  mesInicioSegundoCiclo: 9,
})

describe("deducción por maternidad: ejemplo del Manual de Renta 2025", () => {
  it.effect(
    "caso a) alta posterior con 30 días cotizados en mayo: 2.450 de deducción y 166,67 de incremento",
    () =>
      Effect.gen(function* () {
        const requisito = {
          _tag: "AltaPosterior",
          fechaTreintaDiasCotizados: "2025-05-20",
        } as const
        const deduccion = yield* calcularDeduccionMaternidad({
          anio: 2025,
          mesesConAltaSeguridadSocial: [],
          abonoAnticipadoPercibido: d(0),
          hijos: [
            hijo({ identificador: "mellizo-1", requisitoDesde2023: requisito }),
            hijo({ identificador: "mellizo-2", requisitoDesde2023: requisito }),
            hijo({
              identificador: "mayor",
              fechaNacimientoOInscripcion: "2022-09-02",
              requisitoDesde2023: requisito,
              gastosCustodia: custodiaEjemplo,
            }),
          ],
        })

        expect(
          deduccion.hijos.map(({ deduccion: importe }) => importe.toFixed(2))
        ).toEqual(["950.00", "950.00", "550.00"])
        expect(deduccion.hijos[2]?.mesesConDerecho).toEqual([5, 6, 7, 8])
        expect(deduccion.hijos[2]?.mesesIncrementoCustodia).toEqual([5, 6])
        expect(deduccion.deduccion.liquidado.toFixed(2)).toBe("2450.00")
        // 1.000 / 12 × 2, no 83,33 × 2 = 166,66.
        expect(deduccion.incrementoCustodia.liquidado.toFixed(2)).toBe("166.67")
      })
  )

  it.effect(
    "caso b) prestación por desempleo al nacer: 3.200 de deducción y 500 de incremento",
    () =>
      Effect.gen(function* () {
        const deduccion = yield* calcularDeduccionMaternidad({
          anio: 2025,
          mesesConAltaSeguridadSocial: [],
          abonoAnticipadoPercibido: d(0),
          hijos: [
            hijo({
              identificador: "mellizo-1",
              requisitoDesde2023: {
                _tag: "AlNacimiento",
                via: "prestacion_desempleo",
              },
            }),
            hijo({
              identificador: "mellizo-2",
              requisitoDesde2023: {
                _tag: "AlNacimiento",
                via: "prestacion_desempleo",
              },
            }),
            hijo({
              identificador: "mayor",
              fechaNacimientoOInscripcion: "2022-09-02",
              gastosCustodia: custodiaEjemplo,
            }),
          ],
        })

        expect(deduccion.deduccion.liquidado.toFixed(2)).toBe("3200.00")
        expect(deduccion.incrementoCustodia.liquidado.toFixed(2)).toBe("500.00")
      })
  )

  it.effect(
    "desde 2023 excluye los meses con complemento de ayuda para la infancia salvo la DT 37.ª",
    () =>
      Effect.gen(function* () {
        const conComplemento = (transitorio: boolean) =>
          calcularDeduccionMaternidad({
            anio: 2024,
            mesesConAltaSeguridadSocial: [],
            abonoAnticipadoPercibido: d(0),
            hijos: [
              hijo({
                fechaNacimientoOInscripcion: "2022-03-15",
                mesesConComplementoAyudaInfancia: [1, 2, 3, 4],
                derechoTransitorioComplemento2022: transitorio,
              }),
            ],
          }).pipe(Effect.map(({ deduccion }) => deduccion.liquidado.toFixed(2)))

        expect(yield* conComplemento(false)).toBe("800.00")
        expect(yield* conComplemento(true)).toBe("1200.00")
      })
  )
})

describe("deducción por maternidad antes de 2023", () => {
  it.effect(
    "2017: 100 euros por mes con alta y límite de las cotizaciones posteriores al nacimiento",
    () =>
      Effect.gen(function* () {
        // Nace el 20-4-2017: abril cuenta por entero; alta de mayo a diciembre.
        const deduccion = yield* calcularDeduccionMaternidad({
          anio: 2017,
          mesesConAltaSeguridadSocial: [5, 6, 7, 8, 9, 10, 11, 12],
          abonoAnticipadoPercibido: d(300),
          hijos: [
            hijo({
              fechaNacimientoOInscripcion: "2017-04-20",
              cotizacionesPosterioresAlNacimiento: d("612.40"),
            }),
          ],
        })

        expect(deduccion.hijos[0]?.mesesConDerecho).toEqual([
          5, 6, 7, 8, 9, 10, 11, 12,
        ])
        expect(deduccion.hijos[0]?.importeAntesDeLimite.toFixed(2)).toBe(
          "800.00"
        )
        expect(deduccion.deduccion.liquidado.toFixed(2)).toBe("612.40")
        expect(deduccion.abonoAnticipado.toFixed(2)).toBe("300.00")
      })
  )

  it.effect(
    "2020: el mes del tercer cumpleaños no cuenta y el incremento de custodia se limita también por cotizaciones",
    () =>
      Effect.gen(function* () {
        // Cumple tres años el 1-3-2020: cuentan enero y febrero; custodia enero-agosto.
        const deduccion = yield* calcularDeduccionMaternidad({
          anio: 2020,
          mesesConAltaSeguridadSocial: TODOS,
          abonoAnticipadoPercibido: d(0),
          hijos: [
            hijo({
              fechaNacimientoOInscripcion: "2017-03-01",
              cotizacionesPosterioresAlNacimiento: d(450),
              gastosCustodia: Option.some({
                mesesConGastoMesCompleto: [1, 2, 3, 4, 5, 6, 7, 8],
                gastoEfectivoNoSubvencionado: d(5000),
                mesInicioSegundoCiclo: 9,
              }),
            }),
          ],
        })

        expect(deduccion.hijos[0]?.mesesConDerecho).toEqual([1, 2])
        expect(deduccion.deduccion.liquidado.toFixed(2)).toBe("200.00")
        expect(deduccion.hijos[0]?.mesesIncrementoCustodia).toEqual([
          1, 2, 3, 4, 5, 6, 7, 8,
        ])
        // 1.000 / 12 × 8 = 666,67, limitado a las cotizaciones (450).
        expect(deduccion.incrementoCustodia.liquidado.toFixed(2)).toBe("450.00")
      })
  )

  it.effect("rechaza el incremento de custodia antes de 2018", () =>
    Effect.gen(function* () {
      const error = yield* Effect.flip(
        calcularDeduccionMaternidad({
          anio: 2017,
          mesesConAltaSeguridadSocial: TODOS,
          abonoAnticipadoPercibido: d(0),
          hijos: [
            hijo({
              fechaNacimientoOInscripcion: "2016-02-01",
              gastosCustodia: custodiaEjemplo,
            }),
          ],
        })
      )

      expect(error._tag).toBe("EntradaCuotaDiferencialInvalida")
    })
  )
})

const mes = (
  numero: number,
  via: MesDeduccionArt81Bis["via"],
  cambios: Partial<MesDeduccionArt81Bis> = {}
): MesDeduccionArt81Bis => ({
  mes: numero,
  via,
  familiaNumerosaEspecial: false,
  hijosQueExcedenMinimo: 0,
  ...cambios,
})

const declarada = (
  cambios: Partial<DeduccionArt81BisDeclarada>
): DeduccionArt81BisDeclarada => ({
  tipo: "ascendiente_discapacidad",
  identificador: "deduccion",
  beneficiario: "beneficiario",
  meses: [],
  contribuyentesConDerecho: 1,
  cesionDerecho: false,
  cotizacionesComputables: d(0),
  abonoAnticipadoPercibido: d(0),
  ...cambios,
})

const importe81Bis = (
  anio: AnioFiscal,
  deduccion: DeduccionArt81BisDeclarada
) =>
  calcularDeduccionesArt81Bis(anio, [deduccion]).pipe(
    Effect.map(({ detalle }) => detalle[0]?.deduccion.toFixed(2))
  )

describe("deducciones del art. 81 bis: ejemplos del Manual de Renta 2025", () => {
  it.effect(
    "ejemplo 1: pensionista con descendiente con discapacidad, sin límite de cotizaciones",
    () =>
      Effect.gen(function* () {
        expect(
          yield* importe81Bis(
            2025,
            declarada({
              tipo: "descendiente_discapacidad",
              meses: TODOS.map((numero) =>
                mes(numero, "prestacion_desempleo_o_pension")
              ),
              abonoAnticipadoPercibido: d(600),
            })
          )
        ).toBe("1200.00")
      })
  )

  it.effect(
    "ejemplo 2: el límite de cotizaciones sólo alcanza a los meses de alta",
    () =>
      Effect.gen(function* () {
        // Dos hermanos prorratean 1.200: 50 euros al mes cada uno.
        const pvp = yield* importe81Bis(
          2025,
          declarada({
            contribuyentesConDerecho: 2,
            meses: TODOS.slice(0, 10).map((numero) =>
              mes(numero, "alta_seguridad_social")
            ),
            cotizacionesComputables: d(1400),
          })
        )
        const lvp = yield* importe81Bis(
          2025,
          declarada({
            contribuyentesConDerecho: 2,
            meses: TODOS.map((numero) =>
              mes(
                numero,
                numero <= 5
                  ? "alta_seguridad_social"
                  : "prestacion_desempleo_o_pension"
              )
            ),
            cotizacionesComputables: d(250),
          })
        )
        const lvpConPocasCotizaciones = yield* importe81Bis(
          2025,
          declarada({
            contribuyentesConDerecho: 2,
            meses: TODOS.map((numero) =>
              mes(
                numero,
                numero <= 5
                  ? "alta_seguridad_social"
                  : "prestacion_desempleo_o_pension"
              )
            ),
            cotizacionesComputables: d(100),
          })
        )

        expect(pvp).toBe("500.00")
        expect(lvp).toBe("600.00")
        expect(lvpConPocasCotizaciones).toBe("450.00")
      })
  )
})

describe("deducción por familia numerosa", () => {
  it.effect(
    "la categoría especial dobla y los hijos excedentes suman 50 euros al mes desde julio de 2018, fuera del límite",
    () =>
      Effect.gen(function* () {
        const familia = (anio: AnioFiscal) =>
          importe81Bis(
            anio,
            declarada({
              tipo: "familia_numerosa",
              meses: TODOS.map((numero) =>
                mes(numero, "alta_seguridad_social", {
                  familiaNumerosaEspecial: true,
                  hijosQueExcedenMinimo: 1,
                })
              ),
              cotizacionesComputables: d(300),
            })
          )

        // 2017: min(1.200, 300) + 1.200 especial = 1.500, sin incremento por hijo excedente.
        expect(yield* familia(2017)).toBe("1500.00")
        // 2018: + 50 × 6 meses (julio a diciembre).
        expect(yield* familia(2018)).toBe("1800.00")
        // 2019: + 600.
        expect(yield* familia(2019)).toBe("2100.00")
      })
  )

  it.effect(
    "el cónyuge con discapacidad sólo cuenta desde julio de 2018 y no existe antes",
    () =>
      Effect.gen(function* () {
        const conyuge = declarada({
          tipo: "conyuge_discapacidad",
          meses: TODOS.map((numero) =>
            mes(numero, "prestacion_desempleo_o_pension")
          ),
        })

        expect(yield* importe81Bis(2018, conyuge)).toBe("600.00")
        expect(yield* importe81Bis(2019, conyuge)).toBe("1200.00")

        const anterior = yield* Effect.flip(importe81Bis(2017, conyuge))

        expect(anterior._tag).toBe("EntradaCuotaDiferencialInvalida")
      })
  )

  it.effect(
    "rechaza las deducciones antes de 2015 y la familia numerosa junto a la de ascendiente con dos hijos",
    () =>
      Effect.gen(function* () {
        const antes = yield* Effect.flip(
          calcularDeduccionesArt81Bis(2014, [
            declarada({ tipo: "familia_numerosa" }),
          ])
        )
        const incompatibles = yield* Effect.flip(
          calcularDeduccionesArt81Bis(2020, [
            declarada({ tipo: "familia_numerosa", identificador: "fn" }),
            declarada({
              tipo: "ascendiente_separado_dos_hijos",
              identificador: "a2",
            }),
          ])
        )

        expect(antes._tag).toBe("EntradaCuotaDiferencialInvalida")
        expect(incompatibles._tag).toBe("EntradaCuotaDiferencialInvalida")
      })
  )
})
