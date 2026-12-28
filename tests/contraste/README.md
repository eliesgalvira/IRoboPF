# Contraste fiscal independiente

Compara dos motores con oráculos externos y deja fijados sus fallos
conocidos. Ningún archivo de esta carpeta importa importes de `lib/`; la
matriz de terminado solo lee la cobertura del catálogo normativo.

- `liquidarIrpfAnual` (modo canónico), a través de `CasoFiscalAnual`
  (`adaptador.ts`).
- `liquidarCorte1`, el liquidador puro del Corte 1 sobre el catálogo C1, a
  través de `HechosCorte1` (`adaptador-corte1.ts`, `motor-corte1.ts`).

```sh
bun run contraste -- --salida /tmp/matriz.md             # matriz de liquidarIrpfAnual
bun tests/contraste/cli.ts corte1 --salida /tmp/c1.md     # antes y después del Corte 1
bun tests/contraste/cli.ts terminado --salida /tmp/t.md   # matriz de terminado del Corte 1
bun run test                                             # trinquetes de ambos motores
bun run contraste:linea-base                             # tras revisar un cambio de motor
```

## Suites

Cada carpeta de `suites/` tiene `casos.json` (hechos e importes del oráculo),
`linea-base.json` (lo que devuelve hoy `liquidarIrpfAnual`, fallos incluidos)
y `linea-base-corte1.json` (lo mismo para `liquidarCorte1`). Cada test falla
ante cualquier diferencia, también ante una mejora, para que la línea base no
mienta.

| Oráculo | Papel | Estado |
| --- | --- | --- |
| Renta WEB Open | Verdad: fija la nota del motor y manda sobre el banco | 85 casos (2018, 2019, 2020 y 2025) |
| Banco normativo 2026-11-29 | Regresión frente a la norma verificada | 150 casos |

Las casillas que Open no muestra se omiten en `esperado` y quedan como
`sin_oraculo`. Si falta un total de cuota y constan sus dos partes, el total se
reconstruye sumándolas. Un caso o corte sin ningún campo contrastado queda como
`sin_cobertura`, nunca como `coincide`.

### Renta WEB Open

`suites/renta-web-open/casos.json` sale de las capturas que conserva la rama
archivada `procedencia-documental`, leída por commit fijo y sin fusionar. El
generador comprueba el SHA-256 de cada fuente y excluye, con su motivo, toda
captura que no cabe en el modelo de hechos sin aproximar:

```sh
bun tests/contraste/generar-open.ts
```

- 2018–2020: casillas `acreditada` con el mismo importe en PDF y SES. Las
  `reserva` (0023, 0414) no se usan.
- 2025: variables de la sesión guardada con correspondencia SES → casilla
  verificada por la fuente. Las 558 casillas de los 32 perfiles salariales se
  cotejaron además una a una contra el texto de su PDF, sin diferencias.
- `esperado` toma una casilla solo si su número coincide con el del Modelo 100
  del año. `trazabilidad` guarda todas las observadas, las huellas de SES y PDF
  y la cabecera de la sesión.
- En 2018–2020 Open no muestra la cuota íntegra (0545, 0546) y sí acredita la
  cuota general (0532, 0533). Sin base del ahorro son el mismo importe, así que
  `esperado` toma la cuota íntegra de ahí y `trazabilidad.equivalencias` lo
  registra. Las demás casillas que Open acredita y no se puntúan (0025, 0505,
  0511, 0512, 0528–0531, 0585–0587, 0595, 0596, 0609, 0610, 0670) no tienen
  campo en el contraste o repiten uno ya contrastado.
- Las cuotas sindicales y las de colegio profesional obligatorio (art. 19.2.d)
  se guardan por separado, porque el límite de 500 € solo afecta al colegio.

`liquidarIrpfAnual` no contrasta ninguno de los 85: `CasoFiscalAnual` solo
recibe el íntegro del trabajo y calcula la cotización con el modelo legacy,
mientras que Open usa las cotizaciones efectivas (2025 Andalucía: 1.040,00 € en
Open, 1.036,80 € en el motor).

