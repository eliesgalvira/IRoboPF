// @effect-diagnostics effect/strictEffectProvide:off
import { Effect, Schema } from "effect"
import { assert, describe, expect, it, layer } from "@effect/vitest"

import {
  CatalogoNormativo,
  SinCobertura,
} from "../lib/catalogo/catalogo-normativo"
import { compilarCatalogo } from "../lib/catalogo/compilar"
import type { Consulta, Rama, Resolucion } from "../lib/catalogo/consulta"
import datosTarifasMinimos from "../lib/catalogo/datos/tarifas-minimos-2012-2026.json"
import { cuotaEscala } from "../lib/catalogo/escala"
import {
  type Aplicacion,
  CatalogoSerializado,
  type FechaCivil,
  type Regla,
} from "../lib/catalogo/esquema"
import {
  esFinAbierto,
  esVacioInicial,
  leerImportePublicado,
} from "../lib/catalogo/literal"

const fecha = (valor: string) => valor as FechaCivil

const resolver = (consulta: Consulta) =>
  Effect.gen(function* () {
    const catalogo = yield* CatalogoNormativo
    return yield* catalogo.consultar(consulta)
  })

const determinada = (resolucion: Resolucion) => {
  assert(
    resolucion._tag === "Determinada",
    `se esperaba Determinada: ${resolucion._tag}`
  )
  return resolucion
}

const condicionada = (resolucion: Resolucion) => {
  assert(
    resolucion._tag === "Condicionada",
    `se esperaba Condicionada: ${resolucion._tag}`
  )
  return resolucion
}

const aplicable = (rama: Rama): Regla => {
  assert(rama._tag === "Aplicable", `se esperaba Aplicable: ${rama._tag}`)
  return rama.regla.regla
}

// Cuota exacta, sin cuantizar, o la etiqueta del resultado que no la tiene.
const cuota = (regla: Regla, base: string) => {
  assert(regla._tag === "Escala")
  const resultado = cuotaEscala(regla, base)
  return resultado._tag === "Exacta"
    ? resultado.valor.toFixed()
    : resultado._tag
}

const minimoContribuyente = (regla: Regla) => {
  assert(regla._tag === "Minimos")
  return regla.cuantias["contribuyente.general"]
}

