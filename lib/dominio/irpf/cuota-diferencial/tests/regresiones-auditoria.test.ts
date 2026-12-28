import Decimal from "decimal.js"
import { Effect, Option } from "effect"
import { describe, expect, it } from "@effect/vitest"

import type { AnioFiscal } from "../../../normativa/anio-fiscal"
import { aniversario, aniversarioIso } from "../calendario"
import {
  cerrarCuotaDiferencial,
  type EntradaCierreCuotaDiferencial,
} from "../cierre-cuota-diferencial"
import {
  calcularDeduccionMaternidad,
  type HijoMaternidad,
} from "../deduccion-maternidad"
import {
  calcularDeduccionesArt81Bis,
  type DeduccionArt81BisDeclarada,
} from "../deducciones-familia-discapacidad"
import { aceptarPagosACuenta } from "../pagos-a-cuenta"
import { combinarEstados, procedencia } from "../procedencia"
import {
  simularRetencionTrabajo,
  type DescendienteRetencion,
  type EntradaRetencionTrabajo,
} from "../retencion-trabajo/simulador-retencion-trabajo"
import {
  tipoRetencionCapitalMobiliario,
  tipoRetencionFijoTrabajo,
} from "../tipos-fijos-retencion"

const d = (valor: Decimal.Value) => new Decimal(valor)
const TODOS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
const SIN_DISCAPACIDAD = {
  grado: "sin_discapacidad",
  asistenciaOMovilidadReducida: false,
} as const

const caso = (
  anio: AnioFiscal,
  cambios: Partial<EntradaRetencionTrabajo> = {}
): EntradaRetencionTrabajo => ({
  anio,
  fechaPago: Option.none(),
  mesDevengo: Option.none(),
  diferimientoPagador: Option.none(),
  retribucionesAnuales: d(30000),
  reduccionesIrregulares: d(0),
  cotizaciones: d(1905),
  situacionFamiliar: "situacion3",
  tipoPerceptor: "activo",
  edad: 40,
  discapacidad: SIN_DISCAPACIDAD,
  movilidadGeografica: false,
  prolongacionActividadLaboral: false,
  descendientes: [],
  ascendientes: [],
  pensionCompensatoriaConyuge: d(0),
  anualidadesAlimentosHijos: d(0),
  contrato: "general",
  pagosViviendaHabitualConFinanciacionAjena: false,
  rendimientosCeutaMelilla: false,
  ...cambios,
})

const descendiente = (
  edad: number,
  grado: DescendienteRetencion["discapacidad"]["grado"] = "sin_discapacidad"
): DescendienteRetencion => ({
  edad,
  computoPorEntero: true,
  adopcionOAcogimientoConIncremento: false,
  discapacidad: { grado, asistenciaOMovilidadReducida: false },
})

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

const custodiaTodoElAnio = Option.some({
  mesesConGastoMesCompleto: TODOS,
  gastoEfectivoNoSubvencionado: d(3000),
  mesInicioSegundoCiclo: 9,
})

const declarada81Bis = (
  cambios: Partial<DeduccionArt81BisDeclarada>
): DeduccionArt81BisDeclarada => ({
  tipo: "descendiente_discapacidad",
  identificador: "deduccion",
  beneficiario: "hijo-1",
  meses: TODOS.map((mes) => ({
    mes,
    via: "prestacion_desempleo_o_pension",
    familiaNumerosaEspecial: false,
    hijosQueExcedenMinimo: 0,
  })),
  contribuyentesConDerecho: 1,
  cesionDerecho: false,
  cotizacionesComputables: d(0),
  abonoAnticipadoPercibido: d(0),
  ...cambios,
})

const entradaCierre = (
  anio: AnioFiscal,
  cambios: Partial<EntradaCierreCuotaDiferencial> = {}
): EntradaCierreCuotaDiferencial => ({
  anio,
  cuotaLiquidaEstatalIncrementada: d(0),
  cuotaLiquidaAutonomicaIncrementada: d(0),
  dobleImposicionInternacional: Option.none(),
  deduccionArt80Bis: Option.none(),
  deduccionObtencionRendimientosTrabajo: Option.none(),
  transparenciaFiscalInternacional: Option.none(),
  derechosImagen: Option.none(),
  compensacionFiscalCapitalMobiliario: Option.none(),
  retencionesRendimientosBonificados: Option.none(),
  pagosACuenta: [],
  maternidad: Option.none(),
  deduccionesArt81Bis: [],
  regularizacionAbonosDescendientesSinMinimo: d(0),
  regularizacionAbonosAscendientesSinMinimo: d(0),
  ...cambios,
})

