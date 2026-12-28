import { Effect, Schema } from "effect"

import {
  CatalogoNormativo,
  type ServicioCatalogoNormativo,
  SinCobertura,
} from "../../../../catalogo/catalogo-normativo"
import { ejercicioDe } from "../../../../catalogo/compilar"
import type { Cierre, Procedencia, Rama } from "../../../../catalogo/consulta"
import {
  type AplicacionId,
  FechaCivil,
  Gravamen,
  Residencia,
  type ReglaEscala,
  type Sha256,
} from "../../../../catalogo/esquema"
import type { AnioFiscal } from "../../../normativa/anio-fiscal"
import type { FuenteNormativaNormalizada } from "../../../normativa/fuente-normativa"

/**
 * Escala del ahorro resuelta en el catálogo normativo C1: la regla con sus
 * segmentos, la aplicación aprobada que la hace vigente para la residencia y
 * el devengo, y la procedencia de cada literal. Ningún anclaje es
 * indeterminado.
 */
export interface EscalaAhorro {
  readonly aplicacion: AplicacionId
  readonly regla: ReglaEscala
  readonly procedencia: ReadonlyArray<Procedencia>
}

export interface CasillasPorGravamen {
  readonly estatal: string
  readonly autonomico: string
}

/** Casillas del ahorro en los modelos 2012-2014. */
export interface CasillasAhorroBaseNeta {
  readonly baseLiquidableAhorro: string
  readonly minimoAhorro: CasillasPorGravamen
  readonly baseGravada: CasillasPorGravamen
  readonly escala: CasillasPorGravamen
  readonly complemento: string
  readonly cuota: CasillasPorGravamen
}

/** Casillas del ahorro desde el modelo 2015. */
export interface CasillasAhorroCuotaMinorada {
  readonly baseLiquidableAhorro: string
  readonly minimoAhorro: CasillasPorGravamen
  readonly escalaSobreBase: CasillasPorGravamen
  readonly escalaSobreMinimo: CasillasPorGravamen
  readonly cuota: CasillasPorGravamen
}

export interface ModeloPublicado<TCasillas> {
  readonly _tag: "ModeloPublicado"
  readonly fuente: FuenteNormativaNormalizada
  readonly casillas: TCasillas
}

export interface ModeloPendiente {
  readonly _tag: "ModeloPendiente"
  readonly nota: string
}

interface ResolucionCatalogo {
  readonly ejercicio: AnioFiscal
  readonly residencia: Residencia
  readonly devengo: FechaCivil
  /** Identidad (SHA-256 canónico) del catálogo del que salen las escalas. */
  readonly catalogo: Sha256
  readonly cierre: Cierre
  readonly fuente: FuenteNormativaNormalizada
}

/**
 * Normativa del ahorro de un ejercicio: cómo opera el mínimo personal y
 * familiar, qué escalas del catálogo C1 grava cada parte y qué casillas del
 * Modelo 100 fijan dónde se redondea. La variante decide la operación:
 *
 * - `GravarBaseNetaDeMinimo` (2012-2014): cada escala grava la base del
 *   ahorro menos el remanente de su mínimo, y el gravamen complementario
 *   estatal (adición del catálogo) se consigna aparte.
 * - `MinorarCuotaConLaDelMinimo` (desde 2015): cada escala grava la base
 *   entera y su cuota se minora con esa misma escala aplicada al remanente.
 */
export type NormativaAhorro =
  | (ResolucionCatalogo & {
      readonly _tag: "GravarBaseNetaDeMinimo"
      readonly escalas: {
        readonly estatal: EscalaAhorro
        readonly complemento: EscalaAhorro
        readonly autonomica: EscalaAhorro
      }
      readonly modelo: ModeloPublicado<CasillasAhorroBaseNeta>
    })
  | (ResolucionCatalogo & {
      readonly _tag: "MinorarCuotaConLaDelMinimo"
      readonly escalas: {
        readonly estatal: EscalaAhorro
        readonly autonomica: EscalaAhorro
      }
      readonly modelo:
        | ModeloPublicado<CasillasAhorroCuotaMinorada>
        | ModeloPendiente
    })

/**
 * El catálogo cubre la escala del ahorro, pero ningún importe declarable
 * puede depender de lo que devuelve: una lectura sin adjudicación aprobada
 * (de la base o de una adición), una rama condicionada a una magnitud, un
 * anclaje indeterminado o adiciones que no casan con la operación del
 * ejercicio.
 */
