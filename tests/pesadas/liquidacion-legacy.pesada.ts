// @effect-diagnostics effect/processEnv:off
import { layer } from "@effect/vitest"

import { CatalogoNormativo } from "../../lib/catalogo/catalogo-normativo"
import type { AnioFiscal } from "../../lib/dominio/normativa/anio-fiscal"
import { compararConDetalleAnual } from "../helpers/liquidacion-legacy"

const anio = Number(process.env.ANIO_LEGACY) as AnioFiscal

layer(CatalogoNormativo.layer)("liquidación legacy", (it) => {
  it.effect(`${anio}: coincide con el detalle anual euro a euro`, () =>
    compararConDetalleAnual(anio, 1)
  )
})
