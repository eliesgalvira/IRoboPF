import { Match } from "effect"

import { cuotaEscala } from "../../../../catalogo/escala"
import { centimosAEuros } from "../../../dinero/importe-monetario"
import type { Desempate } from "../../trabajo/traza-normativa"
import {
  cuantizarCasilla,
  type ImporteCasilla,
  type ImporteCasillaCuantizado,
} from "../casilla-modelo-100"
import type {
  CasillasAhorroCuotaMinorada,
  EscalaAhorro,
  NormativaAhorro,
} from "./normativa-ahorro"

export type GravamenAhorro = "estatal" | "autonomico"

export interface HechosCuotasAhorro {
  /** Base liquidable general sometida a gravamen; puede ser cero o negativa. */
  readonly baseLiquidableGeneralCentimos: number
  /** Base liquidable del ahorro, nunca negativa. */
  readonly baseLiquidableAhorroCentimos: number
  /** Mínimo personal y familiar total de cada parte (arts. 56.3 y 57 a 61). */
  readonly minimoPersonalYFamiliarCentimos: Readonly<
    Record<GravamenAhorro, number>
  >
}

/** Casilla que consigna una escala aplicada a la base de otra casilla. */
export interface CuotaPorEscala extends ImporteCasillaCuantizado {
  readonly escala: EscalaAhorro
  readonly base: ImporteCasilla
  /** Índice del segmento de `escala.regla` que contiene la base. */
  readonly segmento: number
}

export interface CuotaAhorroGravamen {
  readonly gravamen: GravamenAhorro
  /** Parte del mínimo que forma parte de la base del ahorro (art. 56.2). */
  readonly minimoAhorro: ImporteCasilla
  /** Escala ordinaria y, en la parte estatal de 2012-2014, el complemento. */
  readonly sumandos: ReadonlyArray<CuotaPorEscala>
  /** Escala aplicada al mínimo del ahorro que minora la cuota, desde 2015. */
  readonly minoracion: CuotaPorEscala | null
  /** Suma de sumandos menos minoración, en céntimos ya consignados. */
  readonly cuota: ImporteCasilla
}

export interface CuotasAhorro {
  readonly normativa: NormativaAhorro
  readonly baseLiquidableAhorro: ImporteCasilla
  readonly estatal: CuotaAhorroGravamen
  readonly autonomico: CuotaAhorroGravamen
  /** Cuota del ahorro estatal más autonómica. No es casilla del modelo. */
  readonly cuotaCentimos: number
}

const aplicarEscala = (
  escala: EscalaAhorro,
  base: ImporteCasilla,
  casilla: string | null,
  desempate: Desempate
): CuotaPorEscala => {
  const cuota = cuotaEscala(escala.regla, centimosAEuros(base.centimos))
  // La resolución descarta anclajes indeterminados y el compilador del
  // catálogo exige segmentos contiguos en céntimos desde 0: toda base no
  // negativa en céntimos tiene cuota exacta.
  if (cuota._tag !== "Exacta") {
    throw new Error(
      `${escala.regla.id}: sin cuota exacta sobre ${base.centimos} céntimos (${cuota._tag})`
    )
  }
  return {
    ...cuantizarCasilla(casilla, cuota.valor, desempate),
    escala,
    base,
    segmento: cuota.segmento,
  }
}

const cuotaGravamen = ({
  gravamen,
  minimoAhorro,
  sumandos,
  minoracion,
  casilla,
}: Omit<CuotaAhorroGravamen, "cuota"> & {
  readonly casilla: string | null
}): CuotaAhorroGravamen => ({
  gravamen,
  minimoAhorro,
  sumandos,
  minoracion,
  cuota: {
    casilla,
    centimos:
      sumandos.reduce((total, sumando) => total + sumando.centimos, 0) -
      (minoracion === null ? 0 : minoracion.centimos),
  },
})

/**
 * Cuotas estatal y autonómica de la base liquidable del ahorro de un
 * ejercicio, casilla a casilla del Modelo 100.
 *
 * El remanente de cada mínimo es la parte que la base liquidable general no
 * absorbe, limitada a la base del ahorro (art. 56.2): se calcula por separado
 * para el mínimo estatal y el autonómico. Cada aplicación de escala se
 * consigna al céntimo en su casilla y las cuotas se obtienen sumando y
 * restando esos céntimos, como ordena el modelo; el resultado exacto previo
 * queda en `exacto`.
 */
