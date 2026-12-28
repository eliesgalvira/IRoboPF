// Rendimiento neto en estimación objetiva (módulos, art. 31 y DT 32.ª LIRPF;
// Orden HAC/1347/2024 para 2025 y Orden HAC/1425/2025 para 2026) y pagos
// fraccionados del modelo 131 (art. 110.1.b, 110.1.c y 110.3 RIRPF).
import Decimal from "decimal.js"
import { Option } from "effect"

import { IMPORTE_CERO } from "../../dinero/importe-monetario"
import { redondearHalfUp } from "../../dinero/redondeo"
import type { AnioFiscal } from "../../normativa/anio-fiscal"
import { crearAcumulador, fmt, maximo, minimo, suma } from "./acumulador"
import {
  INDICES_ANEXO_II,
  LIMITES_EXCLUSION_MODULOS,
  MODELO_131,
  REDONDEO_MODELO_131,
  REDUCCION_GENERAL_MODULOS,
  RIRPF_A109_3_DISPENSA_AGRICOLA,
  RIRPF_A110_1_B,
  RIRPF_A110_1_C,
  RIRPF_A110_3_B,
  TABLAS_ANEXO_I,
  TABLAS_ANEXO_II,
  type EjercicioModulos,
} from "./datos-modulos"
import {
  DISPENSA_INICIO_PERIODO,
  MINORACION_SIN_ACTIVIDAD_ANTERIOR,
  MODELO_130,
  RESULTADO_NEGATIVO_SIN_DEVOLUCION,
  RIRPF_A109_INICIO,
  RIRPF_A110_MINORACION,
  RIRPF_A110_MINORACION_ARRASTRE,
} from "./datos-pagos-a-cuenta"
import type { EvidenciaId } from "./evidencia"
import type {
  ReferenciaDispensa,
  RendimientoEjercicioAnterior,
} from "./modelo-130"
import {
  comoFraccion,
  valorDecimal,
  type ParametroNormativo,
} from "./parametro"
import {
  type Territorio,
  type Trimestre,
} from "./rendimiento-neto"
import { fueraDeAlcance, type Resultado } from "./traza"

export type PoblacionAutotaxis =
  | "hasta-2000"
  | "2001-a-10000"
  | "10001-a-50000"
  | "50001-a-100000"
  | "mas-de-100000"

export type PoblacionPequenaDimension =
  | "hasta-2000"
  | "2001-a-5000"
  | "mas-de-5000"

export interface MagnitudesExclusionAnexoII {
  readonly ingresosAnioAnterior: Decimal
  readonly ingresosConFacturaEmpresariosAnioAnterior: Decimal
  readonly comprasAnioAnterior: Decimal
}

export interface DatosAutotaxis721_2 {
  readonly anexo: "anexo-ii"
  readonly epigrafe: "721.2"
  readonly ejercicio: AnioFiscal
  readonly territorio: Territorio
  readonly exclusion: MagnitudesExclusionAnexoII & {
    readonly vehiculosMaximosCualquierDia: number
  }
  readonly unidades: {
    readonly personalAsalariado: Decimal
    readonly personalNoAsalariado: Decimal
    /** En unidades de 1.000 kilómetros. */
    readonly milesKilometros: Decimal
  }
  readonly minoracionIncentivosEmpleo: Decimal
  readonly minoracionAmortizacion: Decimal
  readonly poblacionMunicipio: PoblacionAutotaxis
  readonly gastosExtraordinarios: Decimal
  readonly otrasPercepcionesEmpresariales: Decimal
}

export interface DatosCafesBares673_2 {
  readonly anexo: "anexo-ii"
  readonly epigrafe: "673.2"
  readonly ejercicio: AnioFiscal
  readonly territorio: Territorio
  readonly exclusion: MagnitudesExclusionAnexoII & {
    readonly personasEmpleadasAnioAnterior: Decimal
  }
  readonly unidades: {
    readonly personalAsalariado: Decimal
    readonly personalNoAsalariado: Decimal
    readonly potenciaElectricaKw: Decimal
    readonly mesas: Decimal
    readonly longitudBarraMetros: Decimal
    readonly maquinasTipoA: Decimal
    readonly maquinasTipoB: Decimal
  }
  readonly minoracionIncentivosEmpleo: Decimal
  readonly minoracionAmortizacion: Decimal
  /** Si cumple las 4 condiciones del índice b.1); null si no es pequeña dimensión (aplica b.3 si hay exceso). */
  readonly empresaPequenaDimension:
    | {
        readonly sinAsalariados: true
        readonly poblacionMunicipio: PoblacionPequenaDimension
      }
    | { readonly sinAsalariados: false; readonly hastaDosAsalariados: true }
    | null
  readonly gastosExtraordinarios: Decimal
  readonly otrasPercepcionesEmpresariales: Decimal
}

export type ActividadAgricolaAnexoI =
  | "cereales-citricos-horticolas-olivar"
  | "arroz-uva-oleaginosas"

