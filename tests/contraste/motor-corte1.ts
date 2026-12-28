// Tests and the CLI are Effect entry points: run the engine's public effect directly.
// @effect-diagnostics effect/strictEffectProvide:off
import type Decimal from "decimal.js"
import { Effect, Result } from "effect"

import { CatalogoNormativo } from "../../lib/catalogo/catalogo-normativo"
import type { ReglaEscala } from "../../lib/catalogo/esquema"
import {
  centimosAEuros,
  eurosACentimos,
} from "../../lib/dominio/dinero/importe-monetario"
import {
  type HechosCorte1,
  liquidarCorte1,
  type LiquidacionCorte1,
} from "../../lib/dominio/irpf/liquidar-corte1"
import type { ReduccionPorTramos } from "../../lib/dominio/irpf/trabajo/normativa-trabajo"
import { adaptarCasoCorte1 } from "./adaptador-corte1"
import type {
  CampoContraste,
  EvidenciaRedondeoIeee754Open,
  Lecturas,
  MotorContraste,
} from "./contrastar"
import type { EmpateMotor } from "./informe-corte1"
import type { CasoContraste, Centimos } from "./modelo"

// El catálogo C1 se compila una vez; cada caso corre síncrono sobre él.
const catalogo = await Effect.runPromise(
  CatalogoNormativo.asEffect().pipe(Effect.provide(CatalogoNormativo.layer))
)

/**
 * Lectura de cada casilla del banco en `LiquidacionCorte1`. Sin rendimientos
 * del trabajo, el gasto del art. 19.2.f y la reducción del art. 20 efectivos
 * son cero.
 */
const LECTURAS_CORTE1: Record<
  CampoContraste,
  (r: LiquidacionCorte1) => Centimos
> = {
  gasto_art19_f: (r) => r.trabajo?.gastos.otrosGastos.centimos ?? 0,
  reduccion_art20: (r) => r.trabajo?.reduccion.aplicada.centimos ?? 0,
  base_imponible_general: (r) => r.bases.baseImponibleGeneral,
  base_imponible_ahorro: (r) => r.bases.baseImponibleAhorro,
  reducciones_base: (r) => r.bases.reducciones,
  base_liquidable_general: (r) => r.bases.baseLiquidableGeneral,
  base_liquidable_ahorro: (r) => r.bases.baseLiquidableAhorro,
  minimo_estatal: (r) => r.minimos.estatal.total.centimos,
  minimo_autonomico: (r) => r.minimos.autonomico.total.centimos,
  cuota_integra_estatal: (r) => r.cuotaIntegra.estatal.centimos,
  cuota_integra_autonomica: (r) => r.cuotaIntegra.autonomico.centimos,
  cuota_integra_total: (r) =>
    r.cuotaIntegra.estatal.centimos + r.cuotaIntegra.autonomico.centimos,
  cuota_liquida_estatal: (r) => r.cuotaLiquida.estatal.centimos,
  cuota_liquida_autonomica: (r) => r.cuotaLiquida.autonomico.centimos,
  cuota_liquida_total: (r) => r.cuotaLiquidaTotalCentimos,
}

const leerLecturas = (l: LiquidacionCorte1): Lecturas => {
  const lecturas: Partial<Record<CampoContraste, Centimos>> = {}
  for (const [campo, leer] of Object.entries(LECTURAS_CORTE1)) {
    lecturas[campo as CampoContraste] = leer(l)
  }
  return lecturas
}

/**
 * Redondeo al céntimo, mitad hacia arriba, de la representación decimal más
 * corta de un doble binario IEEE 754 (modelo compatible con Renta WEB Open
 * descrito en `tests/contraste/README.md`). Vive solo en el contraste, nunca
 * en el motor fiscal.
 */
const redondearMitadArribaDoble = (eurosDoble: number): Centimos => {
  if (eurosDoble === 0 || Math.abs(eurosDoble) < 0.004) return 0
  const texto = String(eurosDoble)
  const negativo = texto.startsWith("-")
  const abs = negativo ? texto.slice(1) : texto
  const [entero, decimal = ""] = abs.split(".")
  const d0 = Number(decimal[0] ?? "0")
  const d1 = Number(decimal[1] ?? "0")
  const d2 = Number(decimal[2] ?? "0")
  const centimos = Number(entero) * 100 + d0 * 10 + d1 + (d2 >= 5 ? 1 : 0)
  return negativo ? -centimos : centimos
}