describe("P1-1: umbral de vivienda de 2012 (DA 23.ª LIRPF)", () => {
  it.effect(
    "desde febrero de 2012 el umbral es 33.007,20: diciembre con vivienda comunicada retiene el 16 %, enero sigue con 22.000",
    () =>
      Effect.gen(function* () {
        const vivienda = { pagosViviendaHabitualConFinanciacionAjena: true }
        const diciembre = yield* simularRetencionTrabajo(
          caso(2012, {
            ...vivienda,
            fechaPago: Option.some("2012-12-31"),
            mesDevengo: Option.some(12),
          })
        )
        const enero = yield* simularRetencionTrabajo(
          caso(2012, {
            ...vivienda,
            fechaPago: Option.some("2012-01-31"),
            mesDevengo: Option.some(1),
          })
        )

        // Sin vivienda el tipo de diciembre es el 18 % (retencion-trabajo.test.ts).
        expect(diciembre.minoracionVivienda).toBe(true)
        expect(diciembre.tipoRetencion.toFixed(2)).toBe("16.00")
        expect(diciembre.importeAnual.liquidado.toFixed(2)).toBe("4800.00")
        expect(
          diciembre.traza
            .find(({ paso }) => paso === "minoracion_vivienda")
            ?.procedencia.referencias.map(({ redaccion }) => redaccion)
        ).toContain("BOE-A-2011-20638")
        expect(enero.minoracionVivienda).toBe(false)
        expect(enero.tipoRetencion.toFixed(2)).toBe("17.00")
      })
  )
})

describe("P1-2: sin fecha ni devengo no se supone el 31 de diciembre", () => {
  it.effect(
    "capital mobiliario de 2015 sin fecha falla; 2012 sólo exige fecha para cursos y conferencias",
    () =>
      Effect.gen(function* () {
        const capital2015 = yield* Effect.flip(
          tipoRetencionCapitalMobiliario(2015, Option.none())
        )
        const cursos2012 = yield* Effect.flip(
          tipoRetencionFijoTrabajo({
            anio: 2012,
            clase: "cursos_conferencias_obras",
            fecha: Option.none(),
          })
        )
        const capital2012 = yield* tipoRetencionCapitalMobiliario(
          2012,
          Option.none()
        )

        expect(capital2015).toMatchObject({
          _tag: "EntradaCuotaDiferencialInvalida",
          campo: "fecha",
        })
        expect(cursos2012).toMatchObject({ campo: "fecha" })
        expect(capital2012.porcentaje.toFixed(0)).toBe("21")
        expect(Option.isNone(capital2012.fecha)).toBe(true)
      })
  )

  it.effect(
    "nómina devengada en enero de 2023 y pagada el 1 de febrero: normativa de enero (5,37 %, no 2,37 %)",
    () =>
      Effect.gen(function* () {
        const nomina = {
          fechaPago: Option.some("2023-02-01"),
          retribucionesAnuales: d(16000),
          cotizaciones: d(1016),
        }
        const deEnero = yield* simularRetencionTrabajo(
          caso(2023, { ...nomina, mesDevengo: Option.some(1) })
        )
        const sinDevengo = yield* Effect.flip(
          simularRetencionTrabajo(caso(2023, nomina))
        )
        const sinFecha = yield* Effect.flip(simularRetencionTrabajo(caso(2015)))

        expect(deEnero.periodo).toBe("2023-enero-normativa-2022")
        expect(deEnero.tipoRetencion.toFixed(2)).toBe("5.37")
        expect(sinDevengo).toMatchObject({ campo: "mesDevengo" })
        expect(sinFecha).toMatchObject({ campo: "fechaPago" })
      })
  )

  it.effect(
    "en la ventana de diferimiento exige la opción del pagador y, si difiere, aplica el período anterior",
    () =>
      Effect.gen(function* () {
        const pago = {
          fechaPago: Option.some("2024-02-20"),
          retribucionesAnuales: d(16000),
          cotizaciones: d(1016),
        }
        const sinOpcion = yield* Effect.flip(
          simularRetencionTrabajo(caso(2024, pago))
        )
        const difiere = yield* simularRetencionTrabajo(
          caso(2024, { ...pago, diferimientoPagador: Option.some(true) })
        )
        const noDifiere = yield* simularRetencionTrabajo(
          caso(2024, { ...pago, diferimientoPagador: Option.some(false) })
        )

        expect(sinOpcion).toMatchObject({ campo: "diferimientoPagador" })
        expect(difiere.periodo).toBe("2024-hasta-7-febrero")
        expect(difiere.diferimientoAplicado).toBe(true)
        expect(difiere.tipoRetencion.toFixed(2)).toBe("2.37")
        expect(noDifiere.periodo).toBe("2024-desde-8-febrero")
        expect(noDifiere.tipoRetencion.toFixed(2)).toBe("0.33")
      })
  )
})

