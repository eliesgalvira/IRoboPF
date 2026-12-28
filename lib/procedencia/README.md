# Procedencia documental verificable

Cada paso de un cálculo cita los documentos oficiales que lo sostienen, y un
verificador lo comprueba byte a byte: la huella SHA-256 del original, el
localizador exacto del pasaje, un facsímil que vuelve a sacar del original y
una ficha por paso con la que una vista puede pintar la documentación oficial
de ese paso. Si cambia un solo byte de un original, de un facsímil, de un
literal, de un localizador o de una ficha, la verificación falla.

Primer caso: Madrid 2013, expediente AH-03, casilla 460 (Orden HAP/455/2014,
anexo I, y artículo 66.1 de la Ley 35/2006). El paso queda en `pendiente`:
el exacto, 1.756,605 €, está documentado, pero el céntimo no, porque es un
empate de medio céntimo y ninguna norma oficial localizada fija el redondeo.

## Comprobar

Los originales no se guardan en el repositorio. Se descargan de su URL oficial
a un almacén direccionado por contenido (`<almacen>/sha256/<hex>`), y sólo se
guardan si su huella y su tamaño son los sellados:

```sh
bun run procedencia obtener --almacen ~/.cache/irobopf-originales
bun run procedencia verificar --almacen ~/.cache/irobopf-originales
```

`verificar` sin almacén se niega a correr. Con `--sin-originales` comprueba
sólo lo que está sellado en el repositorio (manifiesto, facsímiles, fichas) y
deja todo `incompleto`: sirve de comprobación rápida, no de puerta. Aun así,
cada ficha se coteja byte a byte con la que daría la verificación completa,
estado y herramientas incluidos. La variable `PROCEDENCIA_ALMACEN` sustituye a
`--almacen`; con ella, Vitest también ejecuta la prueba completa del corte real
(`tests/procedencia-casilla-460.test.ts`), y si al almacén le falta un original
o lo tiene alterado, la prueba falla en vez de saltarse.

En CI, el almacén puede salir de derivaciones de salida fija de Nix construidas
con el propio manifiesto (`documentos.<sha256>.url` y la clave como `sha256`),
o de `procedencia obtener` si hay red.

## Añadir un paso documentado

1. Documento en `manifiesto.json`, con su SHA-256 como clave, la URL canónica
   de la sede oficial, la edición (publicación oficial o texto consolidado) y
   la vigencia.
2. Facsímil: página, encuadre en puntos y escala.
   `bun run procedencia sellar --almacen …` lo pinta e imprime la huella y los
   bytes que hay que copiar al manifiesto.
3. Pasaje: localizador (caja en un PDF; intervalo de bytes y redacción vigente
   en un XML) y literal. `verificar` imprime lo que dice el original: se coteja
   con el facsímil antes de copiarlo.
4. Paso: fecha de `devengo` (cada pasaje de un texto consolidado se cita
   vigente ese día), cada número de la operación atado a un literal del pasaje
   que lo imprime, y cada entrada que sale de otro paso con la salida que
   consume (`exacto` o `cuantizado`) y exactamente su valor. El redondeo es
   `pendiente` (con sus candidatos) o `documentada`: cada fundamento es un
   pasaje con soporte `cuantizacion` y el fragmento de su literal que fija el
   redondeo.
5. `sellar` genera la ficha en `fichas/`; `verificar` tiene que salir en verde.

El contrato está en [`contrato.ts`](contrato.ts) y las comprobaciones en
[`verificador.ts`](verificador.ts) y [`manifiesto.ts`](manifiesto.ts).