layer(CatalogoNormativo.layer)(
  "catálogo de tarifas y mínimos 2012–2026",
  (it) => {
    it.effect(
      "cubre las 270 celdas al devengo ordinario y todos los devengos anticipados sin pendientes",
      () =>
        Effect.gen(function* () {
          const { cobertura, corte } = yield* CatalogoNormativo

          expect(corte).toBe("2026-11-29")
          expect(cobertura.resumen).toEqual({
            celdas: 270,
            completasAlDevengoOrdinario: 270,
            incompletasAlDevengoOrdinario: 0,
            provisionales: 18,
            pendientesLocalizados: 0,
          })
          expect(
            cobertura.celdas
              .filter((c) => c.devengoOrdinario === "incompleta")
              .map((c) => `${c.jurisdiccion} ${c.ejercicio}`)
          ).toEqual([])
          expect(
            new Set(
              cobertura.celdas
                .filter((c) => c.cierre._tag === "ProvisionalAlCorte")
                .map((c) => c.ejercicio)
            )
          ).toEqual(new Set([2026]))
          expect(
            cobertura.celdas.flatMap((c) =>
              c.pendientes.map(
                (p) => `${c.jurisdiccion} ${c.ejercicio} ${p._tag}`
              )
            )
          ).toEqual([])
        })
    )

    it.effect(
      "falla en cerrado fuera del ámbito y cubre las tres vigencias de Valencia 2012",
      () =>
        Effect.gen(function* () {
          const fuera = [
            {
              residencia: "madrid",
              gravamen: "estatal",
              componente: "escala-general",
              devengo: fecha("2011-12-31"),
            },
            {
              residencia: "madrid",
              gravamen: "autonomico",
              componente: "minimos",
              devengo: fecha("2027-01-01"),
            },
          ] as const
          for (const consulta of fuera) {
            const error = yield* Effect.flip(resolver(consulta))
            expect(error).toBeInstanceOf(SinCobertura)
            expect(error.devengo).toBe(consulta.devengo)
          }

          // Comunitat Valenciana 2012: tres vigencias reales sin huecos ni solapes:
          // - 2012-01-01..2012-01-09: art. 2 Ley 13/1997 (BOE-A-2010-1279, 11,90 % inicial)
          // - 2012-01-10..2012-12-30: DA 12.ª v1 Decreto-ley 1/2012 (BOE-A-2012-90000, 12 % inicial)
          // - 2012-12-31: DA 12.ª v2 art. 65 Ley 10/2012 (BOE-A-2013-663, 12 % inicial con 8 tramos)
          const valenciaEn = (devengo: string) =>
            resolver({
              residencia: "comunitat-valenciana",
              gravamen: "autonomico",
              componente: "escala-general",
              devengo: fecha(devengo),
            })

          const antesDl = aplicable(determinada(yield* valenciaEn("2012-01-09")).rama)
          const dl1 = aplicable(determinada(yield* valenciaEn("2012-01-10")).rama)
          const dl1Fin = aplicable(determinada(yield* valenciaEn("2012-12-30")).rama)
          const ley10 = aplicable(determinada(yield* valenciaEn("2012-12-31")).rama)

          expect(antesDl.id).toBe("escala:BOE-A-1998-8202:a2:BOE-A-2010-1279:t1")
          expect(dl1.id).toBe(
            "escala:BOE-A-1998-8202:daduodecima:BOE-A-2012-90000:t1"
          )
          expect(dl1Fin.id).toBe(dl1.id)
          expect(ley10.id).toBe(
            "escala:BOE-A-1998-8202:daduodecima:BOE-A-2013-663:t1"
          )
          expect(cuota(antesDl, "10000")).toBe("1190")
          expect(cuota(dl1, "10000")).toBe("1200")
          expect(cuota(ley10, "10000")).toBe("1200")
          // En 175.000,20 €, el DOGV del DL 1/2012 y la Ley 10/2012 imprimen 34.733,36 €;
          // el texto consolidado del BOE, 34.733,20 €.
          expect(cuota(dl1, "175000.2")).toBe("34733.36")
          expect(cuota(ley10, "175000.2")).toBe("34733.36")
        })
    )

    it.effect(
      "reproduce la cláusula final de Murcia 2022 sobre 60.000 € sin extender la tabla",
      () =>
        Effect.gen(function* () {
          const { rama } = determinada(
            yield* resolver({
              residencia: "murcia",
              gravamen: "autonomico",
              componente: "escala-general",
              devengo: fecha("2022-12-31"),
            })
          )
          const escala = aplicable(rama)
          // 4.142,62 + 24.606 × 18,22 % en la tabla; 8.716,67 + exceso × 22,70 %
          // en la cláusula.
          expect(cuota(escala, "60000")).toBe("8625.8332")
          expect(cuota(escala, "60000.01")).toBe("8716.67227")
          expect(cuota(escala, "60001")).toBe("8716.897")

          assert(rama._tag === "Aplicable")
          const clausula = rama.regla.procedencia.find(
            (p) =>
              p.evidencia.localizador._tag === "Bloque" &&
              p.evidencia.localizador.parrafo === "cláusula final"
          )
          assert(clausula !== undefined)
          expect(clausula.evidencia.literal).toContain("8.716,67 euros")
          expect(clausula.edicion.documentoSha256).toBe(
            clausula.evidencia.documentoSha256
          )
          expect(clausula.edicion.url).toMatch(/^https:\/\/www\.boe\.es\//)
        })
    )

    it.effect(
      "resuelve la cuota adjudicada «1.120.50» → 1.120,50 € de Canarias 2019 conservando el literal primario",
      () =>
        Effect.gen(function* () {
          const { rama } = determinada(
            yield* resolver({
              residencia: "canarias",
              gravamen: "autonomico",
              componente: "escala-general",
              devengo: fecha("2019-12-31"),
            })
          )
          const escala = aplicable(rama)
          expect(cuota(escala, "12000")).toBe("1080")
          expect(cuota(escala, "12450")).toBe("1120.5")
          expect(cuota(escala, "12450.01")).toBe("1120.5")
          // 1.120,50 + (15.000 − 12.450,01) × 11,5 % = 1.413,74885.
          expect(cuota(escala, "15000")).toBe("1413.74885")
          expect(cuota(escala, "20000")).toBe("2046.0706")
          // Tabla «desde»: 12.450,00 y 12.450,01 son contiguos solo en céntimos.
          expect(cuota(escala, "12450.005")).toBe("BaseSinSegmento")

          assert(escala._tag === "Escala")
          const segmento = escala.segmentos[1]
          assert(
            segmento !== undefined && segmento.anclaje._tag === "Publicado"
          )
          expect(segmento.anclaje.valor).toBe("1120.5")
          expect(segmento.anclaje.literal).toBe("1.120.50")
          assert(rama._tag === "Aplicable")
          const fila = rama.regla.procedencia.find(
            (p) => p.evidencia.id === segmento.evidencia
          )
          // Página identificada, recorte sin región ni huella: pendiente.
          expect(fila?.evidencia.facsimil).toMatchObject({
            estado: "pendiente",
            documentoSha256:
              "87c917ba42b7c81ba5fffa1d16a0155844b4c70ad96148d78e47f2613845dbb2",
            localizador: {
              _tag: "Pagina",
              paginaImpresa: 46085,
              paginaPdf: 137,
            },
          })
          expect(fila?.evidencia.facsimil).not.toHaveProperty("recorte")
        })
    )

    it.effect(
      "usa el anclaje publicado en Canarias 2015 y el derivado en el ahorro estatal 2012",
      () =>
        Effect.gen(function* () {
          const canarias = aplicable(
            determinada(
              yield* resolver({
                residencia: "canarias",
                gravamen: "autonomico",
                componente: "escala-general",
                devengo: fecha("2015-12-31"),
              })
            ).rama
          )
          expect(cuota(canarias, "17707.21")).toBe("1813.61")

          // Escala de dos columnas: 6.000 × 9,5 % = 570, sin cuota impresa.
          const ahorro = determinada(
            yield* resolver({
              residencia: "aragon",
              gravamen: "estatal",
              componente: "escala-ahorro",
              devengo: fecha("2012-12-31"),
            })
          )
          const escala = aplicable(ahorro.rama)
          assert(escala._tag === "Escala")
          expect(escala.segmentos[1]?.anclaje).toEqual({
            _tag: "Derivado",
            valor: "570",
            operacion: "integracion-de-marginales",
          })
          expect(cuota(escala, "6000")).toBe("570")
          expect(cuota(escala, "6000.01")).toBe("570.00105")
        })
    )

    it.effect(
      "consigna el gravamen complementario de la DA 35.ª como adición solo en 2012–2014",
      () =>
        Effect.gen(function* () {
          for (const ejercicio of [2012, 2013, 2014]) {
            const { adiciones } = determinada(
              yield* resolver({
                residencia: "galicia",
                gravamen: "estatal",
                componente: "escala-general",
                devengo: fecha(`${ejercicio}-12-31`),
              })
            )
            expect(adiciones).toHaveLength(1)
            const complemento = adiciones[0]
            assert(complemento?._tag === "Aplicable")
            expect(complemento.regla.aplicacion.funcion).toBe("adicion")
            // 132,80 + (20.000 − 17.707,20) × 2 %
            expect(cuota(aplicable(complemento), "20000")).toBe("178.656")
          }
          const { adiciones } = determinada(
            yield* resolver({
              residencia: "galicia",
              gravamen: "estatal",
              componente: "escala-general",
              devengo: fecha("2015-12-31"),
            })
          )
          expect(adiciones).toEqual([])
        })
    )

    it.effect(
      "devuelve las dos ramas de Galicia 2014 partidas por la base liquidable general",
      () =>
        Effect.gen(function* () {
          const resolucion = condicionada(
            yield* resolver({
              residencia: "galicia",
              gravamen: "autonomico",
              componente: "escala-general",
              devengo: fecha("2014-12-31"),
            })
          )
          expect(resolucion.magnitud).toBe("base-liquidable-general")
          expect(resolucion.limite).toBe("17707.2")
          // Tipo único del 11,5 % hasta el límite; escala general por encima.
          expect(cuota(aplicable(resolucion.hasta), "17707.2")).toBe("2036.328")
          expect(cuota(aplicable(resolucion.superiorA), "17707.21")).toBe(
            "2124.8614"
          )
        })
    )

    it.effect("elige la escala de Baleares 2015 por la fecha de devengo", () =>
      Effect.gen(function* () {
        const escalaAl = (devengo: string) =>
          resolver({
            residencia: "illes-balears",
            gravamen: "autonomico",
            componente: "escala-general",
            devengo: fecha(devengo),
          }).pipe(Effect.map((r) => aplicable(determinada(r).rama)))
        // Fallecimiento el 30-12: redacción de 2015 (último tramo 75.000 € al
        // 21,5 %). Devengo del 31-12: Ley 12/2015 (175.000 € al 25 %).
        expect(cuota(yield* escalaAl("2015-12-30"), "200000")).toBe("38927.5")
        expect(cuota(yield* escalaAl("2015-12-31"), "200000")).toBe("41840")
      })
    )

    it.effect(
      "aplica el mínimo de 6.105 € de Cataluña 2021 antes de la STC 186/2021 (FJ 3 D) y 5.550 € desde su publicación",
      () =>
        Effect.gen(function* () {
          const consulta = {
            residencia: "catalunya",
            gravamen: "autonomico",
            componente: "minimos",
          } as const

          const en2020 = condicionada(
            yield* resolver({ ...consulta, devengo: fecha("2020-12-31") })
          )
          expect(en2020.magnitud).toBe(
            "suma-bases-liquidables-general-y-ahorro"
          )
          expect(en2020.limite).toBe("12450")
          expect(minimoContribuyente(aplicable(en2020.hasta))).toBe("6105")
          expect(minimoContribuyente(aplicable(en2020.superiorA))).toBe("5550")

          const anterior = condicionada(
            yield* resolver({ ...consulta, devengo: fecha("2021-11-24") })
          )
          expect(minimoContribuyente(aplicable(anterior.hasta))).toBe("6105")
          expect(minimoContribuyente(aplicable(anterior.superiorA))).toBe(
            "5550"
          )

          for (const devengo of ["2021-11-25", "2021-12-31"]) {
            const posterior = determinada(
              yield* resolver({ ...consulta, devengo: fecha(devengo) })
            )
            expect(minimoContribuyente(aplicable(posterior.rama))).toBe("5550")
          }
        })
    )

    it.effect(
      "cierra el primer tramo del ahorro 2012–2014 en 6.000 € y abre el segundo en 6.000,01 €",
      () =>
        Effect.gen(function* () {
          for (const ejercicio of [2012, 2013, 2014]) {
            for (const gravamen of ["estatal", "autonomico"] as const) {
              const escala = aplicable(
                determinada(
                  yield* resolver({
                    residencia: "madrid",
                    gravamen,
                    componente: "escala-ahorro",
                    devengo: fecha(`${ejercicio}-12-31`),
                  })
                ).rama
              )
              assert(escala._tag === "Escala")
              const en = (base: string) => {
                const resultado = cuotaEscala(escala, base)
                return resultado._tag === "Exacta"
                  ? [resultado.segmento + 1, resultado.valor.toFixed()]
                  : resultado._tag
              }
              // Arts. 66 y 76 LIRPF: «Hasta 6.000 euros», «Desde 6.000,01».
              expect(en("6000")).toEqual([1, "570"])
              expect(en("6000.005")).toBe("BaseSinSegmento")
              expect(en("6000.01")).toEqual([2, "570.00105"])
              const segundo = escala.segmentos[1]
              expect(segundo?.desde).toEqual({
                valor: "6000.01",
                incluido: true,
              })
              // 6.000 sigue siendo la referencia del exceso y 570 su anclaje.
              expect(segundo?.referencia).toBe("6000")
              expect(segundo?.anclaje).toMatchObject({ valor: "570" })
            }
          }
        })
    )

    it.effect(
      "desglosa el mínimo balear desde 2015 en 6.105 € de general por edad y 1.265 € de adicional",
      () =>
        Effect.gen(function* () {
          for (const devengo of [
            "2015-12-31",
            "2021-12-31",
            "2022-12-31",
            "2023-06-30",
            "2023-12-31",
            "2026-12-31",
          ]) {
            const regla = aplicable(
              determinada(
                yield* resolver({
                  residencia: "illes-balears",
                  gravamen: "autonomico",
                  componente: "minimos",
                  devengo: fecha(devengo),
                })
              ).rama
            )
            assert(regla._tag === "Minimos")
            const general = Number(regla.cuantias["contribuyente.general"])
            const generalMayor65 = Number(regla.generalMayor65)
            const adicional65 = Number(
              regla.cuantias["contribuyente.adicional_mayor65"]
            )
            expect([general, generalMayor65, adicional65]).toEqual([
              5550, 6105, 1265,
            ])
            expect(regla.cuantias["contribuyente.adicional_mayor75"]).toBe(
              "1540"
            )
            // Individual de 66 años: 7.370 €. Conjunta con dos cónyuges de 66
            // años (art. 84.2 LIRPF): un general y dos adicionales, 8.635 €.
            expect(generalMayor65 + adicional65).toBe(7370)
            expect(generalMayor65 + 2 * adicional65).toBe(8635)
          }

          // Antes de 2015 y en otras comunidades el general no cambia con la edad.
          const anterior = aplicable(
            determinada(
              yield* resolver({
                residencia: "illes-balears",
                gravamen: "autonomico",
                componente: "minimos",
                devengo: fecha("2014-12-31"),
              })
            ).rama
          )
          assert(anterior._tag === "Minimos")
          expect(anterior.generalMayor65).toBeNull()
          expect(anterior.cuantias["contribuyente.adicional_mayor65"]).toBe(
            "918"
          )
        })
    )

    it.effect("marca 2026 como provisional al corte y 2025 como cerrado", () =>
      Effect.gen(function* () {
        const consulta = {
          residencia: "asturias",
          gravamen: "autonomico",
          componente: "minimos",
        } as const
        expect(
          determinada(
            yield* resolver({ ...consulta, devengo: fecha("2026-12-31") })
          ).cierre
        ).toEqual({
          _tag: "ProvisionalAlCorte",
          corte: "2026-11-29",
        })
        expect(
          determinada(
            yield* resolver({ ...consulta, devengo: fecha("2025-12-31") })
          ).cierre
        ).toEqual({ _tag: "Cerrado" })
      })
    )

    it.effect(
      "cubre las 255 claves de trabajo (15 ejercicios × 17 residencias) y parte 2018 por la DA 47.ª",
      () =>
        Effect.gen(function* () {
          const { cobertura } = yield* CatalogoNormativo
          const estatales = cobertura.celdas.filter(
            (c) => c.jurisdiccion === "estado"
          )
          expect(estatales).toHaveLength(15)
          expect(
            estatales.flatMap((c) =>
              c.pendientes.filter((p) => p.componente === "trabajo")
            )
          ).toEqual([])

          // 2018: antes del 5-7-2018 rige la redacción 2015–2017; desde el 5-7-2018, la DA 47.ª.
          const antes = aplicable(
            determinada(
              yield* resolver({
                residencia: "madrid",
                gravamen: "estatal",
                componente: "trabajo",
                devengo: fecha("2018-07-04"),
              })
            ).rama
          )
          assert(antes._tag === "Trabajo")
          expect(antes.id).toBe("trabajo:2016-2017")
          expect(antes.reduccion._tag).toBe("PorTramos")

          const desde = aplicable(
            determinada(
              yield* resolver({
                residencia: "madrid",
                gravamen: "estatal",
                componente: "trabajo",
                devengo: fecha("2018-07-05"),
              })
            ).rama
          )
          assert(desde._tag === "Trabajo")
          expect(desde.id).toBe("trabajo:2018-transitoria")
          expect(desde.reduccion._tag).toBe("Transitoria2018")
        })
    )
  }
)

describe("lectura de literales publicados", () => {
  it("lee las variantes tipográficas del corpus y rechaza un signo con dos funciones", () => {
    const leido = (literal: string) => leerImportePublicado(literal)?.toFixed()
    expect(leido("1.120.50")).toBeUndefined()
    expect(leido("12.4567")).toBeUndefined()
    expect(leido("1.120,50")).toBe("1120.5")
    expect(leido("12 450,00")).toBe("12450")
    expect(leido("6.000")).toBe("6000")
    expect(leido("13.30")).toBe("13.3")
    expect(leido("25,50.»")).toBe("25.5")
    expect(leido("Hasta euros 12.450,00")).toBe("12450")
    expect(esFinAbierto("En adelante.")).toBe(true)
    expect(esVacioInicial("–")).toBe(true)
    expect(esVacioInicial("0")).toBe(false)
  })
})

describe("compilación del catálogo", () => {
  const datos =
    Schema.decodeUnknownSync(CatalogoSerializado)(datosTarifasMinimos)

  const diagnosticosDe = (entrada: unknown) =>
    compilarCatalogo(entrada).pipe(
      Effect.flip,
      Effect.map((error) => error.diagnosticos.map((d) => d._tag))
    )

  const identidadDe = (entrada: unknown) =>
    compilarCatalogo(entrada).pipe(Effect.map((catalogo) => catalogo.identidad))

  const conAplicacion = (
    predicado: (a: Aplicacion) => boolean,
    cambio: (a: Aplicacion) => ReadonlyArray<Aplicacion>
  ) => ({
    ...datos,
    aplicaciones: datos.aplicaciones.flatMap((a) =>
      predicado(a) ? cambio(a) : [a]
    ),
  })

  const esMurcia2022 = (a: Aplicacion) =>
    a.componente === "escala-general" &&
    a.gravamen === "autonomico" &&
    a.residencias.includes("murcia") &&
    a.ejercicios.includes(2022)

  it.effect(
    "la identidad ignora el orden de los conjuntos y cambia con cualquier dato",
    () =>
      Effect.gen(function* () {
        const original = yield* identidadDe(datos)
        const permutado = {
          ...datos,
          ediciones: [...datos.ediciones].reverse(),
          evidencias: [...datos.evidencias].reverse(),
          reglas: [...datos.reglas].reverse(),
          aplicaciones: [...datos.aplicaciones].reverse().map((a) => ({
            ...a,
            residencias: [...a.residencias].reverse(),
            ejercicios: [...a.ejercicios].reverse(),
            evidencias: [...a.evidencias].reverse(),
          })),
        }
        expect(yield* identidadDe(permutado)).toBe(original)

        // Una entrada repetida con el mismo contenido no es otra entrada.
        const repetido = {
          ...datos,
          evidencias: [...datos.evidencias, ...datos.evidencias.slice(0, 1)],
        }
        expect(yield* identidadDe(repetido)).toBe(original)

        const controvertida = conAplicacion(esMurcia2022, (a) => [
          {
            ...a,
            adjudicacion: { ...a.adjudicacion, estado: "controvertida" },
          },
        ])
        expect(yield* identidadDe(controvertida)).not.toBe(original)

        const [primera, ...resto] = datos.evidencias
        assert(primera !== undefined)
        const otroLiteral = {
          ...datos,
          evidencias: [
            { ...primera, literal: `${primera.literal ?? ""} ` },
            ...resto,
          ],
        }
        expect(yield* identidadDe(otroLiteral)).not.toBe(original)
      })
  )

  it.effect("rechaza versiones desconocidas y propiedades no declaradas", () =>
    Effect.gen(function* () {
      expect(yield* diagnosticosDe({ ...datos, esquema: 2 })).toEqual([
        "VersionNoSoportada",
      ])
      const [primera, ...resto] = datos.evidencias
      assert(primera !== undefined)
      expect(
        yield* diagnosticosDe({
          ...datos,
          evidencias: [{ ...primera, pagina: 1 }, ...resto],
        })
      ).toEqual(["FormaInvalida"])
    })
  )

  it.effect(
    "rechaza identidades duplicadas con contenido distinto y referencias rotas",
    () =>
      Effect.gen(function* () {
        const [primera] = datos.evidencias
        assert(primera !== undefined)
        expect(
          yield* diagnosticosDe({
            ...datos,
            evidencias: [...datos.evidencias, { ...primera, literal: "otro" }],
          })
        ).toContain("IdentidadDuplicada")

        const rota = conAplicacion(esMurcia2022, (a) => [
          { ...a, regla: "escala:inexistente" as Aplicacion["regla"] },
        ])
        expect(yield* diagnosticosDe(rota)).toContain("ReferenciaRota")

        const minimos = datos.reglas.find((r) => r._tag === "Minimos")
        assert(minimos !== undefined)
        const incompatible = conAplicacion(esMurcia2022, (a) => [
          { ...a, regla: minimos.id },
        ])
        expect(yield* diagnosticosDe(incompatible)).toContain(
          "ReglaIncompatible"
        )
      })
  )

  it.effect(
    "rechaza dos aplicaciones base solapadas para la misma clave y devengo",
    () =>
      Effect.gen(function* () {
        const solapada = conAplicacion(esMurcia2022, (a) => [
          a,
          { ...a, id: `${a.id}~copia` as Aplicacion["id"], condiciones: [] },
        ])
        expect(yield* diagnosticosDe(solapada)).toEqual(
          expect.arrayContaining(["ConflictoDeAplicacion"])
        )
      })
  )

  it.effect(
    "rechaza un anclaje derivado que no integra los tipos marginales",
    () =>
      Effect.gen(function* () {
        const ahorro2012 = datos.aplicaciones.find(
          (a) =>
            a.componente === "escala-ahorro" &&
            a.gravamen === "estatal" &&
            a.funcion === "base" &&
            a.ejercicios.includes(2012)
        )
        assert(ahorro2012 !== undefined)
        const alterada = {
          ...datos,
          reglas: datos.reglas.map((r) =>
            r.id === ahorro2012.regla && r._tag === "Escala"
              ? {
                  ...r,
                  segmentos: r.segmentos.map((s) =>
                    s.anclaje._tag === "Derivado" && s.anclaje.valor === "570"
                      ? { ...s, anclaje: { ...s.anclaje, valor: "571" } }
                      : s
                  ),
                }
              : r
          ),
        }
        expect(yield* diagnosticosDe(alterada)).toEqual(["EscalaInvalida"])
      })
  )

  it.effect(
    "rechaza un facsímil verificado sin huella ni región de recorte reproducible",
    () =>
      Effect.gen(function* () {
        const conFacsimil = datos.evidencias.find(
          (e) => e.facsimil !== null && e.facsimil.documentoSha256 !== null
        )
        assert(
          conFacsimil?.facsimil !== null &&
            conFacsimil?.facsimil !== undefined &&
            conFacsimil.facsimil.documentoSha256 !== null &&
            conFacsimil.facsimil.localizador !== null
        )
        const { documentoSha256, localizador } = conFacsimil.facsimil
        const conEste = (facsimil: unknown) => ({
          ...datos,
          evidencias: datos.evidencias.map((e) =>
            e.id === conFacsimil.id ? { ...e, facsimil } : e
          ),
        })
        const recorte = {
          region: { x: "56.7", y: "120", ancho: "481.9", alto: "212.6" },
          sha256: "0".repeat(64),
        }

        // Sin huella ni región, o sin edición ni página: no es «verificado».
        for (const facsimil of [
          { estado: "verificado", documentoSha256, localizador, motivo: null },
          {
            estado: "verificado",
            documentoSha256: null,
            localizador: null,
            motivo: null,
          },
          { estado: "verificado", documentoSha256: null, localizador, recorte },
        ]) {
          expect(yield* diagnosticosDe(conEste(facsimil))).toEqual([
            "FormaInvalida",
          ])
        }

        // La página del PDF se cuenta desde 1: 0 y -1 no existen, ni en un
        // facsímil verificado ni en uno pendiente.
        for (const paginaPdf of [0, -1]) {
          const pagina = { ...localizador, paginaPdf }
          for (const facsimil of [
            {
              estado: "verificado",
              documentoSha256,
              localizador: pagina,
              recorte,
            },
            {
              estado: "pendiente",
              documentoSha256,
              localizador: pagina,
              motivo: "recorte sin verificar",
            },
          ]) {
            expect(yield* diagnosticosDe(conEste(facsimil))).toEqual([
              "FormaInvalida",
            ])
          }
        }

        // Un recorte sin superficie o sobre una edición que no es PDF tampoco.
        const xml = datos.ediciones.find((e) => e.soporte === "xml")
        assert(xml !== undefined)
        for (const facsimil of [
          {
            estado: "verificado",
            documentoSha256,
            localizador,
            recorte: { ...recorte, region: { ...recorte.region, alto: "0" } },
          },
          {
            estado: "verificado",
            documentoSha256: xml.documentoSha256,
            localizador,
            recorte,
          },
        ]) {
          expect(yield* diagnosticosDe(conEste(facsimil))).toEqual([
            "FacsimilNoVerificable",
          ])
        }

        // Con PDF en custodia, página, región y huella compila.
        yield* identidadDe(
          conEste({
            estado: "verificado",
            documentoSha256,
            localizador,
            recorte,
          })
        )
      })
  )

  it.effect(
    "una adición pendiente deja pendiente Madrid 2013 y la cobertura estatal",
    () =>
      Effect.gen(function* () {
        const esComplementoAhorro = (a: Aplicacion) =>
          a.id.endsWith("#176a3e16")
        const original = datos.aplicaciones.find(esComplementoAhorro)
        assert(
          original !== undefined &&
            original.funcion === "adicion" &&
            original.componente === "escala-ahorro" &&
            original.adjudicacion.estado === "aprobada"
        )
        const pendiente = conAplicacion(esComplementoAhorro, (a) => [
          { ...a, adjudicacion: { ...a.adjudicacion, estado: "pendiente" } },
        ])

        const consulta: Consulta = {
          residencia: "madrid",
          gravamen: "estatal",
          componente: "escala-ahorro",
          devengo: fecha("2013-12-31"),
        }
        const { resolucion, cobertura } = yield* Effect.gen(function* () {
          const catalogo = yield* CatalogoNormativo
          return {
            resolucion: yield* catalogo.consultar(consulta),
            cobertura: catalogo.cobertura,
          }
        }).pipe(Effect.provide(CatalogoNormativo.layerDesde(pendiente)))

        const { rama, adiciones } = determinada(resolucion)
        expect(rama._tag).toBe("Aplicable")
        expect(adiciones.map((a) => a._tag)).toEqual(["Pendiente"])
        const [adicion] = adiciones
        assert(adicion?._tag === "Pendiente")
        expect(adicion.lectura.aplicacion.id).toBe(original.id)

        for (const ejercicio of [2012, 2013]) {
          const estatal = cobertura.celdas.find(
            (c) => c.jurisdiccion === "estado" && c.ejercicio === ejercicio
          )
          expect(estatal?.devengoOrdinario).toBe("incompleta")
          expect(estatal?.pendientes).toEqual([
            {
              _tag: "AdjudicacionPendiente",
              componente: "escala-ahorro",
              aplicacion: original.id,
              fundamento: original.adjudicacion.fundamento,
            },
          ])
        }
        expect(cobertura.resumen.incompletasAlDevengoOrdinario).toBe(2)
      })
  )

  it.effect("rechaza un general por edad que no supera el general", () =>
    Effect.gen(function* () {
      const alterada = {
        ...datos,
        reglas: datos.reglas.map((r) =>
          r._tag === "Minimos" && r.generalMayor65 !== null
            ? { ...r, generalMayor65: r.cuantias["contribuyente.general"] }
            : r
        ),
      }
      expect(new Set(yield* diagnosticosDe(alterada))).toEqual(
        new Set(["MinimosInvalidos"])
      )
    })
  )

  it.effect("rechaza una sustitución que altera conceptos que no declara", () =>
    Effect.gen(function* () {
      const alterada = {
        ...datos,
        reglas: datos.reglas.map((r) =>
          r._tag === "Minimos" && r.sustituye !== null
            ? {
                ...r,
                cuantias: { ...r.cuantias, "descendientes.primero": "1" },
              }
            : r
        ),
      }
      expect(yield* diagnosticosDe(alterada)).toContain(
        "SustitucionInconsistente"
      )
    })
  )
})