describe("P1-3: descendientes de 25 años o más (art. 58.1 LIRPF)", () => {
  it.effect(
    "un hijo de 25 años sin discapacidad no computa ni en el mínimo ni en el cuadro excluyente",
    () =>
      Effect.gen(function* () {
        const familia = (hijos: ReadonlyArray<DescendienteRetencion>) =>
          simularRetencionTrabajo(
            caso(2025, {
              situacionFamiliar: "situacion2",
              descendientes: hijos,
            })
          )
        const mayor = yield* familia([descendiente(25)])
        const conDiscapacidad = yield* familia([
          descendiente(25, "desde_33_hasta_65"),
        ])
        const tresConUnoMayor = yield* familia([
          descendiente(25),
          descendiente(10),
          descendiente(8),
        ])

        expect(mayor.minimo.descendientes.toFixed(2)).toBe("0.00")
        expect(Option.getOrThrow(mayor.limiteExcluyente).toFixed(0)).toBe(
          "17197"
        )
        expect(conDiscapacidad.minimo.descendientes.toFixed(2)).toBe("2400.00")
        expect(
          Option.getOrThrow(conDiscapacidad.limiteExcluyente).toFixed(0)
        ).toBe("18130")
        // Dos computables: sin la minoración de 600 por más de dos descendientes.
        expect(tresConUnoMayor.reduccionesPorSituacion.toFixed(2)).toBe("0.00")
        expect(tresConUnoMayor.minimo.descendientes.toFixed(2)).toBe("5100.00")
      })
  )
})

describe("P1-4: maternidad, derecho al mínimo en la ampliación y 29 de febrero", () => {
  it.effect(
    "sin derecho al mínimo por descendientes no hay ampliación por gastos de custodia (0, no 416,67)",
    () =>
      Effect.gen(function* () {
        const conDerecho = (derechoMinimoDescendientes: boolean) =>
          calcularDeduccionMaternidad({
            anio: 2025,
            mesesConAltaSeguridadSocial: [],
            abonoAnticipadoPercibido: d(0),
            hijos: [
              hijo({
                fechaNacimientoOInscripcion: "2022-04-10",
                derechoMinimoDescendientes,
                gastosCustodia: custodiaTodoElAnio,
              }),
            ],
          })
        const sin = yield* conDerecho(false)
        const con = yield* conDerecho(true)

        expect(sin.incrementoCustodia.liquidado.toFixed(2)).toBe("0.00")
        expect(sin.deduccion.liquidado.toFixed(2)).toBe("0.00")
        // Enero a marzo con derecho y ampliación de abril a agosto: 8 meses.
        expect(con.incrementoCustodia.liquidado.toFixed(2)).toBe("666.67")
      })
  )

  it.effect(
    "un nacido el 29-2-2020 cumple tres años el 28-2-2023: febrero ya no da derecho y la ampliación sí se calcula",
    () =>
      Effect.gen(function* () {
        const nacimiento = { anio: 2020, mes: 2, dia: 29 }

        expect(aniversario(nacimiento, 3)).toEqual({
          anio: 2023,
          mes: 2,
          dia: 28,
        })
        expect(aniversarioIso(nacimiento, 4)).toBe("2024-02-29")

        const deduccion = yield* calcularDeduccionMaternidad({
          anio: 2023,
          mesesConAltaSeguridadSocial: [],
          abonoAnticipadoPercibido: d(0),
          hijos: [
            hijo({
              fechaNacimientoOInscripcion: "2020-02-29",
              gastosCustodia: custodiaTodoElAnio,
            }),
          ],
        })

        expect(deduccion.hijos[0]?.mesesConDerecho).toEqual([1])
        expect(deduccion.hijos[0]?.mesesIncrementoCustodia).toEqual([
          1, 2, 3, 4, 5, 6, 7, 8,
        ])
        expect(deduccion.deduccion.liquidado.toFixed(2)).toBe("100.00")
        expect(deduccion.incrementoCustodia.liquidado.toFixed(2)).toBe("666.67")
      })
  )
})

