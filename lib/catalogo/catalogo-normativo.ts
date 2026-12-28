// Servicio del catálogo normativo versionado (Parnas v2, módulos Publicaciones
// y Normativa aplicable). La capa compila el catálogo una sola vez: si no
// compila, la capa falla con todos los diagnósticos. Cada consulta devuelve la
// resolución con su procedencia o falla con `SinCobertura`; nunca recurre a
// otro ejercicio ni a otra residencia.
import { Context, Effect, Layer, Schema } from "effect"

import {
  type CatalogoCompilado,
  type CatalogoInvalido,
  compilarCatalogo,
} from "./compilar"
import {
  type CoberturaCatalogo,
  type Consulta,
  coberturaDe,
  consultar,
  type Resolucion,
} from "./consulta"
import datosTarifasMinimos from "./datos/tarifas-minimos-2012-2026.json"
import {
  Componente,
  FechaCivil,
  Gravamen,
  Residencia,
  type Sha256,
} from "./esquema"

// Ninguna aplicación cubre esa residencia, gravamen, componente y devengo.
export class SinCobertura extends Schema.TaggedErrorClass<SinCobertura>()(
  "SinCobertura",
  {
    residencia: Residencia,
    gravamen: Gravamen,
    componente: Componente,
    devengo: FechaCivil,
  }
) {}

export interface ServicioCatalogoNormativo {
  // SHA-256 de la representación canónica: cambia con cualquier dato y no con
  // el orden de los conjuntos.
  readonly identidad: Sha256
  readonly corte: FechaCivil
  readonly cobertura: CoberturaCatalogo
  readonly consultar: (
    consulta: Consulta
  ) => Effect.Effect<Resolucion, SinCobertura>
}

const servicioDe = (
  catalogo: CatalogoCompilado
): ServicioCatalogoNormativo => ({
  identidad: catalogo.identidad,
  corte: catalogo.corte,
  cobertura: coberturaDe(catalogo),
  consultar: Effect.fn("CatalogoNormativo.consultar")(function* (
    consulta: Consulta
  ) {
    yield* Effect.annotateCurrentSpan(
      "catalogo.residencia",
      consulta.residencia
    )
    yield* Effect.annotateCurrentSpan(
      "catalogo.componente",
      consulta.componente
    )
    yield* Effect.annotateCurrentSpan("catalogo.devengo", consulta.devengo)
    const resultado = consultar(catalogo, consulta)
    if (resultado._tag === "SinCobertura") {
      return yield* new SinCobertura({
        residencia: consulta.residencia,
        gravamen: consulta.gravamen,
        componente: consulta.componente,
        devengo: consulta.devengo,
      })
    }
    return resultado.resolucion
  }),
})

export class CatalogoNormativo extends Context.Service<
  CatalogoNormativo,
  ServicioCatalogoNormativo
>()("irobopf/lib/catalogo/catalogo-normativo/CatalogoNormativo") {
  static readonly layerDesde = (
    entrada: unknown
  ): Layer.Layer<CatalogoNormativo, CatalogoInvalido> =>
    Layer.effect(
      CatalogoNormativo,
      compilarCatalogo(entrada).pipe(Effect.map(servicioDe))
    )

  // Tarifas y mínimos 2012–2026, generado por
  // `scripts/ingerir-catalogo-tarifas-minimos.ts`.
  static readonly layer = CatalogoNormativo.layerDesde(datosTarifasMinimos)
}
