// Script entry point: escribe el informe o las líneas base en disco.
// @effect-diagnostics effect/nodeBuiltinImport:off
// @effect-diagnostics effect/globalConsole:off
import { writeFileSync } from "node:fs"

import { contrastarSuite } from "./contrastar"
import { informeCorte1 } from "./informe-corte1"
import { lineaBase, serializarLineaBase } from "./linea-base"
import {
  coberturaCatalogo,
  matrizTerminado,
  matrizTerminadoMarkdown,
} from "./matriz-terminado"
import {
  CORTE_CATALOGO,
  empatesMotorCorte1,
  IDENTIDAD_CATALOGO,
  MOTOR_CORTE1,
} from "./motor-corte1"
import { cargarSuites } from "./suites"

const escribirOMostrar = (texto: string) => {
  const indice = process.argv.indexOf("--salida")
  const salida = indice === -1 ? undefined : process.argv[indice + 1]
  if (salida === undefined) {
    process.stdout.write(texto)
  } else {
    writeFileSync(salida, texto)
    console.log(`Informe → ${salida}`)
  }
}

const suites = cargarSuites().map((enDisco) => ({
  ...enDisco,
  resultados: contrastarSuite(enDisco.suite, MOTOR_CORTE1),
}))
const orden = process.argv[2]

if (orden === "corte1") {
  // Un informe por suite, en un único documento: Open (verdad) primero.
  escribirOMostrar(
    suites
      .map(({ suite, resultados }) =>
        informeCorte1({
          suite,
          resultados,
          empatesMotor: empatesMotorCorte1(suite.casos),
          catalogo: { identidad: IDENTIDAD_CATALOGO, corte: CORTE_CATALOGO },
        })
      )
      .join("\n")
  )
} else if (orden === "terminado") {
  escribirOMostrar(
    matrizTerminadoMarkdown(
      matrizTerminado({ cobertura: await coberturaCatalogo(), suites }),
      { motor: MOTOR_CORTE1.nombre }
    )
  )
} else if (orden === "linea-base") {
  for (const { suite, rutaLineaBase, resultados } of suites) {
    writeFileSync(rutaLineaBase, serializarLineaBase(lineaBase(resultados)))
    console.log(`${suite.nombre}: línea base → ${rutaLineaBase}`)
  }
} else {
  console.error(
    "Uso: bun tests/contraste/cli.ts corte1 [--salida <ruta>] | terminado [--salida <ruta>] | linea-base"
  )
  process.exit(2)
}