/**
 * Cuantía de un tramo del art. 20 en decimal exacto y en dobles en euros
 * (sobre `previoDoble`), con los mismos umbrales y el mismo tramo.
 */
const reduccionPorTramos = (
  reduccion: ReduccionPorTramos,
  previoCentimos: number,
  previoDoble: number,
  otrasRentasCentimos: number
): { readonly exacta: Decimal; readonly doble: number } => {
  if (
    otrasRentasCentimos > reduccion.umbralOtrasRentasCentimos ||
    previoCentimos >= reduccion.limiteExcluyenteCentimos
  ) {
    return { exacta: centimosAEuros(0), doble: 0 }
  }
  const tramo = reduccion.tramos.findLast(
    ({ desdeCentimos }) => previoCentimos > desdeCentimos
  )
  if (tramo === undefined) {
    return {
      exacta: centimosAEuros(reduccion.maximaCentimos),
      doble: reduccion.maximaCentimos / 100,
    }
  }
  return {
    exacta: centimosAEuros(tramo.cuantiaCentimos).minus(
      centimosAEuros(previoCentimos - tramo.desdeCentimos).mul(tramo.factor)
    ),
    doble:
      tramo.cuantiaCentimos / 100 -
      (previoDoble - tramo.desdeCentimos / 100) * Number(tramo.factor),
  }
}

/**
 * Busca, desde la traza de `LiquidacionCorte1` y sin mirar el esperado del
 * oráculo, los campos donde un modelo de redondeo distinto del cálculo exacto
 * mueve 1 céntimo un medio céntimo. Reproducir así el importe de Open lo hace
 * compatible con ese modelo; no acredita el código de Open ni un criterio
 * normativo. Cada evidencia lleva la hipótesis más débil que lo reproduce:
 *
 * 1. Escala general sobre la base (p. ej. casilla 0528): la cuota exacta
 *    termina en medio céntimo y su doble se escribe al otro lado de la mitad
 *    (como 3109.6949999999997 o 4113.254999999999). Solo lo reproduce el
 *    doble: `redondeo-ieee754-open`.
 * 2. Reducción de 2018 (DA 47.ª.1 LIRPF): R2017 y R2019 redondeados cada uno
 *    al céntimo y la semidiferencia `(R2019 − R2017) / 2` en medio céntimo
 *    (diferencia impar de céntimos) mueven en ±1 céntimo la reducción y la
 *    base liquidable general frente a la fórmula exacta. Si las mismas etapas
 *    en decimal ya dan el importe del doble, `redondeo-por-cuantias-open`;
 *    si solo lo da el doble, `redondeo-ieee754-open`.
 */