`liquidarCorte1` recibe las cotizaciones efectivas y liquida los 85 sin
discrepar: 19 coinciden al céntimo en todas las casillas que Open fija, 49
dependen de un medio céntimo exacto y 17, todos de 2018, de la lectura de la
DA 47.ª.1 LIRPF. Ni los empates ni las lecturas cuentan como acierto.

El motor repite la liquidación con cada redondeo que la norma no fija resuelto
de otra forma (`LiquidacionCorte1.alternativas`):

- **Medio céntimo exacto.** Todo paso que cae justo en medio céntimo, en el
  trabajo o en una casilla de escala, se recalcula hacia abajo. La política
  monetaria lo sube por analogía (Ley 46/1998, art. 11; REDONDEAR1), pero
  ningún Modelo 100 fija el desempate. Open no lista empates: los 49 salen de
  la traza del motor. En 43 Open da el importe al alza y en 6 el de la baja: el
  perfil 3 de 2019 y 2020 en la 0500 (1.236,855 en el art. 20) y la cuota
  general estatal 0532 de los perfiles 31 de 2018, 2019 y 2020 y del 92 de 2018
  (3.109,695 y 4.113,255 en la escala).
- **Reducción mixta de 2018.** La DA 47.ª.1 (añadida por el art. 59.Dos de la
  Ley 6/2018) incrementa «la cuantía» de la reducción a 31-12-2017 en la mitad
  de la diferencia positiva con «el importe» de la de 1-1-2019. No dice si cada
  cuantía se consigna antes al céntimo, y el Manual de Renta 2018 (págs. 120-121
  y caso práctico del cap. 3, 1.646,25 €) no fija el redondeo y su ejemplo sale
  exacto. La principal es la exacta, con un único redondeo; la
  alternativa lleva R2017, R2019 y la semidiferencia al céntimo, con cada
  desempate. Solo es lectura no fijada el campo cuyo importe cambia entre
  lecturas. En 11 de los 17 Open da el de la exacta y en 6 el de las cuantías:
  la 0500 de los perfiles 1, 116, 14, 148, 53 y 165, con el arrastre a la 0532
  de 53 y 148. En el 165 la semidiferencia por cuantías cae en 1.764,035 y Open
  la baja. Fuera de 2018 la reducción no tiene esta lectura.

Sin esas alternativas (`MOTOR_SIN_ALTERNATIVAS` en `corte1-open.test.ts`) esos
doce casos discrepan en un céntimo, y el contraste conserva para ellos la
hipótesis más débil que reproduce el de Open, sin acreditar su código:
`redondeo-por-cuantias-open` en cinco de la 0500 y `redondeo-ieee754-open` en
el 165 y en las cuatro 0532. La 0500 del perfil 3 de 2019 y 2020
(`open2019-seed20261104-3` y `open2020-seed20261104-3`) queda sin clasificar.
Un modelo que calcula con dobles en euros y
redondea al céntimo, ½ hacia arriba, la representación decimal más corta de
cada doble reproduce la 0500 de los 48 casos de 2018 a 2020 (la fórmula exacta,
40) y la 0528 de los 48: de sus 19 medios céntimos, Open baja los 4 cuyo doble
se escribe por debajo de la mitad (3109.6949999999997 y 4113.254999999999). Es
compatibilidad observada. El motor no imita la aritmética binaria: ninguna
regla decimal uniforme reproduce a la vez esos 4 y los otros 15, ni los dos
medios céntimos del art. 20 de 2019 (Open baja 1.236,855 y sube 1.238,955).

El veredicto ya no marca como discrepancia un redondeo de medio céntimo a la
baja en todo; ese error lo detectan las líneas base y las pruebas con cifras
fijas.

## Matriz de terminado

