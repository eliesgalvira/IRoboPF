/**
 * Parseo estricto de entradas JSON en frontera para la CLI y el servidor MCP.
 *
 * Usa `leerJsonEstricto` (rechaza claves duplicadas) y Effect Schema para
 * construir entradas válidas de `liquidarAnualUnificada` y `auditar`.
 */
import Decimal from "decimal.js"
import { Effect, Option, Result, Schema } from "effect"

import { residencias, type Residencia } from "../lib/catalogo/esquema"
import type { EntradaAuditoriaDeclaracion } from "../lib/dominio/irpf/auditoria/auditar"
import {
  gruposAmortizacion,
  gruposAmortizacionNormal,
  type GrupoAmortizacionElemento,
} from "../lib/dominio/irpf/autonomos/datos-rendimiento"
import type {
  ReferenciaDispensa,
  RendimientoEjercicioAnterior,
} from "../lib/dominio/irpf/autonomos/modelo-130"
import type {
  ActividadAgricolaAnexoI,
  PoblacionAutotaxis,
  PoblacionPequenaDimension,
  TrimestreModelo131Entrada,
} from "../lib/dominio/irpf/autonomos/modulos"
import {
  PERFILES_ACTIVIDAD,
  type PerfilActividad,
} from "../lib/dominio/irpf/autonomos/perfiles-actividad"
import type {
  ActividadAnioAnterior,
  InicioActividad,
} from "../lib/dominio/irpf/autonomos/reducciones"
import type {
  ElementoAmortizable,
  Gasto,
  GastoManutencion,
  PrimaSeguroEnfermedad,
  SuministrosVivienda,
} from "../lib/dominio/irpf/autonomos/rendimiento-neto"
import type { MesProvisional } from "../lib/dominio/irpf/autonomos/reta"
import {
  sinDiscapacidad,
  type DiscapacidadFiscal,
} from "../lib/dominio/irpf/caso-fiscal-anual"
import type { OpcionesCierreCuotaDiferencial } from "../lib/dominio/irpf/cuota-diferencial/cierre-cuota-diferencial"
import type { PagoACuentaDeclarado } from "../lib/dominio/irpf/cuota-diferencial/pagos-a-cuenta"
import type { EntradaLiquidacionAnualUnificada } from "../lib/dominio/irpf/liquidar-anual-unificada"
import type {
  HechosCorte1,
  TrabajoCorte1,
} from "../lib/dominio/irpf/liquidar-corte1"
import type {
  ActividadCorte2,
  ActividadDirectaCorte2,
  ActividadObjetivaCorte2,
  AtribucionRentasCorte2,
  CotizacionRetaCorte2,
  DatosActividadCorte2,
  DatosObjetivaCorte2,
  DesgloseOtrasRetencionesCorte2,
  HechosCorte2,
  HechosReduccionesActividad,
  Modelo130Corte2,
  Modelo131Corte2,
  PagosACuentaCorte2,
  TrimestreCorte2,
} from "../lib/dominio/irpf/liquidar-corte2"
import {
  sinMovilidad,
  todoElTrabajo,
  type GastosTrabajoDeclarados,
} from "../lib/dominio/irpf/trabajo/rendimiento-trabajo"
import { DEVENGO_ORDINARIO } from "../lib/dominio/irpf/trabajo/traza-normativa"
import {
  aniosFiscalesLegacy,
  type AnioFiscal,
} from "../lib/dominio/normativa/anio-fiscal"
import { leerJsonEstricto } from "../lib/procedencia/json-estricto"

export class ErrorEntradaCli extends Schema.TaggedErrorClass<ErrorEntradaCli>()(
  "ErrorEntradaCli",
  {
    motivo: Schema.String,
    detalle: Schema.String,
  }
) {}

const AnioFiscalSchema = Schema.Literals(aniosFiscalesLegacy)
const ResidenciaSchema = Schema.Literals(residencias)

const ImporteDecimalTexto = Schema.Union([
  Schema.String.check(Schema.isPattern(/^-?\d+(?:\.\d+)?$/)),
  Schema.Finite,
])

const PagoACuentaJsonSchema = Schema.Struct({
  clase: Schema.String.check(Schema.isMinLength(1)),
  importe: ImporteDecimalTexto,
  origen: Schema.optional(Schema.String.check(Schema.isMinLength(1))),
})

const GastosTrabajoJsonSchema = Schema.Struct({
  cotizacionesSeguridadSocialCentimos: Schema.optional(Schema.Int),
  derechosPasivosCentimos: Schema.optional(Schema.Int),
  colegiosHuerfanosCentimos: Schema.optional(Schema.Int),
  cuotasSindicalesCentimos: Schema.optional(Schema.Int),
  colegioProfesionalObligatorioCentimos: Schema.optional(Schema.Int),
  defensaJuridicaCentimos: Schema.optional(Schema.Int),
})

const esObjeto = (valor: unknown): valor is Record<string, unknown> =>
  valor !== null && typeof valor === "object" && !Array.isArray(valor)

const aDecimal = (valor: unknown, campo: string): Decimal => {
  if (valor instanceof Decimal) return valor
  if (typeof valor === "string" || typeof valor === "number") {
    const parsed = Schema.decodeUnknownResult(ImporteDecimalTexto)(valor)
    if (Result.isSuccess(parsed)) {
      return new Decimal(parsed.success)
    }
  }
  throw new RangeError(`${campo}: importe decimal inválido`)
}

const aEntero = (valor: unknown, campo: string): number => {
  const parsed = Schema.decodeUnknownResult(Schema.Int)(valor)
  if (Result.isSuccess(parsed)) return parsed.success
  throw new RangeError(`${campo}: debe ser un número entero`)
}

const aBooleano = (valor: unknown, campo: string): boolean => {
  if (typeof valor === "boolean") return valor
  throw new RangeError(`${campo}: debe ser booleano`)
}

const aTexto = (valor: unknown, campo: string): string => {
  if (typeof valor === "string") return valor
  throw new RangeError(`${campo}: debe ser una cadena de texto`)
}

const aObjeto = (valor: unknown, campo: string): Record<string, unknown> => {
  if (esObjeto(valor)) return valor
  throw new RangeError(`${campo}: debe ser un objeto JSON`)
}

const aArray = (valor: unknown, campo: string): ReadonlyArray<unknown> => {
  if (Array.isArray(valor)) return valor
  throw new RangeError(`${campo}: debe ser un array`)
}

const aAnioFiscal = (valor: unknown, campo: string): AnioFiscal => {
  const parsed = Schema.decodeUnknownResult(AnioFiscalSchema)(valor)
  if (Result.isSuccess(parsed)) return parsed.success
  throw new RangeError(`${campo}: debe ser un ejercicio fiscal soportado (2012–2026)`)
}

const GRUPOS_AMORTIZACION_VALIDOS = new Set<string>([
  ...gruposAmortizacion,
  ...gruposAmortizacionNormal,
])

const PERFILES_POR_ID = new Map<string, PerfilActividad>(
  PERFILES_ACTIVIDAD.map((p) => [p.id, p])
)

const POBLACIONES_AUTOTAXIS = new Set<PoblacionAutotaxis>([
  "hasta-2000",
  "2001-a-10000",
  "10001-a-50000",
  "50001-a-100000",
  "mas-de-100000",
])