export interface DatosAgricolaAnexoI {
  readonly anexo: "anexo-i"
  readonly actividad: ActividadAgricolaAnexoI
  readonly ejercicio: AnioFiscal
  readonly territorio: Territorio
  readonly exclusion: {
    readonly ingresosAnioAnterior: Decimal
    readonly comprasAnioAnterior: Decimal
  }
  readonly ingresosComputables: Decimal
  readonly transformacion: boolean
  readonly amortizacionInmovilizado: Decimal
  readonly mediosProduccionAjenos: boolean
  readonly tierrasArrendadas: boolean
  readonly agricultorJoven: boolean
  readonly gastosExtraordinarios: Decimal
  readonly otrasPercepcionesEmpresariales: Decimal
}

export type DatosModulos =
  | DatosAutotaxis721_2
  | DatosCafesBares673_2
  | DatosAgricolaAnexoI

export interface RendimientoModulos {
  readonly rendimientoNetoPrevio: Decimal
  readonly rendimientoNetoMinorado: Decimal
  readonly rendimientoNetoModulos: Decimal
  readonly reduccionGeneral: Decimal
  readonly reduccionAgricultorJoven: Decimal
  readonly rendimientoNetoActividad: Decimal
}

const esEjercicioModulos = (
  ejercicio: AnioFiscal
): ejercicio is EjercicioModulos => ejercicio === 2025 || ejercicio === 2026

const validarNoNegativos = (
  valores: ReadonlyArray<readonly [string, Decimal]>
): ReadonlyArray<string> =>
  valores
    .filter(([, v]) => v.lt(0))
    .map(([nombre, v]) => `${nombre} (${v.toFixed()}) no puede ser negativo`)

