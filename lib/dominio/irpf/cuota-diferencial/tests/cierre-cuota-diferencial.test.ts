import Decimal from "decimal.js"
import { Effect, Option } from "effect"
import { describe, expect, it } from "@effect/vitest"

import type { AnioFiscal } from "../../../normativa/anio-fiscal"
import {
  cerrarCuotaDiferencial,
  type CierreCuotaDiferencial,
  type EntradaCierreCuotaDiferencial,
} from "../cierre-cuota-diferencial"

const d = (valor: Decimal.Value) => new Decimal(valor)
const TODOS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]

const entrada = (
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

/** Casillas del cierre como [número impreso, importe liquidado]. */
const impreso = (
  cierre: CierreCuotaDiferencial
): ReadonlyArray<readonly [string, string]> =>
  cierre.casillas.map(({ liquidado, numero }) => [
    Option.getOrElse(numero, () => "sin número"),
    liquidado.toFixed(2),
  ])

describe("cierre de la cuota diferencial con las casillas del Modelo 100", () => {
  it.effect(
    "2025: doble imposición, pagos a cuenta y familia numerosa siguen las fórmulas de la Orden HAC/277/2026",
    () =>
      Effect.gen(function* () {
        const cierre = yield* cerrarCuotaDiferencial(
          entrada(2025, {
            cuotaLiquidaEstatalIncrementada: d("3665.13"),
            cuotaLiquidaAutonomicaIncrementada: d("3665.12"),
            dobleImposicionInternacional: Option.some({
              cuotaLiquidaTotal: d("7330.25"),
              cuotaIntegraGeneral: d("6430.25"),
              cuotaIntegraAhorro: d(2400),
              baseLiquidableGeneral: d(31200),
              baseLiquidableAhorro: d(12000),
              rentas: [
                {
                  naturaleza: "general",
                  baseLiquidableGravadaEnExtranjero: d(5200),
                  impuestoSatisfechoEnExtranjero: d(1100),
                },
                {
                  naturaleza: "ahorro_ganancia",
                  baseLiquidableGravadaEnExtranjero: d(6000),
                  impuestoSatisfechoEnExtranjero: d(1080),
                },
              ],
            }),
            pagosACuenta: [
              {
                clase: "rendimientos_trabajo",
                importe: d("4000.00"),
                origen: "certificado del pagador",
              },
              {
                clase: "capital_mobiliario",
                importe: d("190.00"),
                origen: "certificado bancario",
              },
            ],
            deduccionesArt81Bis: [
              {
                tipo: "familia_numerosa",
                identificador: "titulo-general",
                beneficiario: "titulo-familia-numerosa",
                meses: TODOS.map((mes) => ({
                  mes,
                  via: "alta_seguridad_social",
                  familiaNumerosaEspecial: false,
                  hijosQueExcedenMinimo: 0,
                })),
                contribuyentesConDerecho: 1,
                cesionDerecho: false,
                cotizacionesComputables: d(2000),
                abonoAnticipadoPercibido: d(0),
              },
            ],
          })
        )

        expect(impreso(cierre)).toEqual([
          ["0585", "3665.13"],
          ["0586", "3665.12"],
          ["0587", "7330.25"],
          ["0588", "1885.20"],
          ["0595", "5445.05"],
          ["0596", "4000.00"],
          ["0597", "190.00"],
          ["0609", "4190.00"],
          ["0610", "1255.05"],
          ["0660", "1200.00"],
          ["0661", "0.00"],
          ["0670", "55.05"],
        ])
        expect(cierre.sentido).toBe("a_ingresar")
        expect(cierre.casillas[3]?.orden).toEqual(
          Option.some({
            ejercicio: 2025,
            idBoe: "BOE-A-2026-7041",
            orden: "Orden HAC/277/2026, de 25 de marzo",
          })
        )
      })
  )

  it.effect(
    "2013: la deducción del art. 80 bis entra en la cuota resultante y el resultado sale a devolver",
    () =>
      Effect.gen(function* () {
        const cierre = yield* cerrarCuotaDiferencial(
          entrada(2013, {
            cuotaLiquidaEstatalIncrementada: d(300),
            cuotaLiquidaAutonomicaIncrementada: d(290),
            deduccionArt80Bis: Option.some({
              anio: 2013,
              baseImponible: d(10000),
              rendimientosNetosReducidosTrabajoYActividades: d(9000),
              cuotaIntegraGeneralEstatal: d(600),
              cuotaIntegraGeneralAutonomica: d(600),
              baseLiquidableGeneral: d(10000),
            }),
            pagosACuenta: [
              {
                clase: "rendimientos_trabajo",
                importe: d(500),
                origen: "certificado del pagador",
              },
            ],
          })
        )

        expect(impreso(cierre)).toEqual([
          ["502", "300.00"],
          ["503", "290.00"],
          ["504", "590.00"],
          ["506", "200.00"],
          ["511", "390.00"],
          ["512", "500.00"],
          ["524", "500.00"],
          ["525", "-110.00"],
          ["530", "-110.00"],
        ])
        expect(cierre.sentido).toBe("a_devolver")
        expect(cierre.limiteDevolucionArt103.toFixed(2)).toBe("500.00")
      })
  )

  it.effect(
    "la cuota resultante nunca es negativa: la deducción que excede se limita y lo avisa",
    () =>
      Effect.gen(function* () {
        const cierre = yield* cerrarCuotaDiferencial(
          entrada(2019, {
            cuotaLiquidaEstatalIncrementada: d(60),
            cuotaLiquidaAutonomicaIncrementada: d(40),
            retencionesRendimientosBonificados: Option.some(d(150)),
            pagosACuenta: [
              {
                clase: "rendimientos_trabajo",
                importe: d("35.10"),
                origen: "certificado del pagador",
              },
            ],
          })
        )
        const bonificadas = cierre.casillas.find(
          ({ id }) => id === "retenciones_rendimientos_bonificados"
        )

        expect(bonificadas?.liquidado.toFixed(2)).toBe("100.00")
        expect(bonificadas?.avisos).toHaveLength(1)
        expect(cierre.cuotaResultanteAutoliquidacion.toFixed(2)).toBe("0.00")
        expect(cierre.resultadoDeclaracion.toFixed(2)).toBe("-35.10")
      })
  )

  it.effect(
    "maternidad del Manual 2025 (caso a): de una cuota diferencial de 1.500 a −1.116,67",
    () =>
      Effect.gen(function* () {
        const requisito = {
          _tag: "AltaPosterior",
          fechaTreintaDiasCotizados: "2025-05-20",
        } as const
        const hijo = {
          vinculo: "naturaleza",
          derechoMinimoDescendientes: true,
          contribuyentesConDerecho: 1,
          cotizacionesPosterioresAlNacimiento: d(475),
          requisitoDesde2023: requisito,
          mesesConComplementoAyudaInfancia: [],
          derechoTransitorioComplemento2022: false,
        } as const
        const cierre = yield* cerrarCuotaDiferencial(
          entrada(2025, {
            cuotaLiquidaEstatalIncrementada: d(750),
            cuotaLiquidaAutonomicaIncrementada: d(750),
            maternidad: Option.some({
              anio: 2025,
              mesesConAltaSeguridadSocial: [],
              abonoAnticipadoPercibido: d(0),
              hijos: [
                {
                  ...hijo,
                  identificador: "mellizo-1",
                  fechaNacimientoOInscripcion: "2025-01-10",
                  gastosCustodia: Option.none(),
                },
                {
                  ...hijo,
                  identificador: "mellizo-2",
                  fechaNacimientoOInscripcion: "2025-01-10",
                  gastosCustodia: Option.none(),
                },
                {
                  ...hijo,
                  identificador: "mayor",
                  fechaNacimientoOInscripcion: "2022-09-02",
                  gastosCustodia: Option.some({
                    mesesConGastoMesCompleto: [1, 2, 3, 4, 5, 6],
                    gastoEfectivoNoSubvencionado: d(2290),
                    mesInicioSegundoCiclo: 9,
                  }),
                },
              ],
            }),
          })
        )

        expect(impreso(cierre).slice(-5)).toEqual([
          ["0610", "1500.00"],
          ["0611", "2450.00"],
          ["0612", "0.00"],
          ["0613", "166.67"],
          ["0670", "-1116.67"],
        ])
        expect(cierre.limiteDevolucionArt103.toFixed(2)).toBe("2616.67")
      })
  )

  it.effect(
    "un abono anticipado mayor que la deducción sale a ingresar y no amplía la devolución",
    () =>
      Effect.gen(function* () {
        const cierre = yield* cerrarCuotaDiferencial(
          entrada(2016, {
            cuotaLiquidaEstatalIncrementada: d(100),
            cuotaLiquidaAutonomicaIncrementada: d(100),
            pagosACuenta: [
              {
                clase: "rendimientos_trabajo",
                importe: d(300),
                origen: "certificado del pagador",
              },
            ],
            deduccionesArt81Bis: [
              {
                tipo: "descendiente_discapacidad",
                identificador: "hija",
                beneficiario: "hija",
                meses: [1, 2, 3, 4, 5, 6].map((mes) => ({
                  mes,
                  via: "prestacion_desempleo_o_pension",
                  familiaNumerosaEspecial: false,
                  hijosQueExcedenMinimo: 0,
                })),
                contribuyentesConDerecho: 1,
                cesionDerecho: false,
                cotizacionesComputables: d(0),
                abonoAnticipadoPercibido: d(1200),
              },
            ],
          })
        )

        expect(impreso(cierre).slice(-3)).toEqual([
          ["562", "600.00"],
          ["563", "1200.00"],
          ["600", "500.00"],
        ])
        expect(cierre.limiteDevolucionArt103.toFixed(2)).toBe("300.00")
      })
  )

  it.effect(
    "hasta 2018 las retenciones atribuidas van a una sola casilla; desde 2019, a la de su clase",
    () =>
      Effect.gen(function* () {
        const pagos = [
          {
            clase: "atribucion_capital_mobiliario",
            importe: d("10.00"),
            origen: "comunidad de bienes",
          },
          {
            clase: "atribucion_capital_inmobiliario",
            importe: d("20.00"),
            origen: "comunidad de bienes",
          },
        ] as const
        const en2018 = yield* cerrarCuotaDiferencial(
          entrada(2018, { pagosACuenta: pagos })
        )
        const en2019 = yield* cerrarCuotaDiferencial(
          entrada(2019, { pagosACuenta: pagos })
        )
        const delBloque = (cierre: CierreCuotaDiferencial) =>
          impreso(cierre).filter(([numero]) =>
            ["0592", "0593", "0600", "0609"].includes(numero)
          )

        expect(delBloque(en2018)).toEqual([
          ["0600", "30.00"],
          ["0609", "30.00"],
        ])
        expect(delBloque(en2019)).toEqual([
          ["0592", "10.00"],
          ["0593", "20.00"],
          ["0609", "30.00"],
        ])
      })
  )

  it.effect(
    "2026 calcula el cierre pero sin números de casilla: su modelo aún no se ha publicado",
    () =>
      Effect.gen(function* () {
        const cierre = yield* cerrarCuotaDiferencial(
          entrada(2026, {
            cuotaLiquidaEstatalIncrementada: d(10),
            cuotaLiquidaAutonomicaIncrementada: d(10),
          })
        )

        expect(
          cierre.casillas.every(({ numero }) => Option.isNone(numero))
        ).toBe(true)
        expect(cierre.resultadoDeclaracion.toFixed(2)).toBe("20.00")
      })
  )

  it.effect(
    "señala en el cierre el empate a medio céntimo de una casilla liquidada",
    () =>
      Effect.gen(function* () {
        const cierre = yield* cerrarCuotaDiferencial(
          entrada(2024, {
            cuotaLiquidaEstatalIncrementada: d(500),
            cuotaLiquidaAutonomicaIncrementada: d(500),
            dobleImposicionInternacional: Option.some({
              cuotaLiquidaTotal: d(1000),
              cuotaIntegraGeneral: d(1000),
              cuotaIntegraAhorro: d(0),
              baseLiquidableGeneral: d(10000),
              baseLiquidableAhorro: d(0),
              rentas: [
                {
                  naturaleza: "general",
                  baseLiquidableGravadaEnExtranjero: d("100.05"),
                  impuestoSatisfechoEnExtranjero: d(50),
                },
              ],
            }),
          })
        )

        expect(cierre.empatesMedioCentimo).toEqual([
          "deduccion_doble_imposicion_internacional",
        ])
        expect(cierre.cuotaResultanteAutoliquidacion.toFixed(2)).toBe("989.99")
      })
  )

  it.effect("rechaza entradas que el modelo del ejercicio no admite", () =>
    Effect.gen(function* () {
      const compensacion2016 = yield* Effect.flip(
        cerrarCuotaDiferencial(
          entrada(2016, {
            compensacionFiscalCapitalMobiliario: Option.some(d(10)),
          })
        )
      )
      const regularizacion2014 = yield* Effect.flip(
        cerrarCuotaDiferencial(
          entrada(2014, { regularizacionAbonosDescendientesSinMinimo: d(100) })
        )
      )
      const pagoEnMilesimas = yield* Effect.flip(
        cerrarCuotaDiferencial(
          entrada(2020, {
            pagosACuenta: [
              {
                clase: "rendimientos_trabajo",
                importe: d("10.005"),
                origen: "certificado del pagador",
              },
            ],
          })
        )
      )
      const da61En2024 = yield* Effect.flip(
        cerrarCuotaDiferencial(
          entrada(2024, {
            deduccionObtencionRendimientosTrabajo: Option.some({
              anio: 2024,
              rendimientosIntegrosTrabajoRelacionLaboral: d(15000),
              rentasDistintasNoExentas: d(0),
              rendimientosNetosTrabajoComputados: d(10000),
              baseLiquidableGeneral: d(10000),
              cuotaIntegraGeneral: d(500),
            }),
          })
        )
      )

      expect(compensacion2016).toMatchObject({
        campo: "compensacionFiscalCapitalMobiliario",
      })
      expect(regularizacion2014).toMatchObject({
        campo: "regularizacionAbonos",
      })
      expect(pagoEnMilesimas).toMatchObject({
        campo: "pagosACuenta.rendimientos_trabajo",
      })
      expect(da61En2024).toMatchObject({ campo: "anio" })
    })
  )

  it.effect(
    "el metadato normativo distingue lo cotejado en el BOE de lo que depende de un criterio AEAT o de una analogía",
    () =>
      Effect.gen(function* () {
        const pagos = [
          {
            clase: "rendimientos_trabajo",
            importe: d("1500.00"),
            origen: "certificado del pagador",
          },
        ] as const
        const soloDeclarados = yield* cerrarCuotaDiferencial(
          entrada(2016, {
            cuotaLiquidaEstatalIncrementada: d("700.00"),
            cuotaLiquidaAutonomicaIncrementada: d("650.00"),
            pagosACuenta: pagos,
          })
        )
        const conDobleImposicion = yield* cerrarCuotaDiferencial(
          entrada(2016, {
            cuotaLiquidaEstatalIncrementada: d("700.00"),
            cuotaLiquidaAutonomicaIncrementada: d("650.00"),
            pagosACuenta: pagos,
            dobleImposicionInternacional: Option.some({
              cuotaLiquidaTotal: d(1350),
              cuotaIntegraGeneral: d(1350),
              cuotaIntegraAhorro: d(0),
              baseLiquidableGeneral: d(9000),
              baseLiquidableAhorro: d(0),
              rentas: [
                {
                  naturaleza: "general",
                  baseLiquidableGravadaEnExtranjero: d(1000),
                  impuestoSatisfechoEnExtranjero: d(100),
                },
              ],
            }),
          })
        )
        const dobleImposicion = conDobleImposicion.casillas.find(
          ({ id }) => id === "deduccion_doble_imposicion_internacional"
        )

        expect(soloDeclarados.estadoVerificacion).toBe("verificado_boe")
        expect(
          soloDeclarados.casillas.every(
            ({ procedencia }) =>
              procedencia.referencias.some(
                ({ idBoe }) => idBoe === "BOE-A-2017-3080"
              ) && procedencia.estado === "verificado_boe"
          )
        ).toBe(true)
        expect(conDobleImposicion.estadoVerificacion).toBe(
          "pendiente_verificacion"
        )
        expect(dobleImposicion?.procedenciaRedondeo.estado).toBe(
          "pendiente_verificacion"
        )
        expect(dobleImposicion?.procedenciaRedondeo.referencias[0]?.idBoe).toBe(
          "BOE-A-1998-29216"
        )
      })
  )
})
