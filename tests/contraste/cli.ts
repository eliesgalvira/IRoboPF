// Script entry point: escribe el informe o las líneas base en disco.
// @effect-diagnostics effect/nodeBuiltinImport:off
// @effect-diagnostics effect/globalConsole:off
import { writeFileSync } from "node:fs"

import { contrastarSuite, MOTOR_LEGACY } from "./contrastar"
import { informeCorte1 } from "./informe-corte1"
import { lineaBase } from "./linea-base"
import { informeMarkdown } from "./matriz"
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
import { cargarSuites, rutaLineaBaseCorte1 } from "./suites"

const opcion = (nombre: string) => {
  const indice = process.argv.indexOf(nombre)
  return indice === -1 ? undefined : process.argv[indice + 1]
}

const escribirOMostrar = (texto: string) => {
  const salida = opcion("--salida")
  if (salida === undefined) {
    process.stdout.write(texto)
  } else {
    writeFileSync(salida, texto)
    console.log(`Informe → ${salida}`)
  }
}

const suites = cargarSuites().map((enDisco) => ({
  ...enDisco,
  resultados: contrastarSuite(enDisco.suite),
}))
const orden = process.argv[2]

if (orden === "informe") {
  escribirOMostrar(
    informeMarkdown(suites, {
      motor: opcion("--motor") ?? "árbol de trabajo",
    })
  )
} else if (orden === "corte1") {
  // Un informe por suite, en un único documento: Open (verdad) primero.
  escribirOMostrar(
    suites
      .map(({ suite, resultados }) =>
        informeCorte1({
          suite,
          antes: resultados,
          despues: contrastarSuite(suite, MOTOR_CORTE1),
          empatesMotor: empatesMotorCorte1(suite.casos),
          catalogo: { identidad: IDENTIDAD_CATALOGO, corte: CORTE_CATALOGO },
        })
      )
      .join("\n")
  )
} else if (orden === "terminado") {
  // El Corte 1 se juzga con su motor; la línea base del anterior queda a la vista.
  const cobertura = await coberturaCatalogo()
  const legacy = matrizTerminado({ cobertura, suites })
  const corte1 = matrizTerminado({
    cobertura,
    suites: suites.map(({ suite }) => ({
      suite,
      resultados: contrastarSuite(suite, MOTOR_CORTE1),
    })),
  })
  escribirOMostrar(
    matrizTerminadoMarkdown(corte1, {
      motor: MOTOR_CORTE1.nombre,
      lineasBase: [
        { motor: MOTOR_LEGACY.nombre, matriz: legacy },
        { motor: MOTOR_CORTE1.nombre, matriz: corte1 },
      ],
    })
  )
} else if (orden === "linea-base") {
  for (const { suite, carpeta, rutaLineaBase, resultados } of suites) {
    writeFileSync(
      rutaLineaBase,
      `${JSON.stringify(lineaBase(resultados), null, 2)}\n`
    )
    console.log(`${suite.nombre}: línea base → ${rutaLineaBase}`)
    const rutaCorte1 = rutaLineaBaseCorte1(carpeta)
    writeFileSync(
      rutaCorte1,
      `${JSON.stringify(lineaBase(contrastarSuite(suite, MOTOR_CORTE1)), null, 2)}\n`
    )
    console.log(`${suite.nombre}: línea base del Corte 1 → ${rutaCorte1}`)
  }
} else {
  console.error(
    "Uso: bun tests/contraste/cli.ts informe [--salida <ruta>] [--motor <revisión>] | corte1 [--salida <ruta>] | terminado [--salida <ruta>] | linea-base"
  )
  process.exit(2)
}