export const calcularRendimientoModulos = (
  datos: DatosModulos
): Resultado<RendimientoModulos> => {
  if (!esEjercicioModulos(datos.ejercicio)) {
    return fueraDeAlcance(
      `Estimación objetiva (módulos) fuera de ejercicio soportado (${datos.ejercicio}): las órdenes verificadas en la custodia cubren 2025 (Orden HAC/1347/2024) y 2026 (Orden HAC/1425/2025).`
    )
  }
  const ejercicio = datos.ejercicio
  const t = crearAcumulador(ejercicio)
  const reduccionGeneralParam = REDUCCION_GENERAL_MODULOS[ejercicio]

  if (datos.anexo === "anexo-i") {
    const negativos = validarNoNegativos([
      ["ingresos año anterior", datos.exclusion.ingresosAnioAnterior],
      ["compras año anterior", datos.exclusion.comprasAnioAnterior],
      ["ingresos computables", datos.ingresosComputables],
      ["amortización", datos.amortizacionInmovilizado],
      ["gastos extraordinarios", datos.gastosExtraordinarios],
      ["otras percepciones", datos.otrasPercepcionesEmpresariales],
    ])
    if (negativos.length > 0) {
      return t.cerrar(
        t.falta({
          concepto: "Datos de estimación objetiva agrícola",
          motivo: negativos.join("; ") + ".",
          fundamentos: [reduccionGeneralParam.lecturas[0]!.evidencia],
        })
      )
    }
    const limiteIng = LIMITES_EXCLUSION_MODULOS.ingresosAgricola[ejercicio]
    const limiteComp = LIMITES_EXCLUSION_MODULOS.comprasGeneral
    const exclusiones = [
      ...(datos.exclusion.ingresosAnioAnterior.gt(valorDecimal(limiteIng))
        ? [
            `ingresos del año anterior (${fmt(datos.exclusion.ingresosAnioAnterior)} €) superan el límite agrícola de ${limiteIng.valor} €`,
          ]
        : []),
      ...(datos.exclusion.comprasAnioAnterior.gt(valorDecimal(limiteComp))
        ? [
            `compras del año anterior (${fmt(datos.exclusion.comprasAnioAnterior)} €) superan el límite de ${limiteComp.valor} €`,
          ]
        : []),
    ]
    if (exclusiones.length > 0) {
      return t.cerrar(
        t.falta({
          concepto: "Exclusión de estimación objetiva (art. 31 LIRPF)",
          motivo: `Actividad excluida del método de estimación objetiva: ${exclusiones.join("; ")}.`,
          fundamentos: [
            limiteIng.lecturas[0]!.evidencia,
            limiteComp.lecturas[0]!.evidencia,
          ],
        })
      )
    }

    const tablaI = TABLAS_ANEXO_I[ejercicio]
    const entradaIndice = datos.transformacion
      ? tablaI.actividades[datos.actividad].transformacion
      : tablaI.actividades[datos.actividad].general
    const indice = valorDecimal(entradaIndice.parametro)
    const previo = t.paso(
      "rendimiento-neto-previo",
      "Rendimiento neto previo (Anexo I)",
      `${fmt(datos.ingresosComputables)} × ${entradaIndice.parametro.valor}`,
      datos.ingresosComputables.mul(indice),
      { parametros: [entradaIndice.parametro] }
    )
    const minorado = t.paso(
      "rendimiento-neto-minorado",
      "Rendimiento neto minorado (Fase 2)",
      `${fmt(previo)} − ${fmt(datos.amortizacionInmovilizado)}`,
      previo.minus(datos.amortizacionInmovilizado),
      { fundamentos: [entradaIndice.evidencia.id] }
    )
    let modulos = minorado
    if (datos.mediosProduccionAjenos) {
      const p = tablaI.mediosAjenos.parametro
      modulos = t.paso(
        "indice-medios-ajenos",
        "Índice corrector por medios de producción ajenos",
        `${fmt(modulos)} × ${p.valor}`,
        modulos.mul(valorDecimal(p)),
        { parametros: [p] }
      )
    }
    if (datos.tierrasArrendadas) {
      const p = tablaI.tierrasArrendadas.parametro
      modulos = t.paso(
        "indice-tierras-arrendadas",
        "Índice corrector por tierras arrendadas",
        `${fmt(modulos)} × ${p.valor}`,
        modulos.mul(valorDecimal(p)),
        { parametros: [p] }
      )
    }
    // Anexo I, instrucción 2.3.g): índice 0,90 cuando la suma de rendimientos
    // netos minorados agrícolas/ganaderos no supere 9.447,91 € anuales
    // (incompatible con la reducción del 25 % para agricultores jóvenes).
    const umbralBajo = valorDecimal(tablaI.rendimientoBajoUmbral.parametro)
    if (!datos.agricultorJoven && minorado.gt(0) && minorado.lte(umbralBajo)) {
      const pIndice = tablaI.rendimientoBajoIndice.parametro
      modulos = t.paso(
        "indice-rendimiento-bajo",
        "Índice corrector por rendimiento neto minorado ≤ 9.447,91 € (Anexo I, 2.3.g)",
        `${fmt(modulos)} × ${pIndice.valor}`,
        modulos.mul(valorDecimal(pIndice)),
        {
          parametros: [
            tablaI.rendimientoBajoUmbral.parametro,
            pIndice,
          ],
        }
      )
    }
    const rendimientoNetoModulos = t.paso(
      "rendimiento-neto-modulos",
      "Rendimiento neto de módulos (Fase 3)",
      fmt(modulos),
      modulos,
      { fundamentos: [entradaIndice.evidencia.id] }
    )
    const reduccionGeneral = t.paso(
      "reduccion-general-da1",
      "Reducción general de módulos (DA 1.ª, 5 %)",
      `max(0, ${fmt(rendimientoNetoModulos)} × ${reduccionGeneralParam.valor} %)`,
      maximo(
        IMPORTE_CERO,
        rendimientoNetoModulos.mul(comoFraccion(reduccionGeneralParam))
      ),
      { parametros: [reduccionGeneralParam] }
    )
    const trasDa1 = rendimientoNetoModulos.minus(reduccionGeneral)
    const reduccionAgricultorJoven = datos.agricultorJoven
      ? t.paso(
          "reduccion-agricultor-joven",
          "Reducción agricultores jóvenes (25 %)",
          `max(0, ${fmt(trasDa1)} × ${tablaI.agricultorJoven.parametro.valor} %)`,
          maximo(
            IMPORTE_CERO,
            trasDa1.mul(comoFraccion(tablaI.agricultorJoven.parametro))
          ),
          { parametros: [tablaI.agricultorJoven.parametro] }
        )
      : IMPORTE_CERO
    const actividad = t.paso(
      "rendimiento-neto-actividad",
      "Rendimiento neto de la actividad en estimación objetiva",
      `${fmt(trasDa1)} − ${fmt(reduccionAgricultorJoven)} − ${fmt(datos.gastosExtraordinarios)} + ${fmt(datos.otrasPercepcionesEmpresariales)}`,
      trasDa1
        .minus(reduccionAgricultorJoven)
        .minus(datos.gastosExtraordinarios)
        .plus(datos.otrasPercepcionesEmpresariales),
      { parametros: [reduccionGeneralParam] }
    )
    return t.cerrar(
      Option.some({
        rendimientoNetoPrevio: previo,
        rendimientoNetoMinorado: minorado,
        rendimientoNetoModulos,
        reduccionGeneral,
        reduccionAgricultorJoven,
        rendimientoNetoActividad: actividad,
      })
    )
  }

  // Anexo II: 721.2 (autotaxis) y 673.2 (otros cafés y bares).
  const limiteIng = LIMITES_EXCLUSION_MODULOS.ingresosGeneral
  const limiteFact = LIMITES_EXCLUSION_MODULOS.facturasEmpresarios
  const limiteComp = LIMITES_EXCLUSION_MODULOS.comprasGeneral

  const motivosExclusion: Array<string> = []
  const fundamentosExclusion: Array<EvidenciaId> = []
  if (datos.exclusion.ingresosAnioAnterior.gt(valorDecimal(limiteIng))) {
    motivosExclusion.push(
      `volumen de ingresos del año anterior (${fmt(datos.exclusion.ingresosAnioAnterior)} €) supera ${limiteIng.valor} €`
    )
    fundamentosExclusion.push(limiteIng.lecturas[0]!.evidencia)
  }
  if (
    datos.exclusion.ingresosConFacturaEmpresariosAnioAnterior.gt(
      valorDecimal(limiteFact)
    )
  ) {
    motivosExclusion.push(
      `facturación a empresarios/profesionales (${fmt(datos.exclusion.ingresosConFacturaEmpresariosAnioAnterior)} €) supera ${limiteFact.valor} €`
    )
    fundamentosExclusion.push(limiteFact.lecturas[0]!.evidencia)
  }
  if (datos.exclusion.comprasAnioAnterior.gt(valorDecimal(limiteComp))) {
    motivosExclusion.push(
      `volumen de compras del año anterior (${fmt(datos.exclusion.comprasAnioAnterior)} €) supera ${limiteComp.valor} €`
    )
    fundamentosExclusion.push(limiteComp.lecturas[0]!.evidencia)
  }
  if (datos.epigrafe === "721.2") {
    const limiteVeh = LIMITES_EXCLUSION_MODULOS.vehiculos721_2[ejercicio]
    if (
      datos.exclusion.vehiculosMaximosCualquierDia >
      Number(limiteVeh.valor)
    ) {
      motivosExclusion.push(
        `vehículos (${datos.exclusion.vehiculosMaximosCualquierDia}) superan la magnitud específica de ${limiteVeh.valor} vehículos (epígrafe 721.2)`
      )
      fundamentosExclusion.push(limiteVeh.lecturas[0]!.evidencia)
    }
  } else {
    const limitePers = LIMITES_EXCLUSION_MODULOS.personas673_2[ejercicio]
    if (
      datos.exclusion.personasEmpleadasAnioAnterior.gt(valorDecimal(limitePers))
    ) {
      motivosExclusion.push(
        `personas empleadas (${fmt(datos.exclusion.personasEmpleadasAnioAnterior)}) superan la magnitud específica de ${limitePers.valor} personas (epígrafe 673.2)`
      )
      fundamentosExclusion.push(limitePers.lecturas[0]!.evidencia)
    }
  }
  if (motivosExclusion.length > 0) {
    return t.cerrar(
      t.falta({
        concepto: "Exclusión de estimación objetiva (art. 31 LIRPF)",
        motivo: `Actividad excluida del método de estimación objetiva: ${motivosExclusion.join("; ")}.`,
        fundamentos: [...new Set(fundamentosExclusion)],
      })
    )
  }

  const tablaII = TABLAS_ANEXO_II[ejercicio]
  const indicesII = INDICES_ANEXO_II[ejercicio]

  let componentesPrevio: ReadonlyArray<{
    readonly nombre: string
    readonly unidades: Decimal
    readonly parametro: ParametroNormativo
  }>
  if (datos.epigrafe === "721.2") {
    const t721 = tablaII["721.2"]
    componentesPrevio = [
      {
        nombre: "personal asalariado",
        unidades: datos.unidades.personalAsalariado,
        parametro: t721.personalAsalariado.parametro,
      },
      {
        nombre: "personal no asalariado",
        unidades: datos.unidades.personalNoAsalariado,
        parametro: t721.personalNoAsalariado.parametro,
      },
      {
        nombre: "distancia recorrida (miles km)",
        unidades: datos.unidades.milesKilometros,
        parametro: t721.distanciaRecorrida.parametro,
      },
    ]
  } else {
    const t673 = tablaII["673.2"]
    componentesPrevio = [
      {
        nombre: "personal asalariado",
        unidades: datos.unidades.personalAsalariado,
        parametro: t673.personalAsalariado.parametro,
      },
      {
        nombre: "personal no asalariado",
        unidades: datos.unidades.personalNoAsalariado,
        parametro: t673.personalNoAsalariado.parametro,
      },
      {
        nombre: "potencia eléctrica (kW)",
        unidades: datos.unidades.potenciaElectricaKw,
        parametro: t673.potenciaElectrica.parametro,
      },
      {
        nombre: "mesas",
        unidades: datos.unidades.mesas,
        parametro: t673.mesas.parametro,
      },
      {
        nombre: "longitud de barra (m)",
        unidades: datos.unidades.longitudBarraMetros,
        parametro: t673.longitudBarra.parametro,
      },
      {
        nombre: "máquinas tipo A",
        unidades: datos.unidades.maquinasTipoA,
        parametro: t673.maquinasTipoA.parametro,
      },
      {
        nombre: "máquinas tipo B",
        unidades: datos.unidades.maquinasTipoB,
        parametro: t673.maquinasTipoB.parametro,
      },
    ]
  }

  const negativos = validarNoNegativos([
    ...componentesPrevio.map((c) => [c.nombre, c.unidades] as const),
    ["minoración empleo", datos.minoracionIncentivosEmpleo],
    ["minoración amortización", datos.minoracionAmortizacion],
    ["gastos extraordinarios", datos.gastosExtraordinarios],
    ["otras percepciones", datos.otrasPercepcionesEmpresariales],
  ])
  if (negativos.length > 0) {
    return t.cerrar(
      t.falta({
        concepto: `Datos de módulos (epígrafe ${datos.epigrafe})`,
        motivo: negativos.join("; ") + ".",
        fundamentos: [reduccionGeneralParam.lecturas[0]!.evidencia],
      })
    )
  }

  const previo = t.paso(
    "rendimiento-neto-previo",
    `Rendimiento neto previo (epígrafe ${datos.epigrafe})`,
    componentesPrevio
      .filter((c) => c.unidades.gt(0))
      .map((c) => `${fmt(c.unidades)} × ${c.parametro.valor}`)
      .join(" + ") || "0",
    suma(
      componentesPrevio.map((c) => c.unidades.mul(valorDecimal(c.parametro)))
    ),
    { parametros: componentesPrevio.map((c) => c.parametro) }
  )

  const minorado = t.paso(
    "rendimiento-neto-minorado",
    "Rendimiento neto minorado (Fase 2)",
    `${fmt(previo)} − ${fmt(datos.minoracionIncentivosEmpleo)} − ${fmt(datos.minoracionAmortizacion)}`,
    previo
      .minus(datos.minoracionIncentivosEmpleo)
      .minus(datos.minoracionAmortizacion),
    { parametros: [componentesPrevio[0]!.parametro] }
  )

  let rendimientoNetoModulos: Decimal
  if (datos.epigrafe === "721.2") {
    const entrada = indicesII.autotaxis[datos.poblacionMunicipio]
    rendimientoNetoModulos = t.paso(
      "rendimiento-neto-modulos",
      "Rendimiento neto de módulos (índice a.2 autotaxis)",
      `${fmt(minorado)} × ${entrada.parametro.valor}`,
      minorado.mul(valorDecimal(entrada.parametro)),
      { parametros: [entrada.parametro] }
    )
  } else if (datos.empresaPequenaDimension !== null) {
    // Regla de incompatibilidad del Anexo II: cuando aplica b.1), no aplica b.3).
    const entrada = datos.empresaPequenaDimension.sinAsalariados
      ? indicesII.pequenaDimensionSinAsalariados[
          datos.empresaPequenaDimension.poblacionMunicipio
        ]
      : indicesII.pequenaDimensionConAsalariados
    rendimientoNetoModulos = t.paso(
      "rendimiento-neto-modulos",
      "Rendimiento neto de módulos (índice b.1 pequeña dimensión)",
      `${fmt(minorado)} × ${entrada.parametro.valor}`,
      minorado.mul(valorDecimal(entrada.parametro)),
      { parametros: [entrada.parametro] }
    )
  } else {
    const cuantiaParam = indicesII.excesoCuantia673_2.parametro
    const factorParam = indicesII.excesoFactor.parametro
    const cuantia = valorDecimal(cuantiaParam)
    const exceso = maximo(IMPORTE_CERO, minorado.minus(cuantia))
    const incrementado = exceso.isZero()
      ? minorado
      : cuantia.plus(exceso.mul(valorDecimal(factorParam)))
    rendimientoNetoModulos = t.paso(
      "rendimiento-neto-modulos",
      "Rendimiento neto de módulos (índice b.3 de exceso)",
      exceso.isZero()
        ? `${fmt(minorado)} ≤ ${cuantiaParam.valor} (sin exceso)`
        : `${cuantiaParam.valor} + (${fmt(minorado)} − ${cuantiaParam.valor}) × ${factorParam.valor}`,
      incrementado,
      { parametros: [cuantiaParam, factorParam] }
    )
  }

  const reduccionGeneral = t.paso(
    "reduccion-general-da1",
    "Reducción general de módulos (DA 1.ª, 5 %)",
    `max(0, ${fmt(rendimientoNetoModulos)} × ${reduccionGeneralParam.valor} %)`,
    maximo(
      IMPORTE_CERO,
      rendimientoNetoModulos.mul(comoFraccion(reduccionGeneralParam))
    ),
    { parametros: [reduccionGeneralParam] }
  )

  const actividad = t.paso(
    "rendimiento-neto-actividad",
    "Rendimiento neto de la actividad en estimación objetiva",
    `${fmt(rendimientoNetoModulos)} − ${fmt(reduccionGeneral)} − ${fmt(datos.gastosExtraordinarios)} + ${fmt(datos.otrasPercepcionesEmpresariales)}`,
    rendimientoNetoModulos
      .minus(reduccionGeneral)
      .minus(datos.gastosExtraordinarios)
      .plus(datos.otrasPercepcionesEmpresariales),
    { parametros: [reduccionGeneralParam] }
  )

  return t.cerrar(
    Option.some({
      rendimientoNetoPrevio: previo,
      rendimientoNetoMinorado: minorado,
      rendimientoNetoModulos,
      reduccionGeneral,
      reduccionAgricultorJoven: IMPORTE_CERO,
      rendimientoNetoActividad: actividad,
    })
  )
}