export class EscalaAhorroNoDeterminada extends Schema.TaggedErrorClass<EscalaAhorroNoDeterminada>()(
  "EscalaAhorroNoDeterminada",
  {
    residencia: Residencia,
    gravamen: Gravamen,
    devengo: FechaCivil,
    motivo: Schema.Literals([
      "AdjudicacionPendiente",
      "Condicionada",
      "AnclajeIndeterminado",
      "AdicionesNoPrevistas",
    ]),
    aplicaciones: Schema.Array(Schema.String),
  }
) {}

const LEY_IRPF = "https://www.boe.es/buscar/act.php?id=BOE-A-2006-20764"

const fuente = (
  titulo: string,
  referencia: string,
  nota: string
): FuenteNormativaNormalizada => ({
  _tag: "FuenteNormativaNormalizada",
  titulo,
  referencia,
  nota,
})

// Reglas del mínimo.

const FUENTE_BASE_NETA_DE_MINIMO = fuente(
  "Ley 35/2006, arts. 66.1 y 76 (redacción de la Ley 39/2010) y DA 35.ª.1.b",
  `${LEY_IRPF}&p=20101223#a66`,
  "Cada escala grava «la base liquidable del ahorro, en la parte que no corresponda, en su caso, con el mínimo personal y familiar a que se refiere el artículo 56». El complemento de la DA 35.ª grava la misma base que la escala estatal."
)

const FUENTE_CUOTA_MINORADA = fuente(
  "Ley 35/2006, arts. 66.1.2.º y 76.2.º (redacción de la Ley 26/2014, en vigor desde el 1 de enero de 2015)",
  `${LEY_IRPF}&p=20141128#a66`,
  "«La cuantía resultante se minorará en el importe derivado de aplicar a la parte de la base liquidable del ahorro correspondiente al mínimo personal y familiar, la escala prevista en el número 1.º anterior». El art. 76.2.º aplica la escala autonómica al mínimo autonómico."
)

// Modelos.

const modelo = <TCasillas>(
  orden: string,
  idBoe: string,
  fecha: string,
  pagina: number,
  casillas: TCasillas
): ModeloPublicado<TCasillas> => ({
  _tag: "ModeloPublicado",
  fuente: fuente(
    `${orden}, anexo I (${idBoe})`,
    `https://www.boe.es/boe/dias/${fecha}/pdfs/${idBoe}.pdf#page=${pagina}`,
    "Gravamen de la base liquidable del ahorro: casillas de aplicación de escala y cuotas resultantes."
  ),
  casillas,
})

const gravamenes = (estatal: string, autonomico: string) => ({
  estatal,
  autonomico,
})

const CASILLAS_DESDE_2018: CasillasAhorroCuotaMinorada = {
  baseLiquidableAhorro: "0510",
  minimoAhorro: gravamenes("0522", "0524"),
  escalaSobreBase: gravamenes("0536", "0537"),
  escalaSobreMinimo: gravamenes("0538", "0539"),
  cuota: gravamenes("0540", "0541"),
}

/** Operación del mínimo y modelo del ejercicio; las escalas, del catálogo. */
type OperacionAhorro =
  | {
      readonly _tag: "GravarBaseNetaDeMinimo"
      readonly modelo: ModeloPublicado<CasillasAhorroBaseNeta>
    }
  | {
      readonly _tag: "MinorarCuotaConLaDelMinimo"
      readonly modelo:
        | ModeloPublicado<CasillasAhorroCuotaMinorada>
        | ModeloPendiente
    }

const baseNeta = (
  modeloEjercicio: ModeloPublicado<CasillasAhorroBaseNeta>
): OperacionAhorro => ({
  _tag: "GravarBaseNetaDeMinimo",
  modelo: modeloEjercicio,
})

const cuotaMinorada = (
  modeloEjercicio:
    | ModeloPublicado<CasillasAhorroCuotaMinorada>
    | ModeloPendiente
): OperacionAhorro => ({
  _tag: "MinorarCuotaConLaDelMinimo",
  modelo: modeloEjercicio,
})