const POBLACIONES_PEQUENA_DIMENSION = new Set<PoblacionPequenaDimension>([
  "hasta-2000",
  "2001-a-5000",
  "mas-de-5000",
])

const ACTIVIDADES_AGRICOLAS = new Set<ActividadAgricolaAnexoI>([
  "cereales-citricos-horticolas-olivar",
  "arroz-uva-oleaginosas",
])

const ACTIVIDADES_ANIO_ANTERIOR = new Set<ActividadAnioAnterior>([
  "ninguna",
  "solo-cesadas-sin-rendimientos-positivos",
  "otra",
])

const hidratarPerfilActividad = (
  crudo: unknown,
  campo: string
): PerfilActividad => {
  if (typeof crudo === "string") {
    const perfil = PERFILES_POR_ID.get(crudo)
    if (perfil !== undefined) return perfil
    throw new RangeError(`${campo}: perfil de actividad desconocido «${crudo}»`)
  }
  const obj = aObjeto(crudo, campo)
  const id = aTexto(obj.id, `${campo}.id`)
  const perfil = PERFILES_POR_ID.get(id)
  if (perfil === undefined) {
    throw new RangeError(`${campo}.id: perfil de actividad desconocido «${id}»`)
  }
  return perfil
}

const hidratarGasto = (crudo: unknown, campo: string): Gasto => {
  const obj = aObjeto(crudo, campo)
  return {
    concepto: aTexto(obj.concepto, `${campo}.concepto`),
    base: aDecimal(obj.base, `${campo}.base`),
    cuotaIva: aDecimal(obj.cuotaIva ?? 0, `${campo}.cuotaIva`),
  }
}

const hidratarPrimaSeguro = (
  crudo: unknown,
  campo: string
): PrimaSeguroEnfermedad => {
  const obj = aObjeto(crudo, campo)
  return {
    asegurado: aTexto(obj.asegurado, `${campo}.asegurado`),
    prima: aDecimal(obj.prima, `${campo}.prima`),
    discapacidad: aBooleano(obj.discapacidad, `${campo}.discapacidad`),
  }
}

const hidratarSuministrosVivienda = (
  crudo: unknown,
  campo: string
): SuministrosVivienda | null => {
  if (crudo === null || crudo === undefined) return null
  const obj = aObjeto(crudo, campo)
  return {
    gasto: hidratarGasto(obj.gasto, `${campo}.gasto`),
    metrosAfectos: aDecimal(obj.metrosAfectos, `${campo}.metrosAfectos`),
    metrosTotales: aDecimal(obj.metrosTotales, `${campo}.metrosTotales`),
  }
}

const hidratarGastoManutencion = (
  crudo: unknown,
  campo: string
): GastoManutencion => {
  const obj = aObjeto(crudo, campo)
  const destino = aTexto(obj.destino, `${campo}.destino`)
  if (destino !== "espana" && destino !== "extranjero") {
    throw new RangeError(`${campo}.destino: debe ser "espana" o "extranjero"`)
  }
  return {
    dia: aTexto(obj.dia, `${campo}.dia`),
    gasto: hidratarGasto(obj.gasto, `${campo}.gasto`),
    destino,
    pernocta: aBooleano(obj.pernocta, `${campo}.pernocta`),
    establecimientoRestauracion: aBooleano(
      obj.establecimientoRestauracion,
      `${campo}.establecimientoRestauracion`
    ),
    pagoElectronico: aBooleano(obj.pagoElectronico, `${campo}.pagoElectronico`),
  }
}

const hidratarElementoAmortizable = (
  crudo: unknown,
  campo: string
): ElementoAmortizable => {
  const obj = aObjeto(crudo, campo)
  const grupo = aTexto(obj.grupo, `${campo}.grupo`)
  if (!GRUPOS_AMORTIZACION_VALIDOS.has(grupo)) {
    throw new RangeError(`${campo}.grupo: grupo de amortización desconocido «${grupo}»`)
  }
  return {
    descripcion: aTexto(obj.descripcion, `${campo}.descripcion`),
    grupo: grupo as GrupoAmortizacionElemento,
    adquisicion: hidratarGasto(obj.adquisicion, `${campo}.adquisicion`),
    coeficiente: aDecimal(obj.coeficiente, `${campo}.coeficiente`),
    diasAfecto: aEntero(obj.diasAfecto, `${campo}.diasAfecto`),
    diasEjercicio: aEntero(obj.diasEjercicio, `${campo}.diasEjercicio`),
  }
}

const hidratarRendimientoBase = (crudo: unknown, campo: string) => {
  const obj = aObjeto(crudo, campo)
  return {
    ingresos: aDecimal(obj.ingresos, `${campo}.ingresos`),
    gastos: aArray(obj.gastos ?? [], `${campo}.gastos`).map((g, i) =>
      hidratarGasto(g, `${campo}.gastos[${i}]`)
    ),
    primasSeguroEnfermedad: aArray(
      obj.primasSeguroEnfermedad ?? [],
      `${campo}.primasSeguroEnfermedad`
    ).map((p, i) =>
      hidratarPrimaSeguro(p, `${campo}.primasSeguroEnfermedad[${i}]`)
    ),
    suministrosVivienda: hidratarSuministrosVivienda(
      obj.suministrosVivienda,
      `${campo}.suministrosVivienda`
    ),
    manutencion: aArray(obj.manutencion ?? [], `${campo}.manutencion`).map(
      (m, i) => hidratarGastoManutencion(m, `${campo}.manutencion[${i}]`)
    ),
    amortizaciones: aArray(
      obj.amortizaciones ?? [],
      `${campo}.amortizaciones`
    ).map((a, i) =>
      hidratarElementoAmortizable(a, `${campo}.amortizaciones[${i}]`)
    ),
  }
}

const hidratarDatosActividadCorte2 = (
  crudo: unknown,
  campo: string
): DatosActividadCorte2 => {
  const obj = aObjeto(crudo, campo)
  return {
    ...hidratarRendimientoBase(obj, campo),
    optaReduccionArt32_2: aBooleano(
      obj.optaReduccionArt32_2 ?? false,
      `${campo}.optaReduccionArt32_2`
    ),
  }
}

const hidratarMesProvisional = (
  crudo: unknown,
  campo: string
): MesProvisional => {
  const obj = aObjeto(crudo, campo)
  return {
    mes: aEntero(obj.mes, `${campo}.mes`),
    baseProvisional: aDecimal(obj.baseProvisional, `${campo}.baseProvisional`),
    diasRegularizables: aEntero(
      obj.diasRegularizables,
      `${campo}.diasRegularizables`
    ),
  }
}

const hidratarReta = (crudo: unknown, campo: string): CotizacionRetaCorte2 => {
  const obj = aObjeto(crudo, campo)
  return {
    cuotasPagadas: aDecimal(obj.cuotasPagadas, `${campo}.cuotasPagadas`),
    basesProvisionales:
      obj.basesProvisionales === null || obj.basesProvisionales === undefined
        ? null
        : aArray(
            obj.basesProvisionales,
            `${campo}.basesProvisionales`
          ).map((m, i) =>
            hidratarMesProvisional(m, `${campo}.basesProvisionales[${i}]`)
          ),
  }
}

const hidratarAtribucionRentas = (
  crudo: unknown,
  campo: string
): AtribucionRentasCorte2 | undefined => {
  if (crudo === undefined) return undefined
  const obj = aObjeto(crudo, campo)
  return {
    porcentajeParticipacion: aDecimal(
      obj.porcentajeParticipacion,
      `${campo}.porcentajeParticipacion`
    ),
  }
}