// ---------------------------------------------------------------------------
// Modelo 131 (pagos fraccionados en estimación objetiva, arts. 109–110 RIRPF).

export interface TrimestreModelo131Entrada {
  readonly retencionesTrimestre: Decimal
  /** Solo para actividades agrícolas (art. 110.1.c): volumen de ingresos del trimestre. */
  readonly ingresosTrimestre?: Decimal
}

export type DatosModelo131 =
  | {
      readonly clase: "empresarial-modulos"
      readonly ejercicio: AnioFiscal
      readonly territorio: Territorio
      /** Rendimiento neto resultante de los datos-base a 1 de enero (ya aplicada la DA 1.ª del 5 %). */
      readonly rendimientoNetoDatosBase: Decimal
      /** Personas asalariadas en datos-base a 1 de enero (0 → 2 %, 1 → 3 %, ≥ 2 → 4 %). */
      readonly personasAsalariadasDatosBase: number
      readonly trimestres: readonly [
        TrimestreModelo131Entrada,
        TrimestreModelo131Entrada,
        TrimestreModelo131Entrada,
        TrimestreModelo131Entrada,
      ]
      readonly rendimientoEjercicioAnterior: RendimientoEjercicioAnterior
    }
  | {
      readonly clase: "agricola-modulos"
      readonly ejercicio: AnioFiscal
      readonly territorio: Territorio
      readonly trimestres: readonly [
        {
          readonly ingresosTrimestre: Decimal
          readonly retencionesTrimestre: Decimal
          readonly ingresosConRetencionTrimestre?: Decimal
        },
        {
          readonly ingresosTrimestre: Decimal
          readonly retencionesTrimestre: Decimal
          readonly ingresosConRetencionTrimestre?: Decimal
        },
        {
          readonly ingresosTrimestre: Decimal
          readonly retencionesTrimestre: Decimal
          readonly ingresosConRetencionTrimestre?: Decimal
        },
        {
          readonly ingresosTrimestre: Decimal
          readonly retencionesTrimestre: Decimal
          readonly ingresosConRetencionTrimestre?: Decimal
        },
      ]
      readonly rendimientoEjercicioAnterior: RendimientoEjercicioAnterior
      /**
       * Dispensa del art. 109.3 y 109.5 RIRPF (≥ 70 % de ingresos con retención).
       * Obligatoria en actividades agrícolas, ganaderas o forestales para
       * acreditar si existe o no obligación de pago fraccionado; si se omite,
       * falla cerrado (`Incompleto`).
       */
      readonly referenciaDispensa?: ReferenciaDispensa
    }

