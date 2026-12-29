// Gramática cerrada de las cifras tal como las imprime el BOE: miles con
// punto, decimales con coma («1.166,70», «19.747,5», «0,405», «670»). Una
// cifra fuera de esta gramática no se lee: no hay interpretación de reserva.
import Decimal from "decimal.js"
import { Option } from "effect"

const CIFRA_CON_MILES = /^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/
const CIFRA_SIMPLE = /^\d+(?:,\d+)?$/

export const leerCifraEspanola = (cifra: string): Option.Option<Decimal> =>
  CIFRA_CON_MILES.test(cifra) || CIFRA_SIMPLE.test(cifra)
    ? Option.some(new Decimal(cifra.replaceAll(".", "").replace(",", ".")))
    : Option.none()

// Aparición de la cifra como unidad: ni precedida ni seguida de otro dígito
// o de un separador seguido de dígito («900» no aparece en «1.900» ni en
// «900,50»).
export const contieneCifra = (texto: string, cifra: string): boolean => {
  let desde = 0
  for (;;) {
    const posicion = texto.indexOf(cifra, desde)
    if (posicion < 0) return false
    const anterior = texto.slice(Math.max(0, posicion - 2), posicion)
    const siguiente = texto.slice(
      posicion + cifra.length,
      posicion + cifra.length + 2
    )
    const pegadaAntes = /\d$|\d[.,]$/.test(anterior)
    const pegadaDespues = /^\d|^[.,]\d/.test(siguiente)
    if (!pegadaAntes && !pegadaDespues) return true
    desde = posicion + 1
  }
}

export interface ExtremoTramo {
  readonly valor: Decimal
  readonly incluido: boolean
}

export interface ExtremosTramo {
  readonly desde: ExtremoTramo | null
  readonly hasta: ExtremoTramo | null
}

// Los dos alfabetos de comparación que usan las órdenes de cotización:
// «<=»/«>=» (2023) y «≤»/«≥» (2024 en adelante).
const OPERADORES: Readonly<
  Record<
    string,
    { readonly lado: "desde" | "hasta"; readonly incluido: boolean }
  >
> = {
  "<": { lado: "hasta", incluido: false },
  "<=": { lado: "hasta", incluido: true },
  "≤": { lado: "hasta", incluido: true },
  ">": { lado: "desde", incluido: false },
  ">=": { lado: "desde", incluido: true },
  "≥": { lado: "desde", incluido: true },
}

const CONDICION = /^(<=|>=|≤|≥|<|>)\s*([\d.,]+)$/

export const leerExtremosTramo = (
  celda: string
): Option.Option<ExtremosTramo> => {
  const partes = celda.split(" y ").map((parte) => parte.trim())
  if (partes.length < 1 || partes.length > 2) return Option.none()
  let desde: ExtremoTramo | null = null
  let hasta: ExtremoTramo | null = null
  for (const parte of partes) {
    const coincidencia = CONDICION.exec(parte)
    const operador = OPERADORES[coincidencia?.[1] ?? ""]
    const valor = leerCifraEspanola(coincidencia?.[2] ?? "")
    if (operador === undefined || Option.isNone(valor)) return Option.none()
    const extremo = { valor: valor.value, incluido: operador.incluido }
    if (operador.lado === "desde") {
      if (desde !== null) return Option.none()
      desde = extremo
    } else {
      if (hasta !== null) return Option.none()
      hasta = extremo
    }
  }
  return Option.some({ desde, hasta })
}