const hidratarReferenciaDispensa = (
  crudo: unknown,
  campo: string
): ReferenciaDispensa => {
  const obj = aObjeto(crudo, campo)
  if (obj._tag === "InicioActividad") {
    return { _tag: "InicioActividad" }
  }
  if (obj._tag === "EjercicioAnterior") {
    return {
      _tag: "EjercicioAnterior",
      ingresos: aDecimal(obj.ingresos, `${campo}.ingresos`),
      ingresosConRetencion: aDecimal(
        obj.ingresosConRetencion,
        `${campo}.ingresosConRetencion`
      ),
    }
  }
  throw new RangeError(
    `${campo}._tag: debe ser "EjercicioAnterior" o "InicioActividad"`
  )
}

const hidratarRendimientoEjercicioAnterior = (
  crudo: unknown,
  campo: string
): RendimientoEjercicioAnterior => {
  const obj = aObjeto(crudo, campo)
  if (obj._tag === "SinActividad") {
    return { _tag: "SinActividad" }
  }
  if (obj._tag === "Conocido") {
    return {
      _tag: "Conocido",
      importe: aDecimal(obj.importe, `${campo}.importe`),
    }
  }
  throw new RangeError(`${campo}._tag: debe ser "Conocido" o "SinActividad"`)
}

const hidratarInicioActividad = (
  crudo: unknown,
  campo: string
): InicioActividad | null => {
  if (crudo === null || crudo === undefined) return null
  const obj = aObjeto(crudo, campo)
  const actAnt = aTexto(
    obj.actividadAnioAnterior,
    `${campo}.actividadAnioAnterior`
  )
  if (!ACTIVIDADES_ANIO_ANTERIOR.has(actAnt as ActividadAnioAnterior)) {
    throw new RangeError(
      `${campo}.actividadAnioAnterior: valor desconocido «${actAnt}»`
    )
  }
  return {
    ejercicioInicio: aAnioFiscal(obj.ejercicioInicio, `${campo}.ejercicioInicio`),
    primerEjercicioPositivo: aAnioFiscal(
      obj.primerEjercicioPositivo,
      `${campo}.primerEjercicioPositivo`
    ),
    actividadAnioAnterior: actAnt as ActividadAnioAnterior,
    ingresosDeAnteriorEmpleador: aDecimal(
      obj.ingresosDeAnteriorEmpleador,
      `${campo}.ingresosDeAnteriorEmpleador`
    ),
  }
}

const hidratarReduccionesDirecta = (
  crudo: unknown,
  campo: string
): HechosReduccionesActividad => {
  const obj = aObjeto(crudo, campo)
  const dep = aObjeto(obj.hechosDependiente, `${campo}.hechosDependiente`)
  return {
    rendimientoIrregular: aDecimal(
      obj.rendimientoIrregular ?? 0,
      `${campo}.rendimientoIrregular`
    ),
    irregularObtenidoDeFormaHabitual: aBooleano(
      obj.irregularObtenidoDeFormaHabitual ?? false,
      `${campo}.irregularObtenidoDeFormaHabitual`
    ),
    hechosDependiente: {
      clienteUnicoOTrade: aBooleano(
        dep.clienteUnicoOTrade ?? false,
        `${campo}.hechosDependiente.clienteUnicoOTrade`
      ),
      obligacionesFormales: aBooleano(
        dep.obligacionesFormales ?? true,
        `${campo}.hechosDependiente.obligacionesFormales`
      ),
    },
    ...(obj.prestacionesTrabajoCompatiblesArt32_2 === undefined
      ? {}
      : {
          prestacionesTrabajoCompatiblesArt32_2: aBooleano(
            obj.prestacionesTrabajoCompatiblesArt32_2,
            `${campo}.prestacionesTrabajoCompatiblesArt32_2`
          ),
        }),
    inicioActividad: hidratarInicioActividad(
      obj.inicioActividad,
      `${campo}.inicioActividad`
    ),
  }
}

const hidratarTrimestreCorte2 = (
  crudo: unknown,
  campo: string
): TrimestreCorte2 => {
  const obj = aObjeto(crudo, campo)
  const rendObj = aObjeto(obj.rendimiento, `${campo}.rendimiento`)
  return {
    rendimiento: {
      ...hidratarRendimientoBase(rendObj, `${campo}.rendimiento`),
      cuotasSeguridadSocial: aDecimal(
        rendObj.cuotasSeguridadSocial,
        `${campo}.rendimiento.cuotasSeguridadSocial`
      ),
    },
    rendimientoIrregularAcumulado: aDecimal(
      obj.rendimientoIrregularAcumulado ?? 0,
      `${campo}.rendimientoIrregularAcumulado`
    ),
    retencionesAcumuladas: aDecimal(
      obj.retencionesAcumuladas ?? 0,
      `${campo}.retencionesAcumuladas`
    ),
    ingresosConRetencionAcumulados: aDecimal(
      obj.ingresosConRetencionAcumulados ?? 0,
      `${campo}.ingresosConRetencionAcumulados`
    ),
  }
}

const hidratarModelo130 = (crudo: unknown, campo: string): Modelo130Corte2 => {
  const obj = aObjeto(crudo, campo)
  const rawTrimestres = aArray(obj.trimestres, `${campo}.trimestres`)
  if (rawTrimestres.length !== 4) {
    throw new RangeError(
      `${campo}.trimestres: debe contener exactamente 4 trimestres`
    )
  }
  const trimestres: readonly [
    TrimestreCorte2,
    TrimestreCorte2,
    TrimestreCorte2,
    TrimestreCorte2,
  ] = [
    hidratarTrimestreCorte2(rawTrimestres[0], `${campo}.trimestres[0]`),
    hidratarTrimestreCorte2(rawTrimestres[1], `${campo}.trimestres[1]`),
    hidratarTrimestreCorte2(rawTrimestres[2], `${campo}.trimestres[2]`),
    hidratarTrimestreCorte2(rawTrimestres[3], `${campo}.trimestres[3]`),
  ]
  return {
    trimestres,
    referenciaDispensa: hidratarReferenciaDispensa(
      obj.referenciaDispensa,
      `${campo}.referenciaDispensa`
    ),
    rendimientoEjercicioAnterior: hidratarRendimientoEjercicioAnterior(
      obj.rendimientoEjercicioAnterior,
      `${campo}.rendimientoEjercicioAnterior`
    ),
  }
}