export interface TrimestreModelo131 {
  readonly trimestre: Trimestre
  readonly obligado: boolean
  readonly cuotaBruta: Decimal
  readonly retencionesAplicadas: Decimal
  readonly pagoSinMinoracion: Decimal
  readonly minoracion: Decimal
  readonly aIngresar: Decimal
}

export interface Modelo131 {
  readonly porcentajeAplicado: Decimal
  readonly trimestres: readonly [
    TrimestreModelo131,
    TrimestreModelo131,
    TrimestreModelo131,
    TrimestreModelo131,
  ]
  readonly totalIngresado: Decimal
  readonly totalRetenciones: Decimal
}

const centimos = (importe: Decimal): Decimal => redondearHalfUp(importe, 2)

const minoracionTrimestral131 = (anterior: RendimientoEjercicioAnterior) => {
  const sinActividad = anterior._tag === "SinActividad"
  const importeAnterior = sinActividad ? IMPORTE_CERO : anterior.importe
  const fundamentos: Array<EvidenciaId> = [
    RIRPF_A110_MINORACION.id,
    RIRPF_A110_MINORACION_ARRASTRE.id,
    ...(sinActividad ? [MINORACION_SIN_ACTIVIDAD_ANTERIOR.id] : []),
  ]
  const umbral = MODELO_130.umbralMinoracion
  if (importeAnterior.gt(valorDecimal(umbral))) {
    return { importe: IMPORTE_CERO, parametros: [umbral], fundamentos }
  }
  const fila = MODELO_130.cuadroMinoracion.find((c) =>
    importeAnterior.lte(valorDecimal(c.hasta))
  )
  return fila === undefined
    ? { importe: IMPORTE_CERO, parametros: [umbral], fundamentos }
    : {
        importe: valorDecimal(fila.importe),
        parametros: [umbral, fila.hasta, fila.importe],
        fundamentos,
      }
}