const OPERACION_AHORRO: Readonly<Record<AnioFiscal, OperacionAhorro>> = {
  2012: baseNeta(
    modelo("Orden HAP/470/2013", "BOE-A-2013-3287", "2013/03/26", 44, {
      baseLiquidableAhorro: "630",
      minimoAhorro: gravamenes("681", "684"),
      baseGravada: gravamenes("695", "771"),
      escala: gravamenes("628", "697"),
      complemento: "629",
      cuota: gravamenes("696", "738"),
    })
  ),
  2013: baseNeta(
    modelo("Orden HAP/455/2014", "BOE-A-2014-3123", "2014/03/24", 41, {
      baseLiquidableAhorro: "419",
      minimoAhorro: gravamenes("440", "442"),
      baseGravada: gravamenes("458", "459"),
      escala: gravamenes("460", "461"),
      complemento: "462",
      cuota: gravamenes("463", "464"),
    })
  ),
  2014: baseNeta(
    modelo("Orden HAP/467/2015", "BOE-A-2015-2939", "2015/03/19", 41, {
      baseLiquidableAhorro: "495",
      minimoAhorro: gravamenes("518", "520"),
      baseGravada: gravamenes("536", "537"),
      escala: gravamenes("538", "539"),
      complemento: "540",
      cuota: gravamenes("541", "542"),
    })
  ),
  2015: cuotaMinorada(
    modelo("Orden HAP/365/2016", "BOE-A-2016-2824", "2016/03/22", 42, {
      baseLiquidableAhorro: "445",
      minimoAhorro: gravamenes("466", "468"),
      escalaSobreBase: gravamenes("480", "481"),
      escalaSobreMinimo: gravamenes("482", "483"),
      cuota: gravamenes("484", "485"),
    })
  ),
  2016: cuotaMinorada(
    modelo("Orden HFP/255/2017", "BOE-A-2017-3080", "2017/03/23", 36, {
      baseLiquidableAhorro: "455",
      minimoAhorro: gravamenes("476", "478"),
      escalaSobreBase: gravamenes("490", "491"),
      escalaSobreMinimo: gravamenes("492", "493"),
      cuota: gravamenes("494", "495"),
    })
  ),
  2017: cuotaMinorada(
    modelo("Orden HFP/231/2018", "BOE-A-2018-3232", "2018/03/08", 38, {
      baseLiquidableAhorro: "0480",
      minimoAhorro: gravamenes("0492", "0494"),
      escalaSobreBase: gravamenes("0506", "0507"),
      escalaSobreMinimo: gravamenes("0508", "0509"),
      cuota: gravamenes("0510", "0511"),
    })
  ),
  2018: cuotaMinorada(
    modelo(
      "Orden HAC/277/2019",
      "BOE-A-2019-3563",
      "2019/03/13",
      35,
      CASILLAS_DESDE_2018
    )
  ),
  2019: cuotaMinorada(
    modelo(
      "Orden HAC/253/2020",
      "BOE-A-2020-3861",
      "2020/03/19",
      41,
      CASILLAS_DESDE_2018
    )
  ),
  2020: cuotaMinorada(
    modelo(
      "Orden HAC/248/2021",
      "BOE-A-2021-4238",
      "2021/03/18",
      41,
      CASILLAS_DESDE_2018
    )
  ),
  2021: cuotaMinorada(
    modelo(
      "Orden HFP/207/2022",
      "BOE-A-2022-4296",
      "2022/03/18",
      42,
      CASILLAS_DESDE_2018
    )
  ),
  2022: cuotaMinorada(
    modelo(
      "Orden HFP/310/2023",
      "BOE-A-2023-8118",
      "2023/03/31",
      43,
      CASILLAS_DESDE_2018
    )
  ),
  2023: cuotaMinorada(
    modelo(
      "Orden HAC/265/2024",
      "BOE-A-2024-5721",
      "2024/03/22",
      46,
      CASILLAS_DESDE_2018
    )
  ),
  2024: cuotaMinorada(
    modelo(
      "Orden HAC/242/2025",
      "BOE-A-2025-5049",
      "2025/03/14",
      42,
      CASILLAS_DESDE_2018
    )
  ),
  2025: cuotaMinorada(
    modelo(
      "Orden HAC/277/2026",
      "BOE-A-2026-7041",
      "2026/03/27",
      42,
      CASILLAS_DESDE_2018
    )
  ),
  2026: cuotaMinorada({
    _tag: "ModeloPendiente",
    nota: "El modelo del ejercicio 2026 aún no está aprobado: no hay numeración de casillas. Se calculan las mismas cuatro aplicaciones de escala que en el modelo 2025, con su misma frontera de redondeo, como supuesto provisional.",
  }),
}

const tieneOperacion = (ejercicio: number): ejercicio is AnioFiscal =>
  Object.hasOwn(OPERACION_AHORRO, ejercicio)

export interface ConsultaNormativaAhorro {
  readonly residencia: Residencia
  /** 31 de diciembre o fecha de fallecimiento; el ejercicio es su año. */
  readonly devengo: FechaCivil
}

const aplicacionDe = (rama: Rama): AplicacionId =>
  rama._tag === "Aplicable"
    ? rama.regla.aplicacion.id
    : rama.lectura.aplicacion.id