const redondeosIeee754OpenDe = (
  l: LiquidacionCorte1
): Readonly<Partial<Record<CampoContraste, EvidenciaRedondeoIeee754Open>>> => {
  const evidencias: Partial<
    Record<CampoContraste, EvidenciaRedondeoIeee754Open>
  > = {}

  // 1. Escala general sobre la base: medio céntimo acreditado en la traza.
  let deltaTotalCuota = 0
  let evidenciaTotalCuota: EvidenciaRedondeoIeee754Open | null = null
  for (const gravamen of ["estatal", "autonomico"] as const) {
    const parte = l.cuotaGeneral[gravamen]
    const sobreBase = parte.escalaSobreBase
    if (
      !sobreBase.empateMedioCentimo ||
      parte.anualidades !== null ||
      parte.complemento !== null
    ) {
      continue
    }
    const regla = sobreBase.escala.regla as ReglaEscala
    const segmento = regla.segmentos[sobreBase.segmento]
    if (segmento === undefined || segmento.anclaje._tag === "Indeterminado") {
      continue
    }
    const doble =
      Number(segmento.anclaje.valor) +
      (sobreBase.base.centimos / 100 - Number(segmento.referencia)) *
        (Number(segmento.tipo) / 100)
    const centimosDoble = redondearMitadArribaDoble(doble)
    const delta = centimosDoble - sobreBase.centimos
    if (Math.abs(delta) !== 1) continue
    const campo: CampoContraste =
      gravamen === "estatal"
        ? "cuota_integra_estatal"
        : "cuota_integra_autonomica"
    const evidencia: EvidenciaRedondeoIeee754Open = {
      hipotesis: "redondeo-ieee754-open",
      centimosOpen: l.cuotaIntegra[gravamen].centimos + delta,
      paso: `cuota-general/escala-sobre-base [${gravamen}]`,
      medioCentimoExacto: sobreBase.exacto.toFixed(),
      dobleEuros: String(doble),
      ...(sobreBase.casilla === null
        ? {}
        : {
            casillaIntermedia: {
              numero: sobreBase.casilla,
              centimosOpen: centimosDoble,
            },
          }),
    }
    evidencias[campo] = evidencia
    deltaTotalCuota += delta
    evidenciaTotalCuota = evidencia
  }
  if (Math.abs(deltaTotalCuota) === 1 && evidenciaTotalCuota !== null) {
    evidencias.cuota_integra_total = {
      ...evidenciaTotalCuota,
      centimosOpen:
        l.cuotaIntegra.estatal.centimos +
        l.cuotaIntegra.autonomico.centimos +
        deltaTotalCuota,
    }
  }

  // 2. Reducción de 2018 (DA 47.ª.1 LIRPF) con semidiferencia en medio céntimo.
  if (
    l.trabajo !== null &&
    l.trabajo.normativa.reduccion._tag === "Transitoria2018" &&
    l.hechos.devengo._tag === "Ordinario" &&
    l.trabajo.reduccion.movilidadTransitoria2015 === null
  ) {
    const regla = l.trabajo.normativa.reduccion
    const integroC = l.trabajo.integro.centimos
    const previoC = l.trabajo.rendimientoNetoPrevio.centimos
    const previoDoble = integroC / 100 - (integroC - previoC) / 100
    const otrasCentimos = l.bases.componentes
      .filter((c) => c.concepto !== "trabajo")
      .reduce((acc, c) => acc + c.centimos, 0)
    const r17 = reduccionPorTramos(
      regla.anterior,
      previoC,
      previoDoble,
      otrasCentimos
    )
    const r19 = reduccionPorTramos(
      regla.posterior,
      previoC,
      previoDoble,
      otrasCentimos
    )
    const r17C = redondearMitadArribaDoble(r17.doble)
    const r19C = redondearMitadArribaDoble(r19.doble)
    const diffC = r19C - r17C
    if (diffC > 0 && diffC % 2 === 1) {
      const netoC = Math.max(0, l.trabajo.rendimientoNeto.centimos)
      const mitadDoble = (r19C / 100 - r17C / 100) / 2
      const reduccionOpen = Math.min(
        r17C + redondearMitadArribaDoble(mitadDoble),
        netoC
      )
      // Las mismas etapas en decimal: cada cuantía y la semidiferencia al céntimo, ½ arriba.
      const d17C = eurosACentimos(r17.exacta)
      const d19C = eurosACentimos(r19.exacta)
      const reduccionPorCuantias = Math.min(
        d17C + Math.max(0, Math.ceil((d19C - d17C) / 2)),
        netoC
      )
      const deltaReduccion =
        reduccionOpen - l.trabajo.reduccion.aplicada.centimos
      if (Math.abs(deltaReduccion) === 1) {
        const medioCentimoExacto = `${Math.floor(diffC / 200)}.${String(
          Math.floor((diffC % 200) / 2)
        ).padStart(2, "0")}5`
        const baseComun = {
          hipotesis:
            reduccionPorCuantias === reduccionOpen
              ? ("redondeo-por-cuantias-open" as const)
              : ("redondeo-ieee754-open" as const),
          paso: "trabajo/reduccion.cuantia (DA 47.ª.1)",
          medioCentimoExacto,
          dobleEuros: String(mitadDoble),
        }
        evidencias.reduccion_art20 = {
          ...baseComun,
          centimosOpen: reduccionOpen,
        }
        evidencias.base_imponible_general = {
          ...baseComun,
          centimosOpen: l.bases.baseImponibleGeneral - deltaReduccion,
        }
        evidencias.base_liquidable_general = {
          ...baseComun,
          centimosOpen: l.bases.baseLiquidableGeneral - deltaReduccion,
        }
      }
    }
  }

  return evidencias
}