const hidratarDatosObjetiva = (
  crudo: unknown,
  campo: string
): DatosObjetivaCorte2 => {
  const obj = aObjeto(crudo, campo)
  if (obj.anexo === "anexo-i") {
    const act = aTexto(obj.actividad, `${campo}.actividad`)
    if (!ACTIVIDADES_AGRICOLAS.has(act as ActividadAgricolaAnexoI)) {
      throw new RangeError(`${campo}.actividad: actividad agrícola desconocida «${act}»`)
    }
    const exc = aObjeto(obj.exclusion, `${campo}.exclusion`)
    return {
      anexo: "anexo-i",
      actividad: act as ActividadAgricolaAnexoI,
      exclusion: {
        ingresosAnioAnterior: aDecimal(
          exc.ingresosAnioAnterior,
          `${campo}.exclusion.ingresosAnioAnterior`
        ),
        comprasAnioAnterior: aDecimal(
          exc.comprasAnioAnterior,
          `${campo}.exclusion.comprasAnioAnterior`
        ),
      },
      ingresosComputables: aDecimal(
        obj.ingresosComputables,
        `${campo}.ingresosComputables`
      ),
      transformacion: aBooleano(obj.transformacion, `${campo}.transformacion`),
      amortizacionInmovilizado: aDecimal(
        obj.amortizacionInmovilizado,
        `${campo}.amortizacionInmovilizado`
      ),
      mediosProduccionAjenos: aBooleano(
        obj.mediosProduccionAjenos,
        `${campo}.mediosProduccionAjenos`
      ),
      tierrasArrendadas: aBooleano(
        obj.tierrasArrendadas,
        `${campo}.tierrasArrendadas`
      ),
      agricultorJoven: aBooleano(obj.agricultorJoven, `${campo}.agricultorJoven`),
      gastosExtraordinarios: aDecimal(
        obj.gastosExtraordinarios,
        `${campo}.gastosExtraordinarios`
      ),
      otrasPercepcionesEmpresariales: aDecimal(
        obj.otrasPercepcionesEmpresariales,
        `${campo}.otrasPercepcionesEmpresariales`
      ),
    }
  }
  if (obj.anexo === "anexo-ii" && obj.epigrafe === "721.2") {
    const exc = aObjeto(obj.exclusion, `${campo}.exclusion`)
    const uni = aObjeto(obj.unidades, `${campo}.unidades`)
    const pob = aTexto(obj.poblacionMunicipio, `${campo}.poblacionMunicipio`)
    if (!POBLACIONES_AUTOTAXIS.has(pob as PoblacionAutotaxis)) {
      throw new RangeError(`${campo}.poblacionMunicipio: valor desconocido «${pob}»`)
    }
    return {
      anexo: "anexo-ii",
      epigrafe: "721.2",
      exclusion: {
        ingresosAnioAnterior: aDecimal(
          exc.ingresosAnioAnterior,
          `${campo}.exclusion.ingresosAnioAnterior`
        ),
        ingresosConFacturaEmpresariosAnioAnterior: aDecimal(
          exc.ingresosConFacturaEmpresariosAnioAnterior,
          `${campo}.exclusion.ingresosConFacturaEmpresariosAnioAnterior`
        ),
        comprasAnioAnterior: aDecimal(
          exc.comprasAnioAnterior,
          `${campo}.exclusion.comprasAnioAnterior`
        ),
        vehiculosMaximosCualquierDia: aEntero(
          exc.vehiculosMaximosCualquierDia,
          `${campo}.exclusion.vehiculosMaximosCualquierDia`
        ),
      },
      unidades: {
        personalAsalariado: aDecimal(
          uni.personalAsalariado,
          `${campo}.unidades.personalAsalariado`
        ),
        personalNoAsalariado: aDecimal(
          uni.personalNoAsalariado,
          `${campo}.unidades.personalNoAsalariado`
        ),
        milesKilometros: aDecimal(
          uni.milesKilometros,
          `${campo}.unidades.milesKilometros`
        ),
      },
      minoracionIncentivosEmpleo: aDecimal(
        obj.minoracionIncentivosEmpleo,
        `${campo}.minoracionIncentivosEmpleo`
      ),
      minoracionAmortizacion: aDecimal(
        obj.minoracionAmortizacion,
        `${campo}.minoracionAmortizacion`
      ),
      poblacionMunicipio: pob as PoblacionAutotaxis,
      gastosExtraordinarios: aDecimal(
        obj.gastosExtraordinarios,
        `${campo}.gastosExtraordinarios`
      ),
      otrasPercepcionesEmpresariales: aDecimal(
        obj.otrasPercepcionesEmpresariales,
        `${campo}.otrasPercepcionesEmpresariales`
      ),
    }
  }
  if (obj.anexo === "anexo-ii" && obj.epigrafe === "673.2") {
    const exc = aObjeto(obj.exclusion, `${campo}.exclusion`)
    const uni = aObjeto(obj.unidades, `${campo}.unidades`)
    let empresaPequenaDimension:
      | {
          readonly sinAsalariados: true
          readonly poblacionMunicipio: PoblacionPequenaDimension
        }
      | { readonly sinAsalariados: false; readonly hastaDosAsalariados: true }
      | null = null
    if (
      obj.empresaPequenaDimension !== null &&
      obj.empresaPequenaDimension !== undefined
    ) {
      const epd = aObjeto(
        obj.empresaPequenaDimension,
        `${campo}.empresaPequenaDimension`
      )
      if (epd.sinAsalariados === true) {
        const pob = aTexto(
          epd.poblacionMunicipio,
          `${campo}.empresaPequenaDimension.poblacionMunicipio`
        )
        if (!POBLACIONES_PEQUENA_DIMENSION.has(pob as PoblacionPequenaDimension)) {
          throw new RangeError(
            `${campo}.empresaPequenaDimension.poblacionMunicipio: valor desconocido «${pob}»`
          )
        }
        empresaPequenaDimension = {
          sinAsalariados: true,
          poblacionMunicipio: pob as PoblacionPequenaDimension,
        }
      } else if (epd.sinAsalariados === false && epd.hastaDosAsalariados === true) {
        empresaPequenaDimension = {
          sinAsalariados: false,
          hastaDosAsalariados: true,
        }
      } else {
        throw new RangeError(`${campo}.empresaPequenaDimension: estructura inválida`)
      }
    }
    return {
      anexo: "anexo-ii",
      epigrafe: "673.2",
      exclusion: {
        ingresosAnioAnterior: aDecimal(
          exc.ingresosAnioAnterior,
          `${campo}.exclusion.ingresosAnioAnterior`
        ),
        ingresosConFacturaEmpresariosAnioAnterior: aDecimal(
          exc.ingresosConFacturaEmpresariosAnioAnterior,
          `${campo}.exclusion.ingresosConFacturaEmpresariosAnioAnterior`
        ),
        comprasAnioAnterior: aDecimal(
          exc.comprasAnioAnterior,
          `${campo}.exclusion.comprasAnioAnterior`
        ),
        personasEmpleadasAnioAnterior: aDecimal(
          exc.personasEmpleadasAnioAnterior,
          `${campo}.exclusion.personasEmpleadasAnioAnterior`
        ),
      },
      unidades: {
        personalAsalariado: aDecimal(
          uni.personalAsalariado,
          `${campo}.unidades.personalAsalariado`
        ),
        personalNoAsalariado: aDecimal(
          uni.personalNoAsalariado,
          `${campo}.unidades.personalNoAsalariado`
        ),
        potenciaElectricaKw: aDecimal(
          uni.potenciaElectricaKw,
          `${campo}.unidades.potenciaElectricaKw`
        ),
        mesas: aDecimal(uni.mesas, `${campo}.unidades.mesas`),
        longitudBarraMetros: aDecimal(
          uni.longitudBarraMetros,
          `${campo}.unidades.longitudBarraMetros`
        ),
        maquinasTipoA: aDecimal(
          uni.maquinasTipoA,
          `${campo}.unidades.maquinasTipoA`
        ),
        maquinasTipoB: aDecimal(
          uni.maquinasTipoB,
          `${campo}.unidades.maquinasTipoB`
        ),
      },
      minoracionIncentivosEmpleo: aDecimal(
        obj.minoracionIncentivosEmpleo,
        `${campo}.minoracionIncentivosEmpleo`
      ),
      minoracionAmortizacion: aDecimal(
        obj.minoracionAmortizacion,
        `${campo}.minoracionAmortizacion`
      ),
      empresaPequenaDimension,
      gastosExtraordinarios: aDecimal(
        obj.gastosExtraordinarios,
        `${campo}.gastosExtraordinarios`
      ),
      otrasPercepcionesEmpresariales: aDecimal(
        obj.otrasPercepcionesEmpresariales,
        `${campo}.otrasPercepcionesEmpresariales`
      ),
    }
  }
  throw new RangeError(
    `${campo}: datosObjetiva debe indicar anexo "anexo-i" o "anexo-ii" (epígrafes "721.2" o "673.2")`
  )
}

