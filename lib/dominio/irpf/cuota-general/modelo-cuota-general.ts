import type { Gravamen } from "../../../catalogo/esquema"
import type { AnioFiscal } from "../../normativa/anio-fiscal"

export type PorGravamen<T> = Readonly<Record<Gravamen, T>>

/** Página del anexo del modelo donde se imprime un bloque de casillas. */
export interface PaginasModelo {
  readonly minimo: number
  readonly gravamen: number
  readonly deduccionCeutaMelilla: number
  /** La casilla de las anualidades: en la página del mínimo o en la del gravamen. */
  readonly anualidades: number
}

/** Casillas de la cuota íntegra general y de la deducción del art. 68.4. */
export interface CasillasCuotaGeneral {
  /** Base liquidable general sometida a gravamen. */
  readonly baseLiquidableGeneral: string
  /**
   * Anualidades por alimentos a favor de los hijos satisfechas por decisión
   * judicial: con ellas, las casillas de escala y de cuota de la base general
   * siguen los arts. 64 y 75 (y la DA 35.ª en 2012-2014).
   */
  readonly anualidades: string
  /** Mínimo personal y familiar de cada gravamen. */
  readonly minimo: PorGravamen<string>
  /** Parte del mínimo que forma parte de la base liquidable general. */
  readonly minimoEnBaseGeneral: PorGravamen<string>
  readonly escalaSobreBase: PorGravamen<string>
  readonly escalaSobreMinimo: PorGravamen<string>
  /**
   * Cuota derivada de la escala general estatal. Desde 2015 coincide con
   * `cuotaGeneral.estatal`; en 2012-2014 se le suma el complemento.
   */
  readonly cuotaEscalaEstatal: string
  /** Gravamen complementario de la DA 35.ª, 2012-2014. */
  readonly complemento: {
    readonly sobreBase: string
    readonly sobreMinimo: string
    readonly cuota: string
  } | null
  readonly cuotaGeneral: PorGravamen<string>
  readonly cuotaIntegra: PorGravamen<string>
  readonly deduccionCeutaMelilla: {
    readonly total: string
    readonly parte: PorGravamen<string>
  }
}

export type ModeloCuotaGeneral =
  | {
      readonly _tag: "ModeloPublicado"
      /** Orden publicada en el BOE que aprueba el modelo del ejercicio. */
      readonly boe: string
      readonly url: string
      /** SHA-256 del PDF oficial. */
      readonly sha256: string
      readonly paginas: PaginasModelo
      readonly casillas: CasillasCuotaGeneral
    }
  | { readonly _tag: "ModeloPendiente"; readonly nota: string }

const porGravamen = (
  estatal: string,
  autonomico: string
): PorGravamen<string> => ({ estatal, autonomico })

const pdf = (boe: string, fecha: string) =>
  `https://www.boe.es/boe/dias/${fecha}/pdfs/${boe}.pdf`

const publicado = (
  boe: string,
  fecha: string,
  sha256: string,
  paginas: readonly [number, number, number, number],
  casillas: CasillasCuotaGeneral
): ModeloCuotaGeneral => ({
  _tag: "ModeloPublicado",
  boe,
  url: pdf(boe, fecha),
  sha256,
  paginas: {
    minimo: paginas[0],
    gravamen: paginas[1],
    deduccionCeutaMelilla: paginas[2],
    anualidades: paginas[3],
  },
  casillas,
})

const CASILLAS_DESDE_2018: CasillasCuotaGeneral = {
  baseLiquidableGeneral: "0505",
  anualidades: "0527",
  minimo: porGravamen("0519", "0520"),
  minimoEnBaseGeneral: porGravamen("0521", "0523"),
  escalaSobreBase: porGravamen("0528", "0529"),
  escalaSobreMinimo: porGravamen("0530", "0531"),
  cuotaEscalaEstatal: "0532",
  complemento: null,
  cuotaGeneral: porGravamen("0532", "0533"),
  cuotaIntegra: porGravamen("0545", "0546"),
  deduccionCeutaMelilla: {
    total: "0727",
    parte: porGravamen("0560", "0561"),
  },
}

