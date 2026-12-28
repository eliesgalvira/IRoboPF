// Ediciones del BOE que respaldan los parámetros de este módulo. Cada huella
// es el SHA-256 de los bytes conservados en la custodia
// (`irobopf-fuentes-28-11/SHA256SUMS.txt` y sus manifiestos) o, para la Ley
// del IVA, la Ley del IS, la DT 32.ª LIRPF y las órdenes de módulos 2025–2026,
// de la respuesta del BOE capturada el 19-12-2026.
import type { EdicionBoe, FechaCivil, Sha256 } from "./evidencia"

const sha = (valor: string) => valor as Sha256
const fecha = (valor: string) => valor as FechaCivil

const consolidada = (
  idOficial: string,
  titulo: string,
  documentoSha256: string,
  url: string,
  capturada = "2026-11-29"
): EdicionBoe => ({
  documentoSha256: sha(documentoSha256),
  autoridad: "BOE",
  funcion: "consolidacion",
  idOficial,
  titulo,
  soporte: "xml",
  url,
  capturada: fecha(capturada),
})

const diario = (
  idOficial: string,
  titulo: string,
  documentoSha256: string,
  capturada = "2026-11-29"
): EdicionBoe => ({
  documentoSha256: sha(documentoSha256),
  autoridad: "BOE",
  funcion: "publicacion-normativa",
  idOficial,
  titulo,
  soporte: "xml",
  url: `https://www.boe.es/diario_boe/xml.php?id=${idOficial}`,
  capturada: fecha(capturada),
})

const API = "https://www.boe.es/datosabiertos/api/legislacion-consolidada/id"

export const LIRPF = consolidada(
  "BOE-A-2006-20764",
  "Ley 35/2006, del Impuesto sobre la Renta de las Personas Físicas",
  "aee7d4f18cae2084377671b3b10be93b4847a22c099c2745394c44a1db788ed9",
  `${API}/BOE-A-2006-20764/texto`
)

export const RIRPF = consolidada(
  "BOE-A-2007-6820",
  "Real Decreto 439/2007, Reglamento del IRPF",
  "95163726a3db89e6aa82d43b490937663af3a18f774afb4ac2d6522bcd8f2e93",
  `${API}/BOE-A-2007-6820/texto`
)

export const ORDEN_AMORTIZACION_SIMPLIFICADA = consolidada(
  "BOE-A-1998-7200",
  "Orden de 27 de marzo de 1998, tabla de amortización simplificada",
  "a09a13fcfa9d0363b31578e480cab70fe5f7ab35c0f46dbe29fbe1ee030c9fa2",
  `${API}/BOE-A-1998-7200/texto`
)

export const LIS_ARTICULO_12 = consolidada(
  "BOE-A-2014-12328",
  "Ley 27/2014, del Impuesto sobre Sociedades, artículo 12",
  "3fbe2571c5c04e958aa5611b1418e07ab1691d0b666d16d2707da904d6a0fb32",
  `${API}/BOE-A-2014-12328/texto/bloque/a12`,
  "2026-12-19"
)

export const LIRPF_DT32 = consolidada(
  "BOE-A-2006-20764",
  "Ley 35/2006, del IRPF, disposición transitoria trigésimo segunda",
  "504e960322fa2f814c454bfad6306890705d0570cf8bf59bcd24dda6677f0dba",
  `${API}/BOE-A-2006-20764/texto/bloque/dttrigesimasegunda`,
  "2026-12-19"
)

export const ORDEN_MODULOS_2025 = diario(
  "BOE-A-2024-24949",
  "Orden HAC/1347/2024, de 28 de noviembre, módulos 2025",
  "c79c28f0c092a254d164600f3d14935d9947f5dd74779a2bea4b1af008f4bcea",
  "2026-12-19"
)