const hidratarModelo131 = (crudo: unknown, campo: string): Modelo131Corte2 => {
  const obj = aObjeto(crudo, campo)
  const rawTrimestres = aArray(obj.trimestres, `${campo}.trimestres`)
  if (rawTrimestres.length !== 4) {
    throw new RangeError(
      `${campo}.trimestres: debe contener exactamente 4 trimestres`
    )
  }
  if (obj.clase === "empresarial-modulos") {
    const hidratarTr = (
      tr: unknown,
      idx: number
    ): TrimestreModelo131Entrada => {
      const tObj = aObjeto(tr, `${campo}.trimestres[${idx}]`)
      return {
        retencionesTrimestre: aDecimal(
          tObj.retencionesTrimestre ?? 0,
          `${campo}.trimestres[${idx}].retencionesTrimestre`
        ),
        ...(tObj.ingresosTrimestre === undefined
          ? {}
          : {
              ingresosTrimestre: aDecimal(
                tObj.ingresosTrimestre,
                `${campo}.trimestres[${idx}].ingresosTrimestre`
              ),
            }),
      }
    }
    return {
      clase: "empresarial-modulos",
      rendimientoNetoDatosBase: aDecimal(
        obj.rendimientoNetoDatosBase,
        `${campo}.rendimientoNetoDatosBase`
      ),
      personasAsalariadasDatosBase: aEntero(
        obj.personasAsalariadasDatosBase,
        `${campo}.personasAsalariadasDatosBase`
      ),
      trimestres: [
        hidratarTr(rawTrimestres[0], 0),
        hidratarTr(rawTrimestres[1], 1),
        hidratarTr(rawTrimestres[2], 2),
        hidratarTr(rawTrimestres[3], 3),
      ],
      rendimientoEjercicioAnterior: hidratarRendimientoEjercicioAnterior(
        obj.rendimientoEjercicioAnterior,
        `${campo}.rendimientoEjercicioAnterior`
      ),
    }
  }
  if (obj.clase === "agricola-modulos") {
    const hidratarTr = (tr: unknown, idx: number) => {
      const tObj = aObjeto(tr, `${campo}.trimestres[${idx}]`)
      return {
        ingresosTrimestre: aDecimal(
          tObj.ingresosTrimestre,
          `${campo}.trimestres[${idx}].ingresosTrimestre`
        ),
        retencionesTrimestre: aDecimal(
          tObj.retencionesTrimestre ?? 0,
          `${campo}.trimestres[${idx}].retencionesTrimestre`
        ),
        ...(tObj.ingresosConRetencionTrimestre === undefined
          ? {}
          : {
              ingresosConRetencionTrimestre: aDecimal(
                tObj.ingresosConRetencionTrimestre,
                `${campo}.trimestres[${idx}].ingresosConRetencionTrimestre`
              ),
            }),
      }
    }
    return {
      clase: "agricola-modulos",
      trimestres: [
        hidratarTr(rawTrimestres[0], 0),
        hidratarTr(rawTrimestres[1], 1),
        hidratarTr(rawTrimestres[2], 2),
        hidratarTr(rawTrimestres[3], 3),
      ],
      rendimientoEjercicioAnterior: hidratarRendimientoEjercicioAnterior(
        obj.rendimientoEjercicioAnterior,
        `${campo}.rendimientoEjercicioAnterior`
      ),
      ...(obj.referenciaDispensa === undefined
        ? {}
        : {
            referenciaDispensa: hidratarReferenciaDispensa(
              obj.referenciaDispensa,
              `${campo}.referenciaDispensa`
            ),
          }),
    }
  }
  throw new RangeError(
    `${campo}.clase: debe ser "empresarial-modulos" o "agricola-modulos"`
  )
}

const hidratarActividadCorte2 = (
  crudo: unknown,
  campo: string
): ActividadCorte2 => {
  const obj = aObjeto(crudo, campo)
  const perfil = hidratarPerfilActividad(obj.perfil, `${campo}.perfil`)
  const enAtribucionRentas = aBooleano(
    obj.enAtribucionRentas ?? false,
    `${campo}.enAtribucionRentas`
  )
  const atribucionRentas = hidratarAtribucionRentas(
    obj.atribucionRentas,
    `${campo}.atribucionRentas`
  )
  const obtenidaEnCeutaMelilla =
    obj.obtenidaEnCeutaMelilla === undefined
      ? undefined
      : aBooleano(obj.obtenidaEnCeutaMelilla, `${campo}.obtenidaEnCeutaMelilla`)
  const reta = hidratarReta(obj.reta, `${campo}.reta`)

  const comunes = {
    perfil,
    enAtribucionRentas,
    ...(atribucionRentas === undefined ? {} : { atribucionRentas }),
    ...(obtenidaEnCeutaMelilla === undefined ? {} : { obtenidaEnCeutaMelilla }),
    reta,
  }

  if (obj.metodo === "objetiva") {
    const red = aObjeto(obj.reducciones, `${campo}.reducciones`)
    const actividad: ActividadObjetivaCorte2 = {
      ...comunes,
      metodo: "objetiva",
      datosObjetiva: hidratarDatosObjetiva(
        obj.datosObjetiva,
        `${campo}.datosObjetiva`
      ),
      reducciones: {
        rendimientoIrregular: aDecimal(
          red.rendimientoIrregular ?? 0,
          `${campo}.reducciones.rendimientoIrregular`
        ),
        irregularObtenidoDeFormaHabitual: aBooleano(
          red.irregularObtenidoDeFormaHabitual ?? false,
          `${campo}.reducciones.irregularObtenidoDeFormaHabitual`
        ),
      },
      modelo131: hidratarModelo131(obj.modelo131, `${campo}.modelo131`),
    }
    return actividad
  }

  if (
    obj.metodo === "directa-simplificada" ||
    obj.metodo === "directa-normal"
  ) {
    const actividad: ActividadDirectaCorte2 = {
      ...comunes,
      metodo: obj.metodo,
      datos: hidratarDatosActividadCorte2(obj.datos, `${campo}.datos`),
      reducciones: hidratarReduccionesDirecta(
        obj.reducciones,
        `${campo}.reducciones`
      ),
      modelo130: hidratarModelo130(obj.modelo130, `${campo}.modelo130`),
    }
    return actividad
  }

  throw new RangeError(
    `${campo}.metodo: debe ser "directa-simplificada", "directa-normal" u "objetiva"`
  )
}

