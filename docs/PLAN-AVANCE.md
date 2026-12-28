# Avance de la liquidación anual del IRPF

**Actualizado el 19 de diciembre de 2026 · 93 % del plan total integrado (97,9 % del bloque de dominio fiscal sin interfaz; 2026 en estado provisional).** Los porcentajes son de esa fecha y no cuentan la interfaz web, que ya es un sitio estático en Solid 2 (`web/`) que liquida, compara, audita y dibuja las gráficas sobre el motor (véase «Interfaz web» más abajo).

La liquidación individual unificada (`liquidarAnualUnificada`) recorre en una sola secuencia los rendimientos del trabajo con las cotizaciones efectivas, las actividades económicas en estimación directa simplificada, directa normal (tabla del art. 12.1.a LIS con intervalo mínimo/máximo de amortización y modelo 130 histórico 2012–2026), estimación objetiva por módulos (Anexo I agrícola con índice corrector 0,90 y dispensa art. 109.3 RIRPF y Anexo II empresarial 2025–2026 con modelo 131), concurrencia de actividades con límite conjunto de difícil justificación, entidades en atribución de rentas (arts. 86–90), actividades en Ceuta y Melilla (art. 68.4.3.º c y arts. 95.1 / 110.2 RIRPF), serie histórica RETA 2012–2026 y retenciones profesionales 2012–2026.

En bases, deducciones y cuota diferencial cubre exenciones de ganancias patrimoniales (vivienda habitual >65 y reinversión, renta vitalicia art. 38.3), diferimiento por recompra de valores homogéneos (art. 33.5.f/g), seguros inmediatos (art. 25.3.a), irregulares >300.000 €, seguros colectivos de dependencia (art. 52.1.b), discapacidad/patrimonio protegido/deportistas (arts. 53, 54 y DA 11.ª), deducciones estatales (arts. 68.1 a 68.6, 70, DT 18.ª y DA 62.ª), el evaluador exacto en `BigInt` del catálogo de 351 deducciones autonómicas de 2025 (solo para el ejercicio 2025, sin extrapolación a otros años) y el cierre completo casilla a casilla del Modelo 100 (arts. 79 a 81 bis, atrasos de maternidad DT 37.ª, casilla 0669, regularización del tipo de retención art. 87 RIRPF, pensiones art. 89 RIRPF, Ceuta/Melilla y La Palma DA 57.ª con vigencia del RDL 23/2026 desde el 10-09-2026). La simulación del tipo de retención del trabajo se mantiene separada de los pagos a cuenta efectivos.

## API pública, Modelo 100 y exportación de auditoría

- **Punto de entrada único puro de navegador (`lib/dominio/irpf/index.ts`):** 0 imports de Node; la web lo carga tal cual en el navegador (`web/entrada.tsx`). Exporta `liquidarAnualUnificada`, tipos públicos, constructores de hechos, la correspondencia anual del Modelo 100, el vínculo de procedencia sellada y `crearMotorIrpf()` sobre `ManagedRuntime` de Effect con `CatalogoNormativo.layer` compilado una única vez.
- **Correspondencia anual del Modelo 100 (`lib/dominio/irpf/cuotas/casilla-modelo-100.ts` y `cuota-diferencial/casillas-modelo-100.ts`):** conciliada sin divergencias para 2012–2025 (`definitivo`, con los cambios históricos de numeración `760 → 530 → 610 → 595 → 600 → 0620 → 0670` y sus órdenes BOE) y marcada como `provisional` en 2026 (`numero: null` en todas las casillas hasta publicación oficial).
- **Exportación local de auditoría (`lib/export/auditoria-liquidacion-unificada.ts`):** genera libros `.xlsx` de 4 hojas (`RESUMEN`, `MODELO_100`, `TRAZA_CALCULO`, `FUENTES_Y_PROCEDENCIA`) directamente desde `LiquidacionAnualUnificada` con formateo exacto en `BigInt` y lectura verificada de vuelta (año, casillas, signos, céntimos, identidad SHA-256 del catálogo K, orden BOE y estado provisional).

## Contraste a 19 de diciembre de 2026

