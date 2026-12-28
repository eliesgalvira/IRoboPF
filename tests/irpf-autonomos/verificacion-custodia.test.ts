// La gramática de secciones del Diario con un XML mínimo: una evidencia solo
// se acepta en la sección que nombra su localizador, nunca en otro lugar del
// documento.
import { describe, expect, it } from "vitest"

import { enPublicacion } from "../../lib/dominio/irpf/autonomos/construir-evidencia"
import type {
  EdicionBoe,
  Sha256,
} from "../../lib/dominio/irpf/autonomos/evidencia"
import { verificarEvidencia } from "../../lib/dominio/irpf/autonomos/verificacion-custodia"

const huella = "0".repeat(64) as Sha256

const edicion = {
  documentoSha256: huella,
  autoridad: "BOE",
  funcion: "publicacion-normativa",
  idOficial: "BOE-A-0000-1",
  titulo: "Orden de prueba",
  soporte: "xml",
  url: "https://www.boe.es/diario_boe/xml.php?id=BOE-A-0000-1",
  capturada: "2026-12-24",
} as EdicionBoe

const fila = (...celdas: ReadonlyArray<string>) =>
  `<tr>${celdas.map((c) => `<td class="cuerpo_tabla_izq">${c}</td>`).join("")}</tr>`

const tabla = (leyenda: string, ...filas: ReadonlyArray<string>) =>
  `<table class="tabla"><caption><p class="centro_redonda">${leyenda}</p></caption><tbody>${filas.join("")}</tbody></table>`

const XML = `<documento><texto>
<p class="articulo">Artículo 1. Ámbito.</p>
<p class="parrafo">Índice: 0,75.</p>
<p class="anexo_num">ANEXO I</p>
<p class="centro_cursiva">Signos del IRPF</p>
${tabla("Epígrafe I.A.E.: 721.2", fila("1", "Personal", "1.346,27"))}
<p class="centro_cursiva">Módulos del IVA</p>
${tabla("Epígrafe I.A.E.: 721.2", fila("1", "Personal", "9.999,99"))}
<p class="centro_cursiva">Instrucciones del IRPF</p>
<p class="parrafo_2">b.1) Pequeña dimensión:</p>
<p class="parrafo_2">1.º Titular persona física.</p>
<p class="parrafo">Índice: 0,90.</p>
<p class="parrafo_2">b.2) Temporada:</p>
<p class="parrafo">Índice: 1,50.</p>
<p class="centro_redonda">RÓTULO</p>
<p class="centro_redonda">Epígrafe 1</p>
<p class="parrafo">Índice: 0,80.</p>
<p class="centro_redonda">Fin del rótulo</p>
<p class="parrafo">Índice: 0,60.</p>
</texto></documento>`

const verificar = (
  encabezado: string,
  literal: string,
  posicion: { readonly tabla?: number; readonly fila?: number } = {}
) =>
  verificarEvidencia({
    xml: XML,
    huella,
    edicion,
    evidencia: enPublicacion({
      id: "prueba",
      cita: "Orden de prueba",
      edicion,
      encabezado,
      literal,
      ...posicion,
    }),
  })._tag

describe("secciones del Diario", () => {
  it("lee la fila de la tabla que nombra la ruta, no la de otra parte del anexo", () => {
    const fila1 = { tabla: 1, fila: 1 }
    const irpf = "ANEXO I › Signos del IRPF › Epígrafe I.A.E.: 721.2"
    const iva = "ANEXO I › Módulos del IVA › Epígrafe I.A.E.: 721.2"
    expect(verificar(irpf, "1 | Personal | 1.346,27", fila1)).toBe("Verificada")
    expect(verificar(irpf, "1 | Personal | 9.999,99", fila1)).toBe("Rechazada")
    expect(verificar(iva, "1 | Personal | 9.999,99", fila1)).toBe("Verificada")
    expect(
      verificar(irpf, "1 | Personal | 1.346,27", { tabla: 1, fila: 2 })
    ).toBe("Rechazada")
  })

  it("rechaza un encabezado que la sección contiene dos veces", () => {
    expect(
      verificar("ANEXO I › Epígrafe I.A.E.: 721.2", "1 | Personal | 1.346,27", {
        tabla: 1,
        fila: 1,
      })
    ).toBe("Rechazada")
  })

  it("cierra un apartado en el siguiente de su rango y no busca fuera", () => {
    const b1 = "ANEXO I › Instrucciones del IRPF › b.1) Pequeña dimensión:"
    expect(verificar(b1, "Índice: 0,90.")).toBe("Verificada")
    expect(verificar(b1, "Índice: 1,50.")).toBe("Rechazada")
    expect(verificar(b1, "Índice: 0,75.")).toBe("Rechazada")
    expect(verificar("Artículo 1.", "Índice: 0,90.")).toBe("Rechazada")
  })

  it("acota «A … B» hasta B", () => {
    const rotulo = "ANEXO I › RÓTULO … Fin del rótulo"
    expect(verificar(rotulo, "Índice: 0,80.")).toBe("Verificada")
    expect(verificar(rotulo, "Índice: 0,60.")).toBe("Rechazada")
    expect(verificar("ANEXO I › RÓTULO … No existe", "Índice: 0,80.")).toBe(
      "Rechazada"
    )
  })
})