`matriz-terminado.ts` calcula al vuelo una celda por ejercicio (2012–2026) ×
territorio de régimen común × componente del Corte 1 (trabajo, escala general,
ahorro y mínimos), cruzando la cobertura del catálogo normativo con el
contraste. Nadie la edita a mano. `cli.ts terminado` la juzga con
`liquidarCorte1` y muestra en la cabecera la línea base de los dos motores.
Estados, de mejor a peor:

- `verde_open`: el catálogo cubre la celda y un caso de Open coincide.
- `verde_casilla`: el catálogo la cubre y el banco coincide casilla a casilla;
  Open no la ha contrastado. Solo acredita regresión.
- `pendiente(causa)`: lectura del catálogo sin adjudicar, ejercicio
  provisional, caso inexpresable, empate, lectura de la norma no fijada,
  arrastre, caso sin comparación efectiva o ningún oráculo.
- `sin_cobertura`: el catálogo no tiene regla (o no modela el componente).
- `rojo`: un oráculo fija un importe que el motor no reproduce.

Manda Open: si discrepa, la celda es roja aunque el banco coincida. Open solo
anula una discrepancia del banco cuando contrasta los mismos hechos fiscales
(mismo ejercicio y territorio) y confirma esa misma casilla. Un acierto de Open
sobre otro contribuyente de la celda no borra el rojo del banco: la celda sigue
en rojo y señala ambos casos. Terminado y publicable significa cero rojos. Un
caso pendiente (empate, lectura no fijada…) no impide el verde que acreditan
otros casos de la misma celda, ni cuenta en él: la matriz lo lista junto a la
celda.

Un caso que no compara ningún campo del componente (Open solo fija la 0500, o
fija una casilla que el motor no expone) queda como `SinComparacion`, con los
campos sin casilla y los no expuestos. Nunca cuenta como discrepancia ni como
acierto. El informe lista todos los casos de Open sin contrastar, también los
que están junto a un verde del banco.

## Cómo leer la matriz

- **Primer corte**: casos sin deducciones en cuota (escalas, mínimos, trabajo y
  ahorro). Los casos con deducciones se juzgan aparte.
- **Inexpresable**: el contrato del motor (`CasoFiscalAnual` o `HechosCorte1`)
  no admite algún hecho del caso. Ningún adaptador aproxima; solo aplican las
  sustituciones declaradas en `adaptador.ts` o `adaptador-corte1.ts`, con sus
  condiciones.
- **No soportado**: el motor devuelve un error tipado. `liquidarCorte1` falla
  cerrado ante una regla fuera del corte (reducciones de la base, exenciones
  de la vivienda habitual o de dividendos, rendimientos irregulares), hechos
  fuera del período impositivo o un hecho que no fija el importe, y nunca
  inventa una cifra.
- **Origen / arrastre**: una divergencia es de origen si no diverge ninguna de
  sus dependencias directas.
- **Empate ½ c**: el banco redondea los medios céntimos hacia arriba y el
  Modelo 100 no fija el desempate. Esos casos nunca cuentan como acierto.
  También cuentan los que no lista el banco y señala la traza del motor:
  `liquidarCorte1` repite la liquidación con cada medio céntimo exacto hacia
  abajo y solo es empate el campo cuyo importe cambia. Si el importe del
  oráculo no sale con ningún desempate, el campo discrepa.
- **Lectura no fijada**: el importe cambia con otra lectura de la norma que su
  texto no descarta (hoy, la reducción mixta de 2018 con cada cuantía al
  céntimo) y el oráculo da el de una de ellas. Nunca cuenta como acierto. Si
  no da el de ninguna, el campo discrepa.

## Regenerar el banco normativo

`casos.json` se deriva del respaldo de fuentes verificadas, que vive fuera de
Git. El generador comprueba el SHA-256 del banco y del manifiesto antes de
escribir:

```sh
bun tests/contraste/generar-banco.ts --fuentes <directorio del respaldo>
```

Los errores del respaldo verificados contra la norma y el modelo del ejercicio
viven en `CORRECCIONES` del generador, con su fundamento, y regenerar los
conserva.
