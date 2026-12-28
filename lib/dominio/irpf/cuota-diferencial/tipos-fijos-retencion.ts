import Decimal from "decimal.js"
import { Effect, Option } from "effect"

import type { AnioFiscal } from "../../normativa/anio-fiscal"
import { leerFechaIso } from "./calendario"
import { entradaInvalida } from "./errores"
import {
  comoPendiente,
  procedencia,
  REFERENCIAS,
  type ProcedenciaPaso,
} from "./procedencia"

/**
 * Porcentajes fijos de retención e ingreso a cuenta (art. 101 LIRPF y art. 80
 * RIRPF) con sus elevaciones temporales:
 * - 2012-2014: los porcentajes del 19 % pasan al 21 % y el 35 % de
 *   administradores al 42 % (DA 35.ª.4 LIRPF).
 * - 2015: el 19 % es el 20 % si la obligación de retener nace antes del 12 de
 *   julio y el 19,5 % desde ese día; administradores, 37 % (DA 31.ª.3 LIRPF).
 */

export type ClaseRentaTipoGeneral =
  | "capital_mobiliario"
  | "arrendamiento_inmuebles_urbanos"
  | "ganancias_reembolso_iic"
  | "premios"
  | "propiedad_intelectual_no_autor"

export type ClaseTipoFijoTrabajo =
  | "administradores_consejeros"
  | "administradores_entidad_inferior_100000"
  | "cursos_conferencias_obras"
  | "obras_volumen_inferior_15000"
  | "atrasos_ejercicios_anteriores"

export interface TipoFijoRetencion {
  readonly _tag: "TipoFijoRetencion"
  readonly anio: AnioFiscal
  /** Nacimiento de la obligación de retener; sólo se exige donde el porcentaje depende de ella. */
  readonly fecha: Option.Option<string>
  readonly porcentaje: Decimal
  readonly regla: string
  readonly procedencia: ProcedenciaPaso
}

const d = (valor: Decimal.Value) => new Decimal(valor)
const CORTE_2015 = "2015-07-12"

/**
 * Valida la fecha si viene y la exige cuando el porcentaje cambia dentro del
 * ejercicio (12-7-2015 y, para cursos y conferencias, 1-9-2012): sin ella no
 * se supone el 31 de diciembre.
 */
const validarFecha = Effect.fn("TiposFijos.validarFecha")(function* (
  anio: AnioFiscal,
  fecha: Option.Option<string>,
  cambiaDentroDelEjercicio: boolean
) {
  if (Option.isNone(fecha)) {
    return cambiaDentroDelEjercicio
      ? yield* Effect.fail(
          entradaInvalida(
            "fecha",
            `El porcentaje de ${anio} cambia dentro del ejercicio: hace falta la fecha en que nace la obligación de retener.`
          )
        )
      : fecha
  }

  const leida = leerFechaIso(fecha.value)

  if (Option.isNone(leida) || leida.value.anio !== anio) {
    return yield* Effect.fail(
      entradaInvalida(
        "fecha",
        "Debe ser una fecha AAAA-MM-DD del propio ejercicio (nacimiento de la obligación de retener)."
      )
    )
  }

  return fecha
})

const antesDe = (fecha: Option.Option<string>, corte: string) =>
  Option.exists(fecha, (valor) => valor < corte)

const tipo = (
  anio: AnioFiscal,
  fecha: Option.Option<string>,
  porcentaje: Decimal.Value,
  regla: string,
  procedenciaTipo: ProcedenciaPaso
): TipoFijoRetencion => ({
  _tag: "TipoFijoRetencion",
  anio,
  fecha,
  porcentaje: d(porcentaje),
  regla,
  procedencia: procedenciaTipo,
})

/** Porcentaje general del 19 % (y sus elevaciones) del art. 101.4, 6, 7, 8 y 9 LIRPF. */
const porcentajeGeneral = (
  anio: AnioFiscal,
  fecha: Option.Option<string>
): { readonly porcentaje: Decimal; readonly regla: string } =>
  anio <= 2014
    ? { porcentaje: d(21), regla: "19 % elevado al 21 % (DA 35.ª.4 LIRPF)" }
    : anio === 2015
      ? antesDe(fecha, CORTE_2015)
        ? {
            porcentaje: d(20),
            regla:
              "20 %: obligación nacida antes del 12-7-2015 (DA 31.ª.3.d LIRPF)",
          }
        : {
            porcentaje: d("19.5"),
            regla:
              "19,5 %: obligación nacida desde el 12-7-2015 (DA 31.ª.3.d LIRPF)",
          }
      : { porcentaje: d(19), regla: "19 % (art. 101 LIRPF)" }

export const tipoRetencionRentaGeneral = Effect.fn("TiposFijos.rentaGeneral")(
  function* ({
    anio,
    clase,
    fecha,
  }: {
    readonly anio: AnioFiscal
    readonly clase: ClaseRentaTipoGeneral
    readonly fecha: Option.Option<string>
  }) {
    const fechaEfectiva = yield* validarFecha(anio, fecha, anio === 2015)

    if (clase === "propiedad_intelectual_no_autor" && anio >= 2023) {
      return tipo(
        anio,
        fechaEfectiva,
        15,
        "15 % para la propiedad intelectual cuando el contribuyente no es el autor (art. 101.4 LIRPF desde 2023)",
        procedencia([REFERENCIAS.lirpfArt101Desde2023])
      )
    }

    const general = porcentajeGeneral(anio, fechaEfectiva)

    return tipo(
      anio,
      fechaEfectiva,
      general.porcentaje,
      general.regla,
      procedencia([
        anio <= 2014
          ? REFERENCIAS.lirpfDa35
          : anio === 2015
            ? REFERENCIAS.lirpfDa31
            : REFERENCIAS.lirpfArt101Desde2015,
        ...(anio <= 2014 ? [REFERENCIAS.lirpfArt101Hasta2014] : []),
      ])
    )
  }
)