const hidratarPagosACuentaCorte2 = (
  crudo: unknown,
  campo: string
): PagosACuentaCorte2 => {
  const obj = aObjeto(crudo, campo)
  let desgloseOtrasRetenciones: DesgloseOtrasRetencionesCorte2 | undefined
  if (obj.desgloseOtrasRetenciones !== undefined) {
    const des = aObjeto(
      obj.desgloseOtrasRetenciones,
      `${campo}.desgloseOtrasRetenciones`
    )
    desgloseOtrasRetenciones = {
      ...(des.capitalMobiliarioCentimos === undefined
        ? {}
        : {
            capitalMobiliarioCentimos: aEntero(
              des.capitalMobiliarioCentimos,
              `${campo}.desgloseOtrasRetenciones.capitalMobiliarioCentimos`
            ),
          }),
      ...(des.arrendamientosInmueblesUrbanosCentimos === undefined
        ? {}
        : {
            arrendamientosInmueblesUrbanosCentimos: aEntero(
              des.arrendamientosInmueblesUrbanosCentimos,
              `${campo}.desgloseOtrasRetenciones.arrendamientosInmueblesUrbanosCentimos`
            ),
          }),
      ...(des.gananciasPatrimonialesYPremiosCentimos === undefined
        ? {}
        : {
            gananciasPatrimonialesYPremiosCentimos: aEntero(
              des.gananciasPatrimonialesYPremiosCentimos,
              `${campo}.desgloseOtrasRetenciones.gananciasPatrimonialesYPremiosCentimos`
            ),
          }),
    }
  }
  return {
    retencionesTrabajoCentimos: aEntero(
      obj.retencionesTrabajoCentimos ?? 0,
      `${campo}.retencionesTrabajoCentimos`
    ),
    ...(obj.otrasRetencionesCentimos === undefined
      ? {}
      : {
          otrasRetencionesCentimos: aEntero(
            obj.otrasRetencionesCentimos,
            `${campo}.otrasRetencionesCentimos`
          ),
        }),
    ...(desgloseOtrasRetenciones === undefined
      ? {}
      : { desgloseOtrasRetenciones }),
  }
}

const hidratarHechosCorte2 = Effect.fn("cli.hidratarHechosCorte2")(function* (
  crudo: unknown
) {
  if (!esObjeto(crudo)) {
    return yield* new ErrorEntradaCli({
      motivo: "HechosInvalidos",
      detalle: "`declaracion.hechos` debe ser un objeto JSON.",
    })
  }
  const base = yield* hidratarHechosCorte1(crudo)
  const cierreDiferencial = yield* hidratarCierre(crudo.cierreDiferencial)
  return yield* Effect.try({
    try: (): HechosCorte2 => {
      const actividad = hidratarActividadCorte2(
        crudo.actividad,
        "declaracion.hechos.actividad"
      )
      const pagosACuenta = hidratarPagosACuentaCorte2(
        crudo.pagosACuenta ?? { retencionesTrabajoCentimos: 0 },
        "declaracion.hechos.pagosACuenta"
      )
      return {
        ...base,
        actividad,
        pagosACuenta,
        ...(Option.isSome(cierreDiferencial)
          ? { cierreDiferencial: cierreDiferencial.value }
          : {}),
      }
    },
    catch: (error) =>
      new ErrorEntradaCli({
        motivo: "ActividadInvalida",
        detalle: error instanceof Error ? error.message : String(error),
      }),
  })
})

/** Hidrata campos `Decimal` y `Option` dentro de `OpcionesCierreCuotaDiferencial`. */
const hidratarCierre = (
  crudo: unknown
): Effect.Effect<Option.Option<OpcionesCierreCuotaDiferencial>, ErrorEntradaCli> =>
  Effect.suspend(() => {
    if (crudo === undefined || crudo === null) {
      return Effect.succeed(Option.none())
    }
    if (!esObjeto(crudo)) {
      return Effect.fail(
        new ErrorEntradaCli({
          motivo: "CierreInvalido",
          detalle: "`cierre` debe ser un objeto JSON.",
        })
      )
    }
    try {
      const resultado: Record<string, unknown> = { ...crudo }
      if (esObjeto(crudo.maternidad)) {
        const mat = crudo.maternidad
        const hijos = Array.isArray(mat.hijos)
          ? mat.hijos.map((h, i) => {
              if (!esObjeto(h)) {
                throw new RangeError(`cierre.maternidad.hijos[${i}] inválido`)
              }
              return {
                ...h,
                cotizacionesPosterioresAlNacimiento: aDecimal(
                  h.cotizacionesPosterioresAlNacimiento ?? 0,
                  `cierre.maternidad.hijos[${i}].cotizacionesPosterioresAlNacimiento`
                ),
                gastosCustodia:
                  h.gastosCustodia === undefined || h.gastosCustodia === null
                    ? Option.none()
                    : Option.isOption(h.gastosCustodia)
                      ? h.gastosCustodia
                      : Option.some(h.gastosCustodia),
              }
            })
          : []
        resultado.maternidad = {
          ...mat,
          hijos,
          abonoAnticipadoPercibido: aDecimal(
            mat.abonoAnticipadoPercibido ?? 0,
            "cierre.maternidad.abonoAnticipadoPercibido"
          ),
        }
      }
      if (crudo.compensacionFiscalCapitalMobiliario !== undefined) {
        resultado.compensacionFiscalCapitalMobiliario = aDecimal(
          crudo.compensacionFiscalCapitalMobiliario,
          "cierre.compensacionFiscalCapitalMobiliario"
        )
      }
      if (crudo.retencionesRendimientosBonificados !== undefined) {
        resultado.retencionesRendimientosBonificados = aDecimal(
          crudo.retencionesRendimientosBonificados,
          "cierre.retencionesRendimientosBonificados"
        )
      }
      if (crudo.regularizacionAbonosDescendientesSinMinimo !== undefined) {
        resultado.regularizacionAbonosDescendientesSinMinimo = aDecimal(
          crudo.regularizacionAbonosDescendientesSinMinimo,
          "cierre.regularizacionAbonosDescendientesSinMinimo"
        )
      }
      if (crudo.regularizacionAbonosAscendientesSinMinimo !== undefined) {
        resultado.regularizacionAbonosAscendientesSinMinimo = aDecimal(
          crudo.regularizacionAbonosAscendientesSinMinimo,
          "cierre.regularizacionAbonosAscendientesSinMinimo"
        )
      }
      if (crudo.ajusteDiscrepanciaCriterio0669 !== undefined) {
        resultado.ajusteDiscrepanciaCriterio0669 = aDecimal(
          crudo.ajusteDiscrepanciaCriterio0669,
          "cierre.ajusteDiscrepanciaCriterio0669"
        )
      }
      return Effect.succeed(
        Option.some(resultado as OpcionesCierreCuotaDiferencial)
      )
    } catch (error) {
      return Effect.fail(
        new ErrorEntradaCli({
          motivo: "CierreInvalido",
          detalle: error instanceof Error ? error.message : String(error),
        })
      )
    }
  })

