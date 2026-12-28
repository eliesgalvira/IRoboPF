/** Las reglas del catálogo normativo en la forma que usa la liquidación legacy. */
import Decimal from "decimal.js"

import type {
  ConceptoMinimo,
  ReglaEscala,
  ReglaMinimos,
  Segmento,
} from "../../../catalogo/esquema"
import { crearImporteMonetario as importe } from "../../dinero/importe-monetario"
import type {
  TramoIrpf,
  TramosIrpf,
} from "../../normativa/datos/irpf-estatal-2012-2026"

const cuotaPublicada = ({ anclaje }: Segmento): Decimal => {
  if (anclaje._tag === "Indeterminado")
    throw new Error(`Anclaje indeterminado: ${anclaje.motivo}`)
  return importe(anclaje.valor)
}

/**
 * La cuota publicada de un segmento si no es la que acumula el anterior. La ley
 * redondea cada una al céntimo y la liquidación legacy acumula sin redondear:
 * solo una diferencia mayor es un salto legal.
 */
const saltoLegal = (
  anterior: Segmento | undefined,
  segmento: Segmento
): Decimal | undefined => {
  const publicada = cuotaPublicada(segmento)
  if (anterior === undefined) return undefined
  const acumulada = importe(segmento.referencia)
    .minus(anterior.referencia)
    .times(anterior.tipo)
    .div(100)
    .plus(cuotaPublicada(anterior))
  return acumulada.minus(publicada).abs().gt("0.01") ? publicada : undefined
}

/** Los tramos de una escala o de su suma con una adición (DA 35.ª, 2012-2014). */
export const tramosDe = (escalas: ReadonlyArray<ReglaEscala>): TramosIrpf => {
  const saltos = escalas.flatMap(({ segmentos }) =>
    segmentos.map((segmento, i) => saltoLegal(segmentos[i - 1], segmento))
  )
  if (escalas.length > 1 && saltos.some((salto) => salto !== undefined))
    throw new Error("Salto legal en una suma de escalas")

  const limites = escalas.flatMap(({ segmentos }) =>
    segmentos.map(({ hasta }) => hasta?.valor ?? "Infinity")
  )
  return [...new Set(limites)]
    .sort((a, b) => importe(a).cmp(b))
    .map((limite, i): TramoIrpf => {
      const tipos = escalas.map(
        ({ segmentos }) =>
          segmentos.find(({ hasta }) =>
            importe(limite).lte(hasta?.valor ?? Infinity)
          )!.tipo
      )
      const tipo = Decimal.sum(...tipos).div(100)
      const salto = saltos[i]
      return salto === undefined
        ? [importe(limite), tipo]
        : [importe(limite), tipo, salto]
    })
}

export const minimosDe = ({ cuantias, generalMayor65 }: ReglaMinimos) => {
  const cuantia = (concepto: ConceptoMinimo) => importe(cuantias[concepto])
  const general = cuantia("contribuyente.general")
  const discapacidad = (
    quien: "contribuyente" | "descendiente" | "ascendiente"
  ) =>
    ({
      grado33Hasta65: cuantia(`discapacidad.${quien}.grado33`),
      grado65OMas: cuantia(`discapacidad.${quien}.grado65`),
      gastosAsistencia: cuantia(`discapacidad.${quien}.asistencia`),
    }) as const

  return {
    contribuyente: {
      general,
      // Illes Balears publica un general propio para mayores de 65: aquí es el
      // general común más un adicional mayor.
      adicionalMayor65: importe(generalMayor65 ?? general)
        .minus(general)
        .plus(cuantia("contribuyente.adicional_mayor65")),
      adicionalMayor75: cuantia("contribuyente.adicional_mayor75"),
    },
    descendientes: {
      primero: cuantia("descendientes.primero"),
      segundo: cuantia("descendientes.segundo"),
      tercero: cuantia("descendientes.tercero"),
      cuartoYSiguientes: cuantia("descendientes.cuarto_y_siguientes"),
      adicionalMenorTres: cuantia("descendientes.adicional_menor3"),
    },
    ascendientes: {
      mayor65OConDiscapacidad: cuantia("ascendientes.mayor65_o_discapacidad"),
      adicionalMayor75: cuantia("ascendientes.adicional_mayor75"),
    },
    discapacidad: {
      contribuyente: discapacidad("contribuyente"),
      descendiente: discapacidad("descendiente"),
      ascendiente: discapacidad("ascendiente"),
    },
  } as const
}

export type MinimosPersonalesFamiliaresIrpf = ReturnType<typeof minimosDe>
export type MinimoDiscapacidadIrpf =
  MinimosPersonalesFamiliaresIrpf["discapacidad"]["contribuyente"]