export const ORDEN_MODULOS_2026 = diario(
  "BOE-A-2025-25272",
  "Orden HAC/1425/2025, de 9 de diciembre, módulos 2026",
  "e281ff8fc717144ff11ab37daf7462b2ce07615368ae368294be35346a9d14c5",
  "2026-12-19"
)

export const LIVA_ARTICULO_20 = consolidada(
  "BOE-A-1992-28740",
  "Ley 37/1992, del IVA, artículo 20",
  "5d87cb048ebe76af6cd54c1afabac739be3a6ab1a9d985716a4fd87dacac3c57",
  `${API}/BOE-A-1992-28740/texto/bloque/a20`,
  "2026-12-19"
)

export const LIVA_ARTICULO_94 = consolidada(
  "BOE-A-1992-28740",
  "Ley 37/1992, del IVA, artículo 94",
  "6549a08f43dd4056c114928c4432df7411f5233b650bbdbfe69724e650dd3134",
  `${API}/BOE-A-1992-28740/texto/bloque/a94`,
  "2026-12-19"
)

export const RDL_13_2022 = diario(
  "BOE-A-2022-12482",
  "Real Decreto-ley 13/2022, nuevo sistema de cotización de autónomos",
  "4e5cd6e751ec3a7f631901cdd8a74ecd6177179dc4971aeb6aed74e606fb07dc"
)

export const LEY_11_2013 = diario(
  "BOE-A-2013-8187",
  "Ley 11/2013, de medidas de apoyo al emprendedor",
  "08e29a1f6dd9b54b7635c29aa7e09de47a02d6d6817c29eabb444cc91ba63ab6"
)

export const RDL_43_2026 = diario(
  "BOE-A-2026-24701",
  "Real Decreto-ley 43/2026, medidas tributarias para autónomos",
  "89872c01aa1426bc01f4cf08fa7647b4864f14f4cb1791aac613d5088c3940f8"
)

export const ORDEN_COTIZACION_2022 = diario(
  "BOE-A-2022-5063",
  "Orden PCM/244/2022, cotización 2022",
  "667cb12637825cdbfb8a3b51752fa15409b2c1d48e5e24432267f5373ae03c08"
)

export const ORDEN_COTIZACION_2023 = diario(
  "BOE-A-2023-2472",
  "Orden PCM/74/2023, cotización 2023",
  "a04f4fcc26821aaf94ab7b3c69916b93bf17b3e5ede611c8be758d9090bb4cda"
)

export const ORDEN_COTIZACION_2024 = diario(
  "BOE-A-2024-1691",
  "Orden PJC/51/2024, cotización 2024",
  "f078f960cd1f313ecb4d673ed6731bdef2be4f76b400dc188e253599595d6276"
)

export const ORDEN_COTIZACION_2025 = diario(
  "BOE-A-2025-3780",
  "Orden PJC/178/2025, cotización 2025",
  "161ec17ce640f1377f8f64fd4e222cca96ef1f5aacdccc71b55e9d406b0281b8"
)

export const ORDEN_COTIZACION_2026 = diario(
  "BOE-A-2026-7296",
  "Orden PJC/297/2026, cotización 2026",
  "ec4de765d771b2e9d6aaf87e9a77d7511dd33d3d8a08130f39d8172c219997cd"
)

export const EDICIONES: ReadonlyArray<EdicionBoe> = [
  LIRPF,
  RIRPF,
  ORDEN_AMORTIZACION_SIMPLIFICADA,
  LIS_ARTICULO_12,
  LIRPF_DT32,
  ORDEN_MODULOS_2025,
  ORDEN_MODULOS_2026,
  LIVA_ARTICULO_20,
  LIVA_ARTICULO_94,
  RDL_13_2022,
  RDL_43_2026,
  LEY_11_2013,
  ORDEN_COTIZACION_2022,
  ORDEN_COTIZACION_2023,
  ORDEN_COTIZACION_2024,
  ORDEN_COTIZACION_2025,
  ORDEN_COTIZACION_2026,
]