const hidratarTrabajo = (
  crudo: unknown
): Effect.Effect<TrabajoCorte1 | null, ErrorEntradaCli> =>
  Effect.suspend(() => {
    if (crudo === null || crudo === undefined) {
      return Effect.succeed(null)
    }
    if (!esObjeto(crudo)) {
      return Effect.fail(
        new ErrorEntradaCli({
          motivo: "TrabajoInvalido",
          detalle: "`hechos.trabajo` debe ser un objeto o null.",
        })
      )
    }
    const integroRes = Schema.decodeUnknownResult(Schema.Int)(
      crudo.rendimientoIntegroCentimos
    )
    if (Result.isFailure(integroRes)) {
      return Effect.fail(
        new ErrorEntradaCli({
          motivo: "TrabajoInvalido",
          detalle:
            "`trabajo.rendimientoIntegroCentimos` debe ser un entero exacto en céntimos.",
        })
      )
    }
    const gastosCrudos = crudo.gastos ?? {}
    const gastosRes = Schema.decodeUnknownResult(GastosTrabajoJsonSchema)(
      gastosCrudos
    )
    if (Result.isFailure(gastosRes)) {
      return Effect.fail(
        new ErrorEntradaCli({
          motivo: "TrabajoInvalido",
          detalle: `\`trabajo.gastos\` inválido: ${String(gastosRes.failure)}`,
        })
      )
    }
    const g = gastosRes.success
    const gastos: GastosTrabajoDeclarados = {
      cotizacionesSeguridadSocialCentimos:
        g.cotizacionesSeguridadSocialCentimos ?? 0,
      derechosPasivosCentimos: g.derechosPasivosCentimos ?? 0,
      colegiosHuerfanosCentimos: g.colegiosHuerfanosCentimos ?? 0,
      cuotasSindicalesCentimos: g.cuotasSindicalesCentimos ?? 0,
      colegioProfesionalObligatorioCentimos:
        g.colegioProfesionalObligatorioCentimos ?? 0,
      defensaJuridicaCentimos: g.defensaJuridicaCentimos ?? 0,
    }
    const irregularRes = Schema.decodeUnknownResult(Schema.Int)(
      crudo.irregularConReduccionCentimos ?? 0
    )
    if (Result.isFailure(irregularRes)) {
      return Effect.fail(
        new ErrorEntradaCli({
          motivo: "TrabajoInvalido",
          detalle:
            "`trabajo.irregularConReduccionCentimos` debe ser un entero exacto en céntimos.",
        })
      )
    }
    return Effect.succeed({
      rendimientoIntegroCentimos: integroRes.success,
      gastos,
      movilidadGeografica:
        (crudo.movilidadGeografica as TrabajoCorte1["movilidadGeografica"]) ??
        sinMovilidad,
      discapacidadTrabajadorActivo:
        (crudo.discapacidadTrabajadorActivo as DiscapacidadFiscal) ??
        sinDiscapacidad,
      atribucionIncrementos:
        (crudo.atribucionIncrementos as TrabajoCorte1["atribucionIncrementos"]) ??
        todoElTrabajo,
      prolongacionActividadLaboral:
        typeof crudo.prolongacionActividadLaboral === "boolean"
          ? crudo.prolongacionActividadLaboral
          : false,
      irregularConReduccionCentimos: irregularRes.success,
      obtenidoEnCeutaMelilla:
        typeof crudo.obtenidoEnCeutaMelilla === "boolean"
          ? crudo.obtenidoEnCeutaMelilla
          : false,
    })
  })

const hidratarHechosCorte1 = Effect.fn("cli.hidratarHechosCorte1")(function* (
  crudo: unknown
) {
  if (!esObjeto(crudo)) {
    return yield* new ErrorEntradaCli({
      motivo: "HechosInvalidos",
      detalle: "`hechos` debe ser un objeto JSON.",
    })
  }

  const ejercicioRes = Schema.decodeUnknownResult(AnioFiscalSchema)(
    crudo.ejercicio
  )
  if (Result.isFailure(ejercicioRes)) {
    return yield* new ErrorEntradaCli({
      motivo: "EjercicioInvalido",
      detalle: `\`hechos.ejercicio\` debe ser un ejercicio fiscal soportado (2012–2026).`,
    })
  }
  const ejercicio: AnioFiscal = ejercicioRes.success

  const residenciaRes = Schema.decodeUnknownResult(ResidenciaSchema)(
    crudo.residencia
  )
  if (Result.isFailure(residenciaRes)) {
    return yield* new ErrorEntradaCli({
      motivo: "ResidenciaInvalida",
      detalle: `\`hechos.residencia\` no es una comunidad autónoma de régimen común soportada.`,
    })
  }
  const residencia: Residencia = residenciaRes.success

  if (!esObjeto(crudo.contribuyente)) {
    return yield* new ErrorEntradaCli({
      motivo: "ContribuyenteInvalido",
      detalle: "`hechos.contribuyente` es obligatorio y debe contener `edad`.",
    })
  }
  const edadRes = Schema.decodeUnknownResult(
    Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
  )(crudo.contribuyente.edad)
  if (Result.isFailure(edadRes)) {
    return yield* new ErrorEntradaCli({
      motivo: "ContribuyenteInvalido",
      detalle: "`hechos.contribuyente.edad` debe ser un entero no negativo.",
    })
  }

  const trabajo = yield* hidratarTrabajo(crudo.trabajo)

  const aportacionesRes = Schema.decodeUnknownResult(Schema.Int)(
    crudo.aportacionesPrevisionSocialCentimos ?? 0
  )
  if (Result.isFailure(aportacionesRes)) {
    return yield* new ErrorEntradaCli({
      motivo: "AportacionesInvalidas",
      detalle:
        "`hechos.aportacionesPrevisionSocialCentimos` debe ser un entero exacto en céntimos.",
    })
  }

  const hechos: HechosCorte1 = {
    ejercicio,
    residencia,
    devengo:
      (crudo.devengo as HechosCorte1["devengo"] | undefined) ??
      DEVENGO_ORDINARIO,
    contribuyente: {
      edad: edadRes.success,
      discapacidad:
        (crudo.contribuyente.discapacidad as DiscapacidadFiscal | undefined) ??
        sinDiscapacidad,
    },
    trabajo,
    capitalInmobiliario:
      (crudo.capitalInmobiliario as HechosCorte1["capitalInmobiliario"]) ?? [],
    capitalMobiliario:
      (crudo.capitalMobiliario as HechosCorte1["capitalMobiliario"]) ?? [],
    transmisiones:
      (crudo.transmisiones as HechosCorte1["transmisiones"]) ?? [],
    gananciasNoTransmision:
      (crudo.gananciasNoTransmision as HechosCorte1["gananciasNoTransmision"]) ??
      [],
    saldosPendientesGananciasAhorro:
      (crudo.saldosPendientesGananciasAhorro as HechosCorte1["saldosPendientesGananciasAhorro"]) ??
      [],
    descendientes:
      (crudo.descendientes as HechosCorte1["descendientes"]) ?? [],
    ascendientes: (crudo.ascendientes as HechosCorte1["ascendientes"]) ?? [],
    aportacionesPrevisionSocialCentimos: aportacionesRes.success,
    anualidadesAlimentosHijos:
      (crudo.anualidadesAlimentosHijos as HechosCorte1["anualidadesAlimentosHijos"]) ??
      null,
    ceutaMelilla:
      (crudo.ceutaMelilla as HechosCorte1["ceutaMelilla"]) ?? null,
    ...(crudo.previsionSocial === undefined
      ? {}
      : {
          previsionSocial: crudo.previsionSocial as NonNullable<
            HechosCorte1["previsionSocial"]
          >,
        }),
    ...(crudo.pendientesBases === undefined
      ? {}
      : {
          pendientesBases: crudo.pendientesBases as NonNullable<
            HechosCorte1["pendientesBases"]
          >,
        }),
    ...(crudo.deduccionesEstatales === undefined
      ? {}
      : {
          deduccionesEstatales: crudo.deduccionesEstatales as NonNullable<
            HechosCorte1["deduccionesEstatales"]
          >,
        }),
    ...(crudo.circunstanciasAutonomicas === undefined
      ? {}
      : {
          circunstanciasAutonomicas:
            crudo.circunstanciasAutonomicas as NonNullable<
              HechosCorte1["circunstanciasAutonomicas"]
            >,
        }),
    ...(crudo.deduccionesAutonomicas2025 === undefined
      ? {}
      : {
          deduccionesAutonomicas2025:
            crudo.deduccionesAutonomicas2025 as NonNullable<
              HechosCorte1["deduccionesAutonomicas2025"]
            >,
        }),
  }

  return hechos
})