export const calcularCuotasAhorro = (
  normativa: NormativaAhorro,
  hechos: HechosCuotasAhorro,
  desempate: Desempate = "mitadArriba"
): CuotasAhorro => {
  const ahorro = hechos.baseLiquidableAhorroCentimos
  const general = Math.max(0, hechos.baseLiquidableGeneralCentimos)
  const minimoAhorroCentimos = (gravamen: GravamenAhorro) =>
    Math.min(
      ahorro,
      Math.max(0, hechos.minimoPersonalYFamiliarCentimos[gravamen] - general)
    )
  const cuotas = (
    baseLiquidableAhorro: ImporteCasilla,
    estatal: CuotaAhorroGravamen,
    autonomico: CuotaAhorroGravamen
  ): CuotasAhorro => ({
    normativa,
    baseLiquidableAhorro,
    estatal,
    autonomico,
    cuotaCentimos: estatal.cuota.centimos + autonomico.cuota.centimos,
  })

  return Match.valueTags(normativa, {
    GravarBaseNetaDeMinimo: ({ escalas, modelo: { casillas } }) => {
      const parte = (
        gravamen: GravamenAhorro,
        escalasParte: ReadonlyArray<readonly [EscalaAhorro, string]>
      ) => {
        const minimoAhorro = {
          casilla: casillas.minimoAhorro[gravamen],
          centimos: minimoAhorroCentimos(gravamen),
        }
        const baseGravada = {
          casilla: casillas.baseGravada[gravamen],
          centimos: ahorro - minimoAhorro.centimos,
        }
        return cuotaGravamen({
          gravamen,
          minimoAhorro,
          sumandos: escalasParte.map(([escala, casilla]) =>
            aplicarEscala(escala, baseGravada, casilla, desempate)
          ),
          minoracion: null,
          casilla: casillas.cuota[gravamen],
        })
      }

      return cuotas(
        { casilla: casillas.baseLiquidableAhorro, centimos: ahorro },
        parte("estatal", [
          [escalas.estatal, casillas.escala.estatal],
          [escalas.complemento, casillas.complemento],
        ]),
        parte("autonomico", [[escalas.autonomica, casillas.escala.autonomico]])
      )
    },
    MinorarCuotaConLaDelMinimo: ({ escalas, modelo }) => {
      const casilla = (
        elegir: (casillas: CasillasAhorroCuotaMinorada) => string
      ) => (modelo._tag === "ModeloPublicado" ? elegir(modelo.casillas) : null)
      const base = {
        casilla: casilla((c) => c.baseLiquidableAhorro),
        centimos: ahorro,
      }
      const parte = (gravamen: GravamenAhorro, escala: EscalaAhorro) => {
        const minimoAhorro = {
          casilla: casilla((c) => c.minimoAhorro[gravamen]),
          centimos: minimoAhorroCentimos(gravamen),
        }
        return cuotaGravamen({
          gravamen,
          minimoAhorro,
          sumandos: [
            aplicarEscala(
              escala,
              base,
              casilla((c) => c.escalaSobreBase[gravamen]),
              desempate
            ),
          ],
          minoracion: aplicarEscala(
            escala,
            minimoAhorro,
            casilla((c) => c.escalaSobreMinimo[gravamen]),
            desempate
          ),
          casilla: casilla((c) => c.cuota[gravamen]),
        })
      }

      return cuotas(
        base,
        parte("estatal", escalas.estatal),
        parte("autonomico", escalas.autonomica)
      )
    },
  })
}

const aplicacionesDeEscala = (
  cuotas: CuotasAhorro
): ReadonlyArray<CuotaPorEscala> =>
  [cuotas.estatal, cuotas.autonomico].flatMap((parte) =>
    parte.minoracion === null
      ? parte.sumandos
      : [...parte.sumandos, parte.minoracion]
  )

/** Importes en céntimos por número de casilla del modelo del ejercicio. */
export const casillasModelo100 = (
  cuotas: CuotasAhorro
): Readonly<Record<string, number>> =>
  Object.fromEntries(
    [
      cuotas.baseLiquidableAhorro,
      ...[cuotas.estatal, cuotas.autonomico].flatMap((parte) => [
        parte.minimoAhorro,
        parte.cuota,
      ]),
      ...aplicacionesDeEscala(cuotas).flatMap((aplicacion) => [
        aplicacion.base,
        aplicacion,
      ]),
    ].flatMap(({ casilla, centimos }) =>
      casilla === null ? [] : [[casilla, centimos] as const]
    )
  )

/** Aplicaciones de escala cuyo céntimo decide la regla de desempate. */
export const empatesDeMedioCentimo = (
  cuotas: CuotasAhorro
): ReadonlyArray<CuotaPorEscala> =>
  aplicacionesDeEscala(cuotas).filter(
    (aplicacion) => aplicacion.empateMedioCentimo
  )