En las 85 capturas verificadas de Renta WEB Open (`renta-web-open`), ninguna discrepa: 19 coinciden al céntimo en todas las casillas comparables, 49 dependen de un medio céntimo exacto que el Modelo 100 no desempata y 17, todas de 2018, de si cada cuantía de la reducción mixta de la DA 47.ª.1 LIRPF se lleva al céntimo, algo que su texto no fija. `liquidarCorte1` recalcula esos redondeos en `alternativas` y el contraste no cuenta ninguno de esos casos como acierto. Los diez céntimos de Madrid 2018–2020 que antes eran rojos (seis en la 0500 y cuatro en la 0532) salen así: seis con la lectura por cuantías y cuatro con el medio céntimo de la escala a la baja. Sin las alternativas, el contraste les sigue asignando la hipótesis de redondeo más débil que los reproduce (`redondeo-por-cuantias-open` o `redondeo-ieee754-open`), sin acreditar el código de Open.

Se han añadido además dos suites diferenciadas en `tests/contraste/suites/`:

- `renta-web-open-murcia-2024` (rol `verdad`, 5 capturas reales de Renta WEB Open 2024 en Murcia): 3 coinciden al céntimo y 2 dependen de un medio céntimo de la escala (+3 celdas `verde_open`).
- `contraste-estatal-boe-2012-2025` (rol `regresion`, 371 casos calculados en aritmética exacta `BigInt` desde el BOE para los componentes estatales uniformes `trabajo` y `escala-ahorro` en 2012–2025): 371/371 coinciden al céntimo (+371 celdas `verde_casilla`). La matriz aplica una salvaguarda explícita que impide acreditar `escala-general` o `minimos` sin un campo sensible al gravamen autonómico.

Separadamente, se mantiene la cohorte estratificada de 68 perfiles sintéticos comunes (`tests/contraste/cohorte-estratificada-p21.ts`) que cubre los 17 territorios de régimen común en 2024 y 2025, 10 tramos salariales AEAT (14.500 € a 140.000 €) y 14 perfiles familiares/patrimoniales/vivienda/deducciones, etiquetada como pendiente de captura en vivo contra Renta WEB Open.

En el banco normativo de 150 casos (`banco-normativo-2026-11-29`), 128 coinciden al céntimo (incluido N020 en Aragón 2025, Canarias 2022 en N108 y Madrid 2026 en N142), 14 dependen del desempate de medio céntimo, 1 (`N075`, de 2018) de la lectura de la DA 47.ª.1, 6 quedan condicionados por falta de hecho discriminante (`N088`, `N125`, `N133`, `N135`, `N141`, `N144`, con sus 16 ramas verificadas al céntimo), 0 son inexpresables y 0 discrepan. El caso `N150` permanece abierto (`no_soportado`) porque los hechos no acreditan el calendario efectivo de convivencia y anualidades por alimentos (STS 1054/2026).

El catálogo de 351 deducciones autonómicas de 2025 (`Manual Renta 2025 Parte 2`) está auditado en su totalidad (0 fichas sin referencia de páginas): 346 fichas se calculan en aritmética exacta `BigInt` con los hechos de su solicitud, con control de territorio, incompatibilidades y techo del art. 77.2 LIRPF. Las reglas están en `lib/dominio/irpf/deducciones-autonomicas-2025/reglas/`, un fichero por comunidad, y `tests/deducciones-autonomicas-2025-cifras.test.ts` comprueba que cada cifra que escriben está en las páginas del Manual o en la norma que se cita.

Las otras cinco solo admiten, por solicitud, el importe declarado (`importeAcreditadoCentimos` y `requisitosAcreditados: true`):

| Ficha                                                   | Motivo                                                                                                      |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `balears_subvenciones_zona_emergencia_proteccion_civil` | La norma aplica a la ayuda el «tipo medio de gravamen» sin decir cuál: el estatal, el autonómico o la suma. |
| `rioja_fijacion_poblacion_ocupada_medio_rural`          | La STC 63/2026 anuló la deducción y solo ampara las ya practicadas.                                         |
| `cataluna_tramo_autonomico_inversion_vivienda_habitual` | Se liquida desde los hechos, con la deducción estatal por vivienda habitual y su tramo autonómico.          |
| `extremadura_enfermos_ela_familiares`                   | Se liquida desde los hechos, con los descendientes y ascendientes del caso.                                 |
| `madrid_cuidado_ascendientes`                           | Se liquida desde los hechos, con los ascendientes del caso.                                                 |

Una ficha calculada también pide el importe declarado cuando la norma y el Manual llevan a céntimos distintos en ese caso, o cuando depende de algo que la solicitud no recoge. El rechazo lo explica y cita la página. La entrada se decodifica con un esquema antes de calcular: se rechazan los campos desconocidos, los importes y edades imposibles y, si la ficha da un importe mayor que cero, los datos que no usa. De ese último control quedan fuera la edad, el orden, la discapacidad y la cuota de titularidad, que describen a la persona o la vivienda.