const resolverGravamen = Effect.fn("NormativaAhorro.resolverGravamen")(
  function* (
    catalogo: ServicioCatalogoNormativo,
    { residencia, devengo }: ConsultaNormativaAhorro,
    gravamen: Gravamen
  ) {
    const resolucion = yield* catalogo.consultar({
      residencia,
      gravamen,
      componente: "escala-ahorro",
      devengo,
    })
    const noDeterminada = (
      motivo: EscalaAhorroNoDeterminada["motivo"],
      aplicaciones: ReadonlyArray<AplicacionId>
    ) =>
      new EscalaAhorroNoDeterminada({
        residencia,
        gravamen,
        devengo,
        motivo,
        aplicaciones,
      })

    if (resolucion._tag === "Condicionada") {
      return yield* noDeterminada(
        "Condicionada",
        [resolucion.hasta, resolucion.superiorA].map(aplicacionDe)
      )
    }
    const determinar = (
      rama: Rama
    ): Effect.Effect<EscalaAhorro, EscalaAhorroNoDeterminada> => {
      if (rama._tag === "Pendiente") {
        return Effect.fail(
          noDeterminada("AdjudicacionPendiente", [aplicacionDe(rama)])
        )
      }
      // El compilador rechaza (ReglaIncompatible) una escala del ahorro cuya
      // regla no sea una escala.
      const regla = rama.regla.regla as ReglaEscala
      if (regla.segmentos.some((s) => s.anclaje._tag === "Indeterminado")) {
        return Effect.fail(
          noDeterminada("AnclajeIndeterminado", [aplicacionDe(rama)])
        )
      }
      return Effect.succeed({
        aplicacion: rama.regla.aplicacion.id,
        regla,
        procedencia: rama.regla.procedencia,
      })
    }

    return {
      gravamen,
      base: yield* determinar(resolucion.rama),
      adiciones: yield* Effect.forEach(resolucion.adiciones, determinar),
      cierre: resolucion.cierre,
    }
  }
)

/**
 * Resuelve en el catálogo C1 las escalas del ahorro estatal y autonómica de
 * una residencia y un devengo, y las une a la operación del mínimo y al
 * modelo del ejercicio. Falla en cerrado: sin aplicación en el catálogo
 * (`SinCobertura`) o con una que ningún importe declarable puede usar
 * (`EscalaAhorroNoDeterminada`), nunca recurre a otro ejercicio, otra
 * residencia ni una tabla propia.
 */
export const resolverNormativaAhorro = Effect.fn("NormativaAhorro.resolver")(
  function* (consulta: ConsultaNormativaAhorro) {
    const ejercicio = ejercicioDe(consulta.devengo)
    if (!tieneOperacion(ejercicio)) {
      return yield* new SinCobertura({
        ...consulta,
        gravamen: "estatal",
        componente: "escala-ahorro",
      })
    }
    const catalogo = yield* CatalogoNormativo
    const estatal = yield* resolverGravamen(catalogo, consulta, "estatal")
    const autonomico = yield* resolverGravamen(catalogo, consulta, "autonomico")
    const adicionesNoPrevistas = ({ gravamen, adiciones }: typeof estatal) =>
      new EscalaAhorroNoDeterminada({
        ...consulta,
        gravamen,
        motivo: "AdicionesNoPrevistas",
        aplicaciones: adiciones.map((a) => a.aplicacion),
      })
    if (autonomico.adiciones.length > 0) {
      return yield* adicionesNoPrevistas(autonomico)
    }

    const operacion = OPERACION_AHORRO[ejercicio]
    const comun = {
      ejercicio,
      residencia: consulta.residencia,
      devengo: consulta.devengo,
      catalogo: catalogo.identidad,
      cierre: estatal.cierre,
    }

    if (operacion._tag === "GravarBaseNetaDeMinimo") {
      const [complemento, ...otras] = estatal.adiciones
      if (complemento === undefined || otras.length > 0) {
        return yield* adicionesNoPrevistas(estatal)
      }
      const normativa: NormativaAhorro = {
        ...comun,
        _tag: operacion._tag,
        fuente: FUENTE_BASE_NETA_DE_MINIMO,
        escalas: {
          estatal: estatal.base,
          complemento,
          autonomica: autonomico.base,
        },
        modelo: operacion.modelo,
      }
      return normativa
    }

    if (estatal.adiciones.length > 0) {
      return yield* adicionesNoPrevistas(estatal)
    }
    const normativa: NormativaAhorro = {
      ...comun,
      _tag: operacion._tag,
      fuente: FUENTE_CUOTA_MINORADA,
      escalas: { estatal: estatal.base, autonomica: autonomico.base },
      modelo: operacion.modelo,
    }
    return normativa
  }
)
