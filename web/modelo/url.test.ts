/**
 * La URL dice el caso de partida y lo que el ciudadano ha cambiado: abrirla
 * otra vez tiene que dar los mismos hechos que se estaban viendo.
 */
import { describe, expect, it } from "vitest"

import {
  type Caso,
  alternarDespliegue,
  conEjercicio,
  escribirCampo,
  hechosDe,
} from "./caso"
import { casoInicial } from "./casos"
import {
  cambiosDelCaso,
  casoDeUrl,
  escribirFragmento,
  leerFragmento,
} from "./url"

const fragmentoDe = (caso: Caso) =>
  escribirFragmento({
    ...leerFragmento(""),
    caso: caso.id,
    ...cambiosDelCaso(caso),
  })

const alVolverAAbrir = (caso: Caso) =>
  casoDeUrl(leerFragmento(fragmentoDe(caso)))

const hijos = (caso: Caso, numero: bigint) =>
  escribirCampo(caso, "hijos", numero)

describe("ida y vuelta del caso por la URL", () => {
  it("quitar un hijo y volver a ponerlo deja los hijos con que se cargó el caso", () => {
    // Los dos hijos de este caso computan por entero a un solo progenitor: no son los que añade la hoja.
    const plan = casoInicial("plan")
    const deVuelta = hijos(hijos(plan, 1n), 2n)
    expect(hechosDe(deVuelta.entrada).descendientes).toEqual(
      hechosDe(plan.entrada).descendientes
    )
    expect(fragmentoDe(deVuelta)).toBe(fragmentoDe(plan))
  })

  it.each([
    ["un hijo menos", (c: Caso) => hijos(c, 1n)],
    ["un hijo más", (c: Caso) => hijos(c, 3n)],
    [
      "los hijos quitados y vueltos a añadir",
      (c: Caso) => alternarDespliegue(alternarDespliegue(c, "hijos"), "hijos"),
    ],
    [
      "un hijo más y otro ejercicio",
      (c: Caso) => conEjercicio(hijos(c, 3n), 2019),
    ],
    [
      "otro ejercicio y después un hijo más",
      (c: Caso) => hijos(conEjercicio(c, 2019), 3n),
    ],
  ])("el caso con hijos propios y %s se abre igual", (_nombre, cambiar) => {
    const caso = cambiar(casoInicial("plan"))
    expect(hechosDe(alVolverAAbrir(caso).entrada)).toEqual(
      hechosDe(caso.entrada)
    )
  })

  it("un sueldo al que se añaden dos hijos y se cambia de año se abre igual", () => {
    const caso = conEjercicio(hijos(casoInicial("sueldo"), 2n), 2021)
    expect(hechosDe(alVolverAAbrir(caso).entrada)).toEqual(
      hechosDe(caso.entrada)
    )
  })
})