describe("P1-5: límite de devolución del art. 103 LIRPF", () => {
  it.effect(
    "suelo de cero sobre la suma: 0609 = 0, maternidad pendiente 600 y exceso anticipado de 200 dan 400",
    () =>
      Effect.gen(function* () {
        const cierre = yield* cerrarCuotaDiferencial(
          entradaCierre(2025, {
            maternidad: Option.some({
              anio: 2025,
              mesesConAltaSeguridadSocial: [],
              abonoAnticipadoPercibido: d(0),
              hijos: [hijo({ fechaNacimientoOInscripcion: "2025-07-10" })],
            }),
            deduccionesArt81Bis: [
              declarada81Bis({ abonoAnticipadoPercibido: d(1400) }),
            ],
          })
        )

        expect(cierre.totalPagosACuenta.toFixed(2)).toBe("0.00")
        expect(
          cierre.maternidad
            .pipe(Option.getOrThrow)
            .deduccion.liquidado.toFixed(2)
        ).toBe("600.00")
        expect(cierre.resultadoDeclaracion.toFixed(2)).toBe("-400.00")
        expect(cierre.limiteDevolucionArt103.toFixed(2)).toBe("400.00")
      })
  )
})

describe("P1-6: trazabilidad", () => {
  it("sin evidencias no hay verificación", () => {
    expect(procedencia([]).estado).toBe("pendiente_verificacion")
    expect(combinarEstados([])).toBe("pendiente_verificacion")
  })

  it.effect(
    "el cierre de 2026, sin orden del Modelo 100 publicada, queda pendiente casilla a casilla; 2025 sí está verificado",
    () =>
      Effect.gen(function* () {
        const cierre2026 = yield* cerrarCuotaDiferencial(entradaCierre(2026))
        const cierre2025 = yield* cerrarCuotaDiferencial(entradaCierre(2025))

        expect(cierre2026.estadoVerificacion).toBe("pendiente_verificacion")
        expect(
          cierre2026.casillas.map(({ procedencia: { estado } }) => estado)
        ).toEqual(cierre2026.casillas.map(() => "pendiente_verificacion"))
        expect(cierre2026.casillas[0]?.avisos).toContain(
          "Sin orden del Modelo 100 publicada para 2026: número y fórmula impresa sin cotejar."
        )
        expect(cierre2025.estadoVerificacion).toBe("verificado_boe")
      })
  )

  it.effect(
    "el límite excluyente cita el cuadro del art. 81 RIRPF de su período, no el de 2024",
    () =>
      Effect.gen(function* () {
        const redaccionesCuadro = (entrada: EntradaRetencionTrabajo) =>
          simularRetencionTrabajo(entrada).pipe(
            Effect.map(({ traza }) =>
              traza
                .find(({ paso }) => paso === "limite_excluyente")
                ?.procedencia.referencias.map(({ redaccion }) => redaccion)
            )
          )

        expect(
          yield* redaccionesCuadro(
            caso(2012, {
              fechaPago: Option.some("2012-12-31"),
              mesDevengo: Option.some(12),
            })
          )
        ).toEqual(["BOE-A-2009-21046"])
        expect(
          yield* redaccionesCuadro(
            caso(2023, {
              fechaPago: Option.some("2023-02-15"),
              mesDevengo: Option.some(1),
            })
          )
        ).toEqual(["BOE-A-2018-17601"])
        expect(yield* redaccionesCuadro(caso(2025))).toEqual([
          "BOE-A-2024-2249",
        ])
      })
  )

  it.effect(
    "dos certificados de la misma clase conservan cada origen en la casilla",
    () =>
      Effect.gen(function* () {
        const pagosACuenta = [
          {
            clase: "rendimientos_trabajo",
            importe: d("1500.00"),
            origen: "certificado empresa A",
          },
          {
            clase: "rendimientos_trabajo",
            importe: d("700.25"),
            origen: "certificado empresa B",
          },
        ] as const
        const aceptados = yield* aceptarPagosACuenta(2025, pagosACuenta)
        const cierre = yield* cerrarCuotaDiferencial(
          entradaCierre(2025, { pagosACuenta })
        )

        expect(aceptados.porCasilla).toHaveLength(1)
        expect(aceptados.porCasilla[0]?.importe.toFixed(2)).toBe("2200.25")
        expect(
          aceptados.porCasilla[0]?.pagos.map(({ origen }) => origen)
        ).toEqual(["certificado empresa A", "certificado empresa B"])
        expect(
          cierre.casillas.find(({ id }) => id === "pagos_rendimientos_trabajo")
            ?.formula
        ).toBe(
          "Importe certificado o ingresado, sin recalcular: certificado empresa A (1500.00) + certificado empresa B (700.25)"
        )
      })
  )
})