const hidratarPagosACuenta = (
  crudo: unknown
): Effect.Effect<ReadonlyArray<PagoACuentaDeclarado>, ErrorEntradaCli> =>
  Effect.suspend(() => {
    if (crudo === undefined || crudo === null) {
      return Effect.succeed([])
    }
    if (!Array.isArray(crudo)) {
      return Effect.fail(
        new ErrorEntradaCli({
          motivo: "PagosInvalidos",
          detalle: "`pagosACuenta` debe ser un array.",
        })
      )
    }
    const lista: Array<PagoACuentaDeclarado> = []
    for (const [i, item] of crudo.entries()) {
      const parsed = Schema.decodeUnknownResult(PagoACuentaJsonSchema)(item)
      if (Result.isFailure(parsed)) {
        return Effect.fail(
          new ErrorEntradaCli({
            motivo: "PagosInvalidos",
            detalle: `pagosACuenta[${i}] inválido: ${String(parsed.failure)}`,
          })
        )
      }
      lista.push({
        clase: parsed.success.clase as PagoACuentaDeclarado["clase"],
        importe: new Decimal(parsed.success.importe),
        origen: parsed.success.origen ?? `certificado-${i + 1}`,
      })
    }
    return Effect.succeed(lista)
  })

export const decodificarTextoJsonEstricto = (
  texto: string,
  etiqueta: string
): Effect.Effect<unknown, ErrorEntradaCli> => {
  const parsed = leerJsonEstricto(texto)
  if (Result.isFailure(parsed)) {
    const err = parsed.failure
    return Effect.fail(
      new ErrorEntradaCli({
        motivo: "JsonInvalido",
        detalle:
          err._tag === "ClaveDuplicada"
            ? `${etiqueta}: clave duplicada «${err.clave}» en ${err.puntero || "/"}`
            : `${etiqueta}: ${err.motivo} (posición ${err.posicion})`,
      })
    )
  }
  return Effect.succeed(parsed.success)
}

/**
 * Parsea un objeto JSON desconocido en `EntradaLiquidacionAnualUnificada`.
 * Acepta tanto `{ declaracion: { _tag: "General" | "ConActividad", ... }, cierre? }`
 * como la forma abreviada `{ hechos, pagosACuenta?, cierre? }`.
 */
export const parsearEntradaLiquidacionObjeto = Effect.fn(
  "cli.parsearEntradaLiquidacionObjeto"
)(function* (objeto: unknown) {
  if (!esObjeto(objeto)) {
    return yield* new ErrorEntradaCli({
      motivo: "EntradaInvalida",
      detalle: "La entrada de liquidación debe ser un objeto JSON.",
    })
  }

  const cierre = yield* hidratarCierre(objeto.cierre)
  const campoCierre = Option.isSome(cierre) ? { cierre: cierre.value } : {}

  if (esObjeto(objeto.declaracion)) {
    const decl = objeto.declaracion
    if (decl._tag === "ConActividad") {
      const hechosCorte2 = yield* hidratarHechosCorte2(decl.hechos)
      return {
        declaracion: {
          _tag: "ConActividad",
          hechos: hechosCorte2,
        },
        ...campoCierre,
      } satisfies EntradaLiquidacionAnualUnificada
    }

    const hechos = yield* hidratarHechosCorte1(decl.hechos)
    const pagosACuenta = yield* hidratarPagosACuenta(decl.pagosACuenta)
    return {
      declaracion: {
        _tag: "General",
        hechos,
        pagosACuenta,
      },
      ...campoCierre,
    } satisfies EntradaLiquidacionAnualUnificada
  }

  if (objeto.hechos !== undefined) {
    const hechos = yield* hidratarHechosCorte1(objeto.hechos)
    const pagosACuenta = yield* hidratarPagosACuenta(objeto.pagosACuenta)
    return {
      declaracion: {
        _tag: "General",
        hechos,
        pagosACuenta,
      },
      ...campoCierre,
    } satisfies EntradaLiquidacionAnualUnificada
  }

  return yield* new ErrorEntradaCli({
    motivo: "EntradaInvalida",
    detalle:
      "La entrada debe contener `declaracion` o `hechos` (objeto JSON de hechos fiscales).",
  })
})

export const parsearEntradaLiquidacionJson = Effect.fn(
  "cli.parsearEntradaLiquidacionJson"
)(function* (texto: string) {
  const objeto = yield* decodificarTextoJsonEstricto(texto, "liquidar")
  return yield* parsearEntradaLiquidacionObjeto(objeto)
})

/**
 * Parsea un objeto JSON para `auditar`: acepta
 * `{ entrada, declaracionExterna }`, `{ declaracion, cierre?, declaracionExterna }`
 * o `{ hechos, pagosACuenta?, cierre?, declaracionExterna }`.
 */
export const parsearEntradaAuditoriaObjeto = Effect.fn(
  "cli.parsearEntradaAuditoriaObjeto"
)(function* (objeto: unknown) {
  if (!esObjeto(objeto)) {
    return yield* new ErrorEntradaCli({
      motivo: "EntradaAuditoriaInvalida",
      detalle: "La entrada de auditoría debe ser un objeto JSON.",
    })
  }

  const declaracionExterna =
    objeto.declaracionExterna ?? objeto.externa ?? objeto.declaracion_externa
  if (declaracionExterna === undefined) {
    return yield* new ErrorEntradaCli({
      motivo: "FaltaDeclaracionExterna",
      detalle:
        "Falta el campo `declaracionExterna` (con `casillas` y/o `hitos` de la declaración a contrastar).",
    })
  }

  const fuenteEntrada =
    objeto.entrada !== undefined
      ? objeto.entrada
      : {
          ...(objeto.declaracion === undefined
            ? {}
            : { declaracion: objeto.declaracion }),
          ...(objeto.hechos === undefined ? {} : { hechos: objeto.hechos }),
          ...(objeto.pagosACuenta === undefined
            ? {}
            : { pagosACuenta: objeto.pagosACuenta }),
          ...(objeto.cierre === undefined ? {} : { cierre: objeto.cierre }),
        }

  const entrada = yield* parsearEntradaLiquidacionObjeto(fuenteEntrada)

  return {
    entrada,
    declaracionExterna,
  } satisfies EntradaAuditoriaDeclaracion
})

export const parsearEntradaAuditoriaJson = Effect.fn(
  "cli.parsearEntradaAuditoriaJson"
)(function* (texto: string) {
  const objeto = yield* decodificarTextoJsonEstricto(texto, "auditar")
  return yield* parsearEntradaAuditoriaObjeto(objeto)
})