/** Fallo tipado en una línea: etiqueta, motivo o regla y detalle. */
const mensajeFallo = (fallo: { readonly _tag: string }): string => {
  const campos = fallo as unknown as Readonly<Record<string, unknown>>
  const clave = [campos.motivo, campos.regla, campos.gravamen]
    .filter((v) => typeof v === "string")
    .join(", ")
  const detalle =
    typeof campos.detalle === "string"
      ? campos.detalle
      : [
          campos.residencia,
          campos.componente,
          campos.devengo,
          campos.aplicaciones,
        ]
          .filter((v) => v !== undefined)
          .map(String)
          .join(" · ")
  return `${fallo._tag}${clave === "" ? "" : ` (${clave})`}: ${detalle}`
}

/** Identidad SHA-256 del catálogo C1 con que corre el motor. */
export const IDENTIDAD_CATALOGO = catalogo.identidad

/** Fecha de corte del catálogo C1. */
export const CORTE_CATALOGO = catalogo.corte

/** Liquida unos hechos del Corte 1 sobre el catálogo C1 ya compilado. */
export const ejecutarCorte1 = (hechos: HechosCorte1) =>
  Effect.runSync(
    Effect.result(
      liquidarCorte1(hechos).pipe(
        Effect.provideService(CatalogoNormativo, catalogo)
      )
    )
  )

/** `liquidarCorte1` sobre el catálogo C1, a través de `HechosCorte1`. */
export const MOTOR_CORTE1: MotorContraste = {
  nombre: "liquidarCorte1 (catálogo C1)",
  ejecutar: (caso) => {
    const adaptacion = adaptarCasoCorte1(caso)
    if (adaptacion._tag === "Inexpresable") {
      return { _tag: "Inexpresable", motivos: adaptacion.motivos }
    }
    const { sustituciones } = adaptacion
    try {
      const resultado = ejecutarCorte1(adaptacion.hechos)
      if (Result.isFailure(resultado)) {
        return {
          _tag: "NoSoportado",
          sustituciones,
          motivo: mensajeFallo(resultado.failure),
        }
      }
      const { alternativas } = resultado.success
      return {
        _tag: "Liquidacion",
        sustituciones,
        lecturas: leerLecturas(resultado.success),
        desempates: alternativas
          .filter((a) => a.redondeo.transitoria2018 === "exacta")
          .map((a) => leerLecturas(a.liquidacion)),
        lecturasNormativas: alternativas
          .filter((a) => a.redondeo.transitoria2018 !== "exacta")
          .map((a) => leerLecturas(a.liquidacion)),
        redondeosIeee754Open: redondeosIeee754OpenDe(resultado.success),
      }
    } catch (error) {
      return { _tag: "Error", sustituciones, mensaje: String(error) }
    }
  },
}

/** Pasos con empate de medio céntimo en la traza de cada caso liquidado. */
export const empatesMotorCorte1 = (
  casos: ReadonlyArray<CasoContraste>
): Readonly<Record<string, ReadonlyArray<EmpateMotor>>> =>
  Object.fromEntries(
    casos.flatMap((caso) => {
      const adaptacion = adaptarCasoCorte1(caso)
      if (adaptacion._tag === "Inexpresable") return []
      const resultado = ejecutarCorte1(adaptacion.hechos)
      if (Result.isFailure(resultado)) return []
      return [
        [
          caso.id,
          resultado.success.empates.map((p) => ({
            paso: `${p.etapa}/${p.id}${p.gravamen === null ? "" : ` [${p.gravamen}]`}`,
            exacto: p.exacto,
          })),
        ],
      ]
    })
  )