/**
 * Casillas por ejercicio, leídas en el texto de cada PDF oficial (cuya huella
 * coincide con el manifiesto del corte 2026-11-29). Las páginas son las del
 * PDF, no las del modelo.
 */
export const MODELO_CUOTA_GENERAL: Readonly<
  Record<AnioFiscal, ModeloCuotaGeneral>
> = {
  2012: publicado(
    "BOE-A-2013-3287",
    "2013/03/26",
    "d1b746229a54049d2a9223bd5703653adb7795ed9f4a3f17df1705a08f9bbb75",
    [43, 44, 46, 43],
    {
      baseLiquidableGeneral: "620",
      anualidades: "688",
      minimo: porGravamen("679", "685"),
      minimoEnBaseGeneral: porGravamen("680", "683"),
      escalaSobreBase: porGravamen("689", "690"),
      escalaSobreMinimo: porGravamen("691", "692"),
      cuotaEscalaEstatal: "626",
      complemento: { sobreBase: "624", sobreMinimo: "625", cuota: "627" },
      cuotaGeneral: porGravamen("693", "694"),
      cuotaIntegra: porGravamen("698", "699"),
      deduccionCeutaMelilla: { total: "798", parte: porGravamen("712", "713") },
    }
  ),
  2013: publicado(
    "BOE-A-2014-3123",
    "2014/03/24",
    "ec8c1557ab68e71b45397bca18f06639e6071340e89c71458a7588ca400e1e23",
    [40, 41, 44, 40],
    {
      baseLiquidableGeneral: "415",
      anualidades: "445",
      minimo: porGravamen("433", "438"),
      minimoEnBaseGeneral: porGravamen("439", "441"),
      escalaSobreBase: porGravamen("446", "447"),
      escalaSobreMinimo: porGravamen("449", "453"),
      cuotaEscalaEstatal: "451",
      complemento: { sobreBase: "448", sobreMinimo: "450", cuota: "452" },
      cuotaGeneral: porGravamen("454", "455"),
      cuotaIntegra: porGravamen("465", "466"),
      deduccionCeutaMelilla: { total: "574", parte: porGravamen("483", "484") },
    }
  ),
  2014: publicado(
    "BOE-A-2015-2939",
    "2015/03/19",
    "cc11a25c9b3fb95e7055b241c7c6e7b88c7f4aea8c78524c70ed734536065bee",
    [40, 41, 44, 40],
    {
      baseLiquidableGeneral: "490",
      anualidades: "523",
      minimo: porGravamen("515", "516"),
      minimoEnBaseGeneral: porGravamen("517", "519"),
      escalaSobreBase: porGravamen("524", "525"),
      escalaSobreMinimo: porGravamen("527", "531"),
      cuotaEscalaEstatal: "529",
      complemento: { sobreBase: "526", sobreMinimo: "528", cuota: "530" },
      cuotaGeneral: porGravamen("532", "533"),
      cuotaIntegra: porGravamen("545", "546"),
      deduccionCeutaMelilla: { total: "654", parte: porGravamen("560", "561") },
    }
  ),
  2015: publicado(
    "BOE-A-2016-2824",
    "2016/03/22",
    "f54d1639afac3b3551a3ef4c4a68b6850ef404a71e41f2450ed8361fb6713c96",
    [41, 42, 46, 41],
    {
      baseLiquidableGeneral: "440",
      anualidades: "471",
      minimo: porGravamen("463", "464"),
      minimoEnBaseGeneral: porGravamen("465", "467"),
      escalaSobreBase: porGravamen("472", "473"),
      escalaSobreMinimo: porGravamen("474", "475"),
      cuotaEscalaEstatal: "476",
      complemento: null,
      cuotaGeneral: porGravamen("476", "477"),
      cuotaIntegra: porGravamen("490", "491"),
      deduccionCeutaMelilla: { total: "641", parte: porGravamen("505", "506") },
    }
  ),
  2016: publicado(
    "BOE-A-2017-3080",
    "2017/03/23",
    "1afc27cd904fa7ed3782b15bd2c42f8a0d7cf756b4bb2bb33ec0f9de979709a2",
    [35, 36, 40, 35],
    {
      baseLiquidableGeneral: "450",
      anualidades: "481",
      minimo: porGravamen("473", "474"),
      minimoEnBaseGeneral: porGravamen("475", "477"),
      escalaSobreBase: porGravamen("482", "483"),
      escalaSobreMinimo: porGravamen("484", "485"),
      cuotaEscalaEstatal: "486",
      complemento: null,
      cuotaGeneral: porGravamen("486", "487"),
      cuotaIntegra: porGravamen("499", "500"),
      deduccionCeutaMelilla: { total: "654", parte: porGravamen("514", "515") },
    }
  ),
  2017: publicado(
    "BOE-A-2018-3232",
    "2018/03/08",
    "48f84a2ede286fcb5f05ad5ae8670cb2d09e84076a2d06f2b0ae7daac461db56",
    [37, 38, 42, 38],
    {
      baseLiquidableGeneral: "0475",
      anualidades: "0497",
      minimo: porGravamen("0489", "0490"),
      minimoEnBaseGeneral: porGravamen("0491", "0493"),
      escalaSobreBase: porGravamen("0498", "0499"),
      escalaSobreMinimo: porGravamen("0500", "0501"),
      cuotaEscalaEstatal: "0502",
      complemento: null,
      cuotaGeneral: porGravamen("0502", "0503"),
      cuotaIntegra: porGravamen("0514", "0515"),
      deduccionCeutaMelilla: {
        total: "0676",
        parte: porGravamen("0529", "0530"),
      },
    }
  ),
  2018: publicado(
    "BOE-A-2019-3563",
    "2019/03/13",
    "1a6a8de5651202052e7e0fe4e099d5c4420dd424c30755a0684566e9df6ad0b6",
    [34, 35, 40, 35],
    CASILLAS_DESDE_2018
  ),
  2019: publicado(
    "BOE-A-2020-3861",
    "2020/03/19",
    "e963cfcfcffbd381532164671344ffa669f23f009af56282a76a0ad35c5e8ec0",
    [40, 41, 46, 40],
    CASILLAS_DESDE_2018
  ),
  2020: publicado(
    "BOE-A-2021-4238",
    "2021/03/18",
    "41d1b28bb60d4d9313e1c1047d63b4d439b0e9be5d8864de9cfe4b85566a425e",
    [40, 41, 46, 40],
    CASILLAS_DESDE_2018
  ),
  2021: publicado(
    "BOE-A-2022-4296",
    "2022/03/18",
    "c2e1a9dfc465e611769e41ba5382e83065c9f4b0e41c3a7c722fc02490a57e75",
    [41, 42, 47, 41],
    CASILLAS_DESDE_2018
  ),
  2022: publicado(
    "BOE-A-2023-8118",
    "2023/03/31",
    "963fc2f853334f4658f53817f976569780feff7f578e1d86c6ce08e347adc3e0",
    [42, 43, 48, 42],
    CASILLAS_DESDE_2018
  ),
  2023: publicado(
    "BOE-A-2024-5721",
    "2024/03/22",
    "c471265653ed30ac5e7d1eb7cee9e4f50b6f73cf8a9f4fb8ed9e4b69247410f4",
    [45, 46, 52, 45],
    CASILLAS_DESDE_2018
  ),
  2024: publicado(
    "BOE-A-2025-5049",
    "2025/03/14",
    "6e1bf9947ccc66abdc5938093553192b198b7fb003629ed2a63867a6f165a605",
    [41, 42, 47, 41],
    CASILLAS_DESDE_2018
  ),
  2025: publicado(
    "BOE-A-2026-7041",
    "2026/03/27",
    "8d7476f7f664139c3ae86c5ed97c188b8886e8634be0d867acb2585bfebb5e34",
    [41, 42, 47, 41],
    CASILLAS_DESDE_2018
  ),
  2026: {
    _tag: "ModeloPendiente",
    nota: "El modelo del ejercicio 2026 se aprobará en 2027. Las casillas quedan sin número y la frontera de redondeo se supone igual a la del modelo 2025.",
  },
}