describe("P1-7: un beneficiario no genera dos deducciones en el mismo mes", () => {
  it.effect(
    "rechaza el mismo descendiente declarado dos veces (2.400 en lugar de 1.200) y admite meses o beneficiarios distintos",
    () =>
      Effect.gen(function* () {
        const duplicado = yield* Effect.flip(
          calcularDeduccionesArt81Bis(2025, [
            declarada81Bis({ identificador: "a" }),
            declarada81Bis({ identificador: "b" }),
          ])
        )
        const familiaDuplicada = yield* Effect.flip(
          calcularDeduccionesArt81Bis(2025, [
            declarada81Bis({
              tipo: "familia_numerosa",
              identificador: "a",
              beneficiario: "titulo-1",
            }),
            declarada81Bis({
              tipo: "familia_numerosa",
              identificador: "b",
              beneficiario: "titulo-2",
            }),
          ])
        )
        const porSemestres = yield* calcularDeduccionesArt81Bis(2025, [
          declarada81Bis({
            identificador: "a",
            meses: declarada81Bis({}).meses.slice(0, 6),
          }),
          declarada81Bis({
            identificador: "b",
            meses: declarada81Bis({}).meses.slice(6),
          }),
        ])
        const dosHijos = yield* calcularDeduccionesArt81Bis(2025, [
          declarada81Bis({ identificador: "a" }),
          declarada81Bis({ identificador: "b", beneficiario: "hijo-2" }),
        ])

        expect(duplicado).toMatchObject({
          _tag: "EntradaCuotaDiferencialInvalida",
          campo: "deduccionesArt81Bis.b.beneficiario",
        })
        expect(familiaDuplicada._tag).toBe("EntradaCuotaDiferencialInvalida")
        expect(porSemestres.porTipo[0]?.deduccion.liquidado.toFixed(2)).toBe(
          "1200.00"
        )
        expect(dosHijos.porTipo[0]?.deduccion.liquidado.toFixed(2)).toBe(
          "2400.00"
        )
      })
  )

  it.effect(
    "rechaza el mismo hijo dos veces en la deducción por maternidad",
    () =>
      Effect.gen(function* () {
        const duplicado = yield* Effect.flip(
          calcularDeduccionMaternidad({
            anio: 2025,
            mesesConAltaSeguridadSocial: [],
            abonoAnticipadoPercibido: d(0),
            hijos: [
              hijo({ identificador: "ana" }),
              hijo({ identificador: "ana " }),
            ],
          })
        )

        expect(duplicado).toMatchObject({
          _tag: "EntradaCuotaDiferencialInvalida",
          campo: "hijos.identificador",
        })
      })
  )
})