export const calcularModelo131 = (
  datos: DatosModelo131
): Resultado<Modelo131> => {
  if (datos.ejercicio < 2015) {
    return fueraDeAlcance(
      "Modelo 131 antes de 2015: la minoración dependía del art. 80 bis LIRPF, no modelado."
    )
  }
  const enCeutaMelilla = datos.territorio === "ceuta-melilla"
  const factorCeuta = enCeutaMelilla
    ? new Decimal(datos.ejercicio >= 2018 ? 40 : 50).div(100)
    : new Decimal(1)

  const t = crearAcumulador(datos.ejercicio)
  const porcentajeParam =
    datos.clase === "agricola-modulos"
      ? MODELO_131.agricolaIngresos
      : datos.personasAsalariadasDatosBase <= 0
        ? MODELO_131.sinAsalariados
        : datos.personasAsalariadasDatosBase === 1
          ? MODELO_131.unAsalariado
          : MODELO_131.dosOMasAsalariados
  const porcentajeEfectivo = valorDecimal(porcentajeParam).mul(factorCeuta)
  const fundamentoPorcentaje =
    datos.clase === "agricola-modulos" ? RIRPF_A110_1_C.id : RIRPF_A110_1_B.id

  const minoracion = minoracionTrimestral131(datos.rendimientoEjercicioAnterior)

  // Validación previa de la dispensa agrícola/ganadera (art. 109.3 y 109.5 RIRPF).
  if (datos.clase === "agricola-modulos") {
    if (datos.referenciaDispensa === undefined) {
      return t.cerrar(
        t.falta({
          concepto: "Dispensa agrícola del art. 109.3 RIRPF",
          motivo:
            "En actividades agrícolas, ganaderas o forestales debe acreditarse la referencia de retenciones del año anterior (o de inicio de actividad) para determinar la dispensa del 70 % del art. 109.3 RIRPF.",
          fundamentos: [
            RIRPF_A109_3_DISPENSA_AGRICOLA.id,
            RIRPF_A109_INICIO.id,
          ],
        })
      )
    }
    if (datos.referenciaDispensa._tag === "EjercicioAnterior") {
      if (
        datos.referenciaDispensa.ingresos.lte(0) ||
        datos.referenciaDispensa.ingresosConRetencion.lt(0) ||
        datos.referenciaDispensa.ingresosConRetencion.gt(
          datos.referenciaDispensa.ingresos
        )
      ) {
        return t.cerrar(
          t.falta({
            concepto: "Dispensa agrícola del art. 109.3 RIRPF",
            motivo:
              "La referencia del ejercicio anterior debe tener ingresos positivos y los ingresos con retención entre 0 y el total.",
            fundamentos: [
              RIRPF_A109_3_DISPENSA_AGRICOLA.id,
              RIRPF_A109_INICIO.id,
            ],
          })
        )
      }
    } else {
      const faltan = datos.trimestres.flatMap((tr, idx) =>
        tr.ingresosConRetencionTrimestre === undefined ||
        tr.ingresosConRetencionTrimestre.lt(0) ||
        tr.ingresosConRetencionTrimestre.gt(tr.ingresosTrimestre)
          ? [`T${idx + 1}`]
          : []
      )
      if (faltan.length > 0) {
        return t.cerrar(
          t.falta({
            concepto: "Dispensa agrícola en inicio (art. 109.5 RIRPF)",
            motivo: `Faltan o son incoherentes los ingresos con retención del trimestre en ${faltan.join(", ")}.`,
            fundamentos: [
              RIRPF_A109_3_DISPENSA_AGRICOLA.id,
              RIRPF_A109_INICIO.id,
              DISPENSA_INICIO_PERIODO.id,
            ],
          })
        )
      }
    }
  }

  let arrastreRetenciones = IMPORTE_CERO
  let arrastreMinoracion = IMPORTE_CERO
  const resultados: Array<TrimestreModelo131> = []

  for (let i = 0; i < 4; i++) {
    const trimestre = (i + 1) as Trimestre
    const prefijo = `t${trimestre}`
    const entrada = datos.trimestres[i]!
    if (
      entrada.retencionesTrimestre.lt(0) ||
      (datos.clase === "agricola-modulos" &&
        datos.trimestres[i]!.ingresosTrimestre.lt(0))
    ) {
      return t.cerrar(
        t.falta({
          concepto: `Modelo 131 T${trimestre}`,
          motivo: "Los ingresos y retenciones del trimestre no pueden ser negativos.",
          fundamentos: [fundamentoPorcentaje],
        })
      )
    }

    if (
      datos.clase === "agricola-modulos" &&
      datos.referenciaDispensa !== undefined
    ) {
      const dispensaParam = MODELO_131.dispensaRetencionAgricola
      const ref = datos.referenciaDispensa
      const ingresosRef =
        ref._tag === "EjercicioAnterior"
          ? ref.ingresos
          : datos.trimestres[i]!.ingresosTrimestre
      const conRetencionRef =
        ref._tag === "EjercicioAnterior"
          ? ref.ingresosConRetencion
          : datos.trimestres[i]!.ingresosConRetencionTrimestre!
      const minimo70 = ingresosRef.mul(comoFraccion(dispensaParam))
      if (conRetencionRef.gte(minimo70)) {
        t.paso(
          `${prefijo}.dispensa`,
          "Dispensa del pago fraccionado agrícola (art. 109.3 RIRPF)",
          `${fmt(conRetencionRef)} ≥ 70 % de ${fmt(ingresosRef)} = ${fmt(minimo70)}`,
          IMPORTE_CERO,
          {
            parametros: [dispensaParam],
            fundamentos: [
              RIRPF_A109_3_DISPENSA_AGRICOLA.id,
              ...(ref._tag === "InicioActividad"
                ? [RIRPF_A109_INICIO.id, DISPENSA_INICIO_PERIODO.id]
                : []),
            ],
          }
        )
        resultados.push({
          trimestre,
          obligado: false,
          cuotaBruta: IMPORTE_CERO,
          retencionesAplicadas: IMPORTE_CERO,
          pagoSinMinoracion: IMPORTE_CERO,
          minoracion: IMPORTE_CERO,
          aIngresar: IMPORTE_CERO,
        })
        continue
      }
    }

    const base =
      datos.clase === "agricola-modulos"
        ? datos.trimestres[i]!.ingresosTrimestre
        : maximo(IMPORTE_CERO, datos.rendimientoNetoDatosBase)

    const cuotaBruta = t.paso(
      `${prefijo}.cuota-bruta`,
      enCeutaMelilla
        ? `Pago fraccionado bruto modelo 131 (${fmt(porcentajeEfectivo)} %, art. 110.2 RIRPF Ceuta y Melilla)`
        : `Pago fraccionado bruto modelo 131 (${porcentajeParam.valor} %)`,
      `${fmt(base)} × ${fmt(porcentajeEfectivo)} %`,
      centimos(base.mul(porcentajeEfectivo).div(100)),
      {
        parametros: [porcentajeParam],
        fundamentos: [fundamentoPorcentaje, REDONDEO_MODELO_131.id],
      }
    )

    const retencionesDisponibles = arrastreRetenciones.plus(
      entrada.retencionesTrimestre
    )
    const retencionesAplicadas = minimo(retencionesDisponibles, cuotaBruta)
    arrastreRetenciones = retencionesDisponibles.minus(retencionesAplicadas)

    const pagoSinMinoracion = t.paso(
      `${prefijo}.pago-sin-minoracion`,
      "Pago sin minoración tras retenciones del trimestre (con arrastre)",
      `max(0, ${fmt(cuotaBruta)} − ${fmt(retencionesAplicadas)})`,
      centimos(maximo(IMPORTE_CERO, cuotaBruta.minus(retencionesAplicadas))),
      {
        fundamentos: [
          RIRPF_A110_3_B.id,
          RESULTADO_NEGATIVO_SIN_DEVOLUCION.id,
          REDONDEO_MODELO_131.id,
        ],
      }
    )

    const minoracionDisponible = arrastreMinoracion.plus(minoracion.importe)
    const minoracionAplicada = t.paso(
      `${prefijo}.minoracion`,
      "Minoración del art. 110.3.c) aplicada (con arrastre)",
      `min(${fmt(minoracion.importe)} + arrastre ${fmt(arrastreMinoracion)}, ${fmt(pagoSinMinoracion)})`,
      minimo(minoracionDisponible, pagoSinMinoracion),
      {
        parametros: minoracion.parametros,
        fundamentos: minoracion.fundamentos,
      }
    )
    arrastreMinoracion = minoracionDisponible.minus(minoracionAplicada)

    const aIngresar = t.paso(
      `${prefijo}.a-ingresar`,
      "Importe a ingresar del trimestre (modelo 131)",
      `${fmt(pagoSinMinoracion)} − ${fmt(minoracionAplicada)}`,
      pagoSinMinoracion.minus(minoracionAplicada),
      { fundamentos: [fundamentoPorcentaje, RIRPF_A110_MINORACION.id] }
    )

    resultados.push({
      trimestre,
      obligado: true,
      cuotaBruta,
      retencionesAplicadas,
      pagoSinMinoracion,
      minoracion: minoracionAplicada,
      aIngresar,
    })
  }

  const tupla = resultados as unknown as Modelo131["trimestres"]
  return t.cerrar(
    Option.some({
      porcentajeAplicado: porcentajeEfectivo,
      trimestres: tupla,
      totalIngresado: suma(resultados.map((r) => r.aIngresar)),
      totalRetenciones: suma(
        datos.trimestres.map((tr) => tr.retencionesTrimestre)
      ),
    })
  )
}
