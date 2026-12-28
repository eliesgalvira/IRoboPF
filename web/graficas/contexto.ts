/**
 * Lo que comparten las tarjetas de las gráficas: los datos del caso que
 * pinta la hoja, los cálculos de la curva y la hoja lateral de procedencia.
 */
import { createContext } from "solid-js"

import type { AnioFiscal } from "@/lib/dominio/normativa/anio-fiscal"
import type { Residencia } from "@/lib/catalogo/esquema"

import type { Caso } from "../modelo/caso"
import type { Comparacion } from "../modelo/comparar"
import type { EstadoCurva, PuntoCurva } from "../modelo/curva"
import type { Derivada } from "../modelo/derivadas"
import type { Liquidado } from "../modelo/motor"
import type { Explicada, SeriePerfil } from "./Explicacion"

export interface DatosCaso {
  readonly l: Liquidado & { readonly _tag: "Liquidada" }
  readonly ejercicio: AnioFiscal
  readonly residencia: Residencia
  readonly salario: bigint | null
  /** Suma de los ingresos íntegros del tipo efectivo de la hoja. */
  readonly ingresos: bigint | null
  readonly efectivo: Derivada | null
  readonly neto: Derivada | null
  /** Año con el que se compara; null si el ejercicio no tiene uno anterior. */
  readonly comparado: AnioFiscal | null
}

/**
 * El caso con la norma de otro año, junto al caso que compara: quien la pinta
 * al lado de las cifras de la hoja comprueba antes que son del mismo caso.
 */
export interface ComparacionDelCaso {
  readonly caso: Caso
  readonly comparacion: Comparacion
}

export interface Calculo<V> {
  readonly valor: () => V | null
  readonly calculando: () => boolean
}

export interface Graficas {
  readonly datos: () => DatosCaso
  readonly curva: Calculo<EstadoCurva>
  /** El perfil en los ingresos del caso. */
  readonly perfilCaso: Calculo<EstadoCurva>
  /** El caso entero con la norma del año comparado. */
  readonly comparacionCaso: Calculo<ComparacionDelCaso>
  readonly explicada: () => Explicada | null
  readonly abrirLente: (seleccion: string, origen: HTMLElement | null) => void
  readonly abrir: (explicada: Explicada, origen: HTMLElement | null) => void
  /** Cambia el punto del perfil abierto sin mover el foco, si hay uno abierto. */
  readonly seguirPerfil: (punto: PuntoCurva) => void
  readonly abrirPerfil: (
    punto: PuntoCurva,
    serie: SeriePerfil,
    origen: HTMLElement | null
  ) => void
}

export const ContextoGraficas = createContext<Graficas>()
