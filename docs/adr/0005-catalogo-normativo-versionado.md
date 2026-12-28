# Catálogo normativo versionado

Las tarifas y los mínimos de 2012–2026 se sirven desde un **Catálogo normativo** (`lib/catalogo/`) que implementa los módulos Publicaciones y Normativa aplicable del contrato Parnas v2. Es un dato declarativo con esquema versionado (`esquema: 1`). Lo genera `scripts/ingerir-catalogo-tarifas-minimos.ts` a partir de la entrega `tarifas-y-minimos-2012-2026.json` y de la custodia del corpus, cuyos hashes quedan fijados en el script. La variación territorial y temporal vive en ese dato; ningún módulo pregunta por la comunidad ni por el año.

El catálogo separa cuatro cosas:

- **Edición**: bytes conservados, con su SHA-256, autoridad, función, soporte y URL.
- **Evidencia**: localizador estructurado en esa edición (bloque XML del BOE, página de PDF o metadato), literal, propiedad acreditada y facsímil opcional. Un facsímil solo es `verificado` con el PDF en custodia, la página, la región del recorte y su SHA-256, que CI puede recalcular; sin ellos queda `pendiente` o `incompleto` con su motivo. La corrección fiscal del literal no depende de ese estado.
- **Regla**: qué dice el texto. En una escala son los segmentos con extremos abiertos o cerrados y un anclaje publicado, derivado o indeterminado; en los mínimos, las 19 cuantías y, si la norma incrementa por edad el mínimo general (Illes Balears desde 2015: 6.105 € frente a 5.550 €), ese general por edad separado del adicional.
- **Aplicación**: a qué gravamen, residencias, ejercicios y supuestos de devengo o de magnitud se adjudica cada regla, con autor, fecha, fundamento y estado.

**Considered Options**

- Mantener tablas TypeScript por año (las sustituye el ADR 0006): conserva el código actual, pero mezcla regla, vigencia y procedencia, y permite recurrir en silencio a otro año.
- Calcular la vigencia a partir de las fechas de efectos de cada norma: es más general, pero exige un modelo de efectos y modificaciones que el corpus aún no adjudica. Se usa la adjudicación por ejercicio de la entrega, con las condiciones de devengo que esta documenta.
- Catálogo declarativo compilado al construir la capa: se elige. La compilación rechaza referencias rotas, identidades duplicadas con contenido distinto, escalas con huecos o anclajes derivados que no integran, sustituciones inconsistentes y aplicaciones base solapadas en cualquier fecha crítica.

**Consequences**

Una consulta sin aplicación falla con `SinCobertura` por el canal de error: no hay año ni comunidad de reserva. Una lectura sin adjudicación aprobada se devuelve como rama `Pendiente`, sea la base o una adición; la cobertura recorre las dos. Un anclaje con separadores ambiguos queda `Indeterminado` (Canarias 2019, «1.120.50»). Una partición por magnitud que solo la liquidación conoce se devuelve como `Condicionada` con sus dos ramas. La cobertura se informa como dato del catálogo: 269 de 270 celdas completas al devengo ordinario, 2026 provisional al corte y tres pendientes localizados.

La identidad del catálogo es el SHA-256 de su representación canónica: no depende del orden de los conjuntos y cambia con cualquier dato. Adoptar otra entrega exige cambiar a propósito los hashes fijados en el script y regenerar el JSON. Las fuentes pesadas siguen fuera de Git; el catálogo solo guarda sus hashes, localizadores y literales.
