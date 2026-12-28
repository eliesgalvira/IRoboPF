// La compilación de Vite se espera con promesas, sin Effect.
// @effect-diagnostics effect/asyncFunction:off
/**
 * Las direcciones de la versión anterior en el sitio compilado: cada página
 * lleva a la vista que hace lo mismo, dicho con los parámetros que lee la
 * aplicación.
 */
import { build } from "vite"
import { beforeAll, describe, expect, it } from "vitest"

import { leerFragmento } from "../web/modelo/url"

const paginas = new Map<string, string>()

beforeAll(async () => {
  const salida = await build({ logLevel: "silent", build: { write: false } })
  if (!("output" in salida)) throw new Error("Vite no ha dado una sola salida")
  for (const fichero of salida.output)
    if (fichero.type === "asset")
      paginas.set(fichero.fileName, String(fichero.source))
})

/** Ejecuta el script de la página compilada y devuelve la dirección a la que lleva. */
const destino = (direccion: string): URL => {
  const desde = new URL(direccion, "https://irobopf.example/espejo/")
  const pagina = paginas.get(`${desde.pathname.split("/").at(-1)}.html`)
  const script = /<script>([\s\S]*?)<\/script>/.exec(pagina ?? "")?.[1]
  if (script === undefined) throw new Error(`${direccion} no se ha compilado`)
  let hasta = desde
  new Function("location", script)({
    search: desde.search,
    hash: desde.hash,
    replace: (url: string) => (hasta = new URL(url, desde)),
  })
  return hasta
}

describe("direcciones de la versión anterior", () => {
  it.each([
    ["auditoria", {}],
    [
      "auditoria?v=2&perfil=soltero_sin_hijos&periodo=2019-2025&comunidad=catalunya&rango=15000-100000&grafica=tipo-irpf&anios=2018-2022-2024",
      {
        residencia: "catalunya",
        ejercicio: 2024,
        cmp: { _tag: "Ejercicio", anio: 2018 },
      },
    ],
    [
      "auditoria?v=1&perfil=soltero_sin_hijos&periodo=2019-2025&comunidad=madrid",
      {
        residencia: "madrid",
        ejercicio: 2025,
        cmp: { _tag: "Ejercicio", anio: 2019 },
      },
    ],
    [
      "auditoria?v=2&comunidad=simulada-estatal&grafica=cuna-fiscal&anio=2023",
      { ejercicio: 2023 },
    ],
  ])("%s abre las gráficas por salario, no Auditar", (direccion, cambios) => {
    const url = destino(direccion)
    expect(url.pathname).toBe("/espejo/")
    expect(leerFragmento(url.hash)).toEqual({
      ...leerFragmento("#vista=graficas"),
      ...cambios,
    })
  })

  it("liquidacion-irpf abre Liquidar", () => {
    const url = destino("liquidacion-irpf")
    expect(url.pathname).toBe("/espejo/")
    expect(leerFragmento(url.hash)).toEqual(leerFragmento(""))
  })

  it.each(["auditoria", "liquidacion-irpf"])(
    "un fragmento de la aplicación manda en %s",
    (ruta) => {
      expect(destino(`${ruta}#modo=auditar&ext=ejemplo`).hash).toBe(
        "#modo=auditar&ext=ejemplo"
      )
    }
  )

  it("errata conserva su contenido y carga sus estilos", () => {
    const pagina = paginas.get("errata.html") ?? ""
    expect(pagina).toContain("Redondeo del script Python")
    const estilos = /href="\.\/(assets\/[^"]+\.css)"/.exec(pagina)?.[1]
    expect(paginas.has(estilos ?? "")).toBe(true)
  })
})
