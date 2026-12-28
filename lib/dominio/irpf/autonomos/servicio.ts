// Servicio Effect sobre los cálculos puros del módulo: cada operación abre
// un span con el ejercicio, el desenlace y el estado de procedencia.
import { Context, Effect, Layer } from "effect"

import type { AnioFiscal } from "../../normativa/anio-fiscal"
import {
  calcularModelo130,
  type DatosModelo130,
  type Modelo130,
} from "./modelo-130"
import {
  calcularModelo131,
  calcularRendimientoModulos,
  type DatosModelo131,
  type DatosModulos,
  type Modelo131,
  type RendimientoModulos,
} from "./modulos"
import {
  calcularReducciones,
  type DatosReducciones,
  type Reducciones,
} from "./reducciones"
import {
  calcularRendimientoNeto,
  type DatosRendimiento,
  type RendimientoNeto,
} from "./rendimiento-neto"
import {
  calcularCotizacion2022,
  calcularRegularizacion,
  type CotizacionBaseElegida,
  type DatosBaseElegida2022,
  type DatosIngresosReales,
  type RegularizacionReta,
} from "./reta"
import {
  calcularRetencion,
  type DatosRetencion,
  type Retencion,
} from "./retenciones"
import type { Resultado } from "./traza"

export interface ServicioCalculoAutonomos {
  readonly rendimientoNeto: (
    datos: DatosRendimiento
  ) => Effect.Effect<Resultado<RendimientoNeto>>
  readonly reducciones: (
    datos: DatosReducciones
  ) => Effect.Effect<Resultado<Reducciones>>
  readonly cotizacion2022: (
    datos: DatosBaseElegida2022
  ) => Effect.Effect<Resultado<CotizacionBaseElegida>>
  readonly regularizacionReta: (
    datos: DatosIngresosReales
  ) => Effect.Effect<Resultado<RegularizacionReta>>
  readonly modelo130: (
    datos: DatosModelo130
  ) => Effect.Effect<Resultado<Modelo130>>
  readonly modulos: (
    datos: DatosModulos
  ) => Effect.Effect<Resultado<RendimientoModulos>>
  readonly modelo131: (
    datos: DatosModelo131
  ) => Effect.Effect<Resultado<Modelo131>>
  readonly retencion: (
    datos: DatosRetencion
  ) => Effect.Effect<Resultado<Retencion>>
}

const anotar = <A>(ejercicio: AnioFiscal | string, resultado: Resultado<A>) =>
  Effect.annotateCurrentSpan({
    ejercicio,
    desenlace: resultado._tag,
    procedencia:
      resultado._tag === "Calculado" ? resultado.estado : "sin-importe",
    provisional: resultado._tag === "Calculado" && resultado.provisional,
  })

export class CalculoAutonomos extends Context.Service<
  CalculoAutonomos,
  ServicioCalculoAutonomos
>()("irobopf/lib/dominio/irpf/autonomos/servicio/CalculoAutonomos") {
  static readonly layer = Layer.succeed(CalculoAutonomos, {
    rendimientoNeto: Effect.fn("CalculoAutonomos.rendimientoNeto")(function* (
      datos: DatosRendimiento
    ) {
      const resultado = calcularRendimientoNeto(datos)
      yield* anotar(datos.ejercicio, resultado)
      return resultado
    }),
    reducciones: Effect.fn("CalculoAutonomos.reducciones")(function* (
      datos: DatosReducciones
    ) {
      const resultado = calcularReducciones(datos)
      yield* anotar(datos.ejercicio, resultado)
      return resultado
    }),
    cotizacion2022: Effect.fn("CalculoAutonomos.cotizacion2022")(function* (
      datos: DatosBaseElegida2022
    ) {
      const resultado = calcularCotizacion2022(datos)
      yield* anotar(2022, resultado)
      return resultado
    }),
    regularizacionReta: Effect.fn("CalculoAutonomos.regularizacionReta")(
      function* (datos: DatosIngresosReales) {
        const resultado = calcularRegularizacion(datos)
        yield* anotar(datos.ejercicio, resultado)
        return resultado
      }
    ),
    modelo130: Effect.fn("CalculoAutonomos.modelo130")(function* (
      datos: DatosModelo130
    ) {
      const resultado = calcularModelo130(datos)
      yield* anotar(datos.ejercicio, resultado)
      return resultado
    }),
    modulos: Effect.fn("CalculoAutonomos.modulos")(function* (
      datos: DatosModulos
    ) {
      const resultado = calcularRendimientoModulos(datos)
      yield* anotar(datos.ejercicio, resultado)
      return resultado
    }),
    modelo131: Effect.fn("CalculoAutonomos.modelo131")(function* (
      datos: DatosModelo131
    ) {
      const resultado = calcularModelo131(datos)
      yield* anotar(datos.ejercicio, resultado)
      return resultado
    }),
    retencion: Effect.fn("CalculoAutonomos.retencion")(function* (
      datos: DatosRetencion
    ) {
      const resultado = calcularRetencion(datos)
      yield* anotar(datos.fecha, resultado)
      return resultado
    }),
  })
}