El catálogo normativo 2012–2026 cubre las 270 celdas al devengo ordinario y todos los devengos anticipados sin pendientes localizados (manteniendo 2026 como provisional) e incorpora el componente `trabajo` en sus 255 claves. En la matriz de 1.020 combinaciones (15 ejercicios × 17 territorios × 4 componentes):

- **39 `verde_open`** (contraste favorable con Open, +3 en Murcia 2024)
- **649 `verde_casilla`** (contraste favorable con banco y verificación estatal BOE 2012–2025, +371; 0 `SinOraculo` restantes en `trabajo` y `escala-ahorro` 2012–2025)
- **332 `pendiente`** (68 `EjercicioProvisional` de 2026, 20 `EmpateMedioCentimo` y 1 `LecturaNoFijada` de 2012–2025, `SinComparacion` y `SinOraculo` autonómicas en `escala-general` y `minimos`; el desglose completo lo da `bun tests/contraste/cli.ts terminado`)
- **0 `sin_cobertura`** en el catálogo normativo
- **0 `rojo`**: las siete celdas de Madrid 2018–2020 quedan en `verde_open` por los casos de Open sin redondeo en duda y listan como pendientes los diez céntimos

## Procedencia documental sellada

`lib/procedencia/` sella y verifica con `bun run procedencia verificar` una cadena completa de **13 documentos BOE oficiales, 14 facsímiles (2 recortes PNG de modelos oficiales y 12 fragmentos XML consolidados), 23 pasajes literales y 11 pasos encadenados** que cubren las 9 etapas del motor (`trabajo`, `escala-general`, `escala-ahorro`, `minimos`, `bases`, `actividad`, `deducciones`, `pagos` y `resultado`, incluido el encadenamiento completo de N024 a ingresar +811,00 € y a devolver −1.889,00 €) vinculados al catálogo normativo K mediante `lib/procedencia/vinculo-catalogo.ts`.

## Reservas abiertas y próximos pasos

1. **Ejercicio 2026 provisional:** permanece marcado como `provisional` en el catálogo normativo y en la correspondencia del Modelo 100 hasta disponer de las fuentes definitivas publicadas en el BOE.
2. **Contraste autonómico 2012–2025 y cohorte Open:** quedan 245 celdas autonómicas (`escala-general` y `minimos`) sin oráculo externo, 1 celda `SinComparacion` (Aragón 2025 `escala-general`), 20 celdas con empate de medio céntimo y 1 con la lectura de la DA 47.ª.1 sin fijar; capturar en vivo contra Renta WEB Open la cohorte estratificada de 68 perfiles.
3. **Caso N150:** incorporar el calendario efectivo acreditado cuando conste en el banco, sin asumir repartos no documentados.
4. **Exportación desde la web:** la interfaz aún no ofrece la descarga del libro de auditoría de `lib/export/index.ts`; hoy solo se genera desde la línea de órdenes (`cli/irobopf.ts`) y las pruebas.

## Interfaz web

La web es un sitio estático: `index.html` carga `web/entrada.tsx`, que crea un único motor con `crearMotorIrpf()` y monta `web/App.tsx` (Solid 2). `bun run build` deja el sitio en `dist/`. No hay servidor ni rutas: el estado de cada vista (caso, ejercicio, comunidad, comparación, auditoría, gráficas y cita del BOE abierta) vive en el fragmento de la URL (`web/modelo/url.ts`). Las cifras salen siempre de la liquidación del motor con su fórmula y su procedencia legal; la curva de las gráficas sale del servicio de progresividad (`web/modelo/curva.ts`) y la prueba de paridad `web/modelo/graficas.test.ts` comprueba que coincide con la liquidación del caso.

## Cómo comprobar el avance

Desde el entorno de desarrollo (`nix develop`), ejecutar `bun tests/contraste/cli.ts corte1` para comparar los casos, `bun tests/contraste/cli.ts terminado` para regenerar la matriz, `bun run procedencia verificar --almacen <dir>` para cotejar los facsímiles contra los originales BOE y `nu scripts/comprobar.nu rapidas --desde origin/main` para ejecutar la puerta completa de dependencias, tipos, lint, pruebas, compilación y privacidad (que revisa también el `dist/` compilado). El [método de contraste](../tests/contraste/README.md) explica cómo se resuelven diferencias entre fuentes y la [guía documental](../lib/procedencia/README.md) describe la reproducción de los facsímiles.