/** Tipo fijo de retención de capital mobiliario: 21 % (2012-2014), 20 % / 19,5 % (2015), 19 % (2016-2026). */
export const tipoRetencionCapitalMobiliario = (
  anio: AnioFiscal,
  fecha: Option.Option<string>
) => tipoRetencionRentaGeneral({ anio, clase: "capital_mobiliario", fecha })

export const tipoRetencionFijoTrabajo = Effect.fn("TiposFijos.trabajo")(
  function* ({
    anio,
    clase,
    fecha,
  }: {
    readonly anio: AnioFiscal
    readonly clase: ClaseTipoFijoTrabajo
    readonly fecha: Option.Option<string>
  }) {
    const fechaEfectiva = yield* validarFecha(
      anio,
      fecha,
      anio === 2015
        ? clase !== "administradores_consejeros"
        : anio === 2012 && clase === "cursos_conferencias_obras"
    )
    const referenciaTrabajo =
      anio <= 2014
        ? REFERENCIAS.rirpfArt80Hasta2014
        : REFERENCIAS.rirpfArt80Desde2015

    switch (clase) {
      case "administradores_consejeros":
        return anio <= 2014
          ? tipo(
              anio,
              fechaEfectiva,
              42,
              "35 % elevado al 42 % (DA 35.ª.4 LIRPF)",
              procedencia([REFERENCIAS.lirpfDa35, referenciaTrabajo])
            )
          : anio === 2015
            ? tipo(
                anio,
                fechaEfectiva,
                37,
                "37 % en 2015 (DA 31.ª.3.e LIRPF)",
                procedencia([REFERENCIAS.lirpfDa31, referenciaTrabajo])
              )
            : tipo(
                anio,
                fechaEfectiva,
                35,
                "35 % (art. 101.2 LIRPF y art. 80.1.3.º RIRPF)",
                procedencia([
                  REFERENCIAS.lirpfArt101Desde2015,
                  referenciaTrabajo,
                ])
              )
      case "administradores_entidad_inferior_100000": {
        if (anio <= 2014) {
          return yield* Effect.fail(
            entradaInvalida(
              "clase",
              "El porcentaje reducido para entidades con cifra de negocios inferior a 100.000 euros existe desde 2015."
            )
          )
        }

        const general = porcentajeGeneral(anio, fechaEfectiva)

        return tipo(
          anio,
          fechaEfectiva,
          general.porcentaje,
          `${general.regla}; administradores de entidades con cifra de negocios inferior a 100.000 euros (art. 101.2 LIRPF)`,
          procedencia([
            anio === 2015
              ? REFERENCIAS.lirpfDa31
              : REFERENCIAS.lirpfArt101Desde2015,
            referenciaTrabajo,
          ])
        )
      }
      case "cursos_conferencias_obras":
        return anio === 2012 && antesDe(fechaEfectiva, "2012-09-01")
          ? tipo(
              anio,
              fechaEfectiva,
              15,
              "15 % hasta el 31-8-2012 (art. 101.3 LIRPF antes del RDL 20/2012)",
              procedencia([REFERENCIAS.lirpfArt101Hasta2014])
            )
          : anio <= 2014
            ? tipo(
                anio,
                fechaEfectiva,
                21,
                "19 % desde el 1-9-2012 elevado al 21 % (RDL 20/2012 y DA 35.ª.4 LIRPF)",
                procedencia([
                  REFERENCIAS.lirpfArt101Hasta2014,
                  REFERENCIAS.lirpfDa35,
                ])
              )
            : anio === 2015 && antesDe(fechaEfectiva, CORTE_2015)
              ? tipo(
                  anio,
                  fechaEfectiva,
                  19,
                  "19 % antes del 12-7-2015 (DA 31.ª.3.a LIRPF)",
                  procedencia([REFERENCIAS.lirpfDa31])
                )
              : tipo(
                  anio,
                  fechaEfectiva,
                  15,
                  "15 % (art. 101.3 LIRPF y art. 80.1.4.º RIRPF)",
                  procedencia([
                    REFERENCIAS.lirpfArt101Desde2015,
                    referenciaTrabajo,
                  ])
                )
      case "obras_volumen_inferior_15000":
        if (anio < 2023) {
          return yield* Effect.fail(
            entradaInvalida(
              "clase",
              "El 7 % para obras literarias, artísticas o científicas existe desde 2023."
            )
          )
        }

        return tipo(
          anio,
          fechaEfectiva,
          7,
          "7 % para obras con rendimientos del ejercicio anterior inferiores a 15.000 euros y más del 75 % del total (art. 101.3 LIRPF)",
          procedencia([
            REFERENCIAS.lirpfArt101Desde2023,
            comoPendiente(
              REFERENCIAS.rirpfArt80Desde2015,
              "El art. 80.1.4.º RIRPF incorpora el 7 % el 7-12-2023 (RD 1008/2023); la ley lo fija desde el 1-1-2023."
            ),
          ])
        )
      case "atrasos_ejercicios_anteriores":
        return tipo(
          anio,
          fechaEfectiva,
          15,
          "15 % para atrasos imputables a ejercicios anteriores (art. 80.1.5.º RIRPF)",
          procedencia([referenciaTrabajo])
        )
    }
  }
)
