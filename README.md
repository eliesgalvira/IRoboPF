# IRoboPF

IRoboPF es una herramienta educativa para entender la progresividad en frío, el
cálculo del IRPF y el impacto de las normas fiscales y laborales aprobadas en
España a lo largo del tiempo.

El proyecto persigue una idea sencilla: hacer legible lo que normalmente queda
enterrado en tramos, mínimos, deducciones, cotizaciones, retenciones, IPC y
redondeos. No basta con dar un resultado. IRoboPF intenta mostrar de dónde sale,
qué norma lo mueve y cuánto cambia cuando se compara con otros años.

No es una asesoría fiscal ni una nómina. Es una aplicación divulgativa y de
auditoría para razonar sobre casos fiscales soportados, comparar escenarios y
detectar efectos que una calculadora opaca no explica.

## Origen

IRoboPF nace a partir de la
[Calculadora de Salarios y Progresividad en Frío](https://github.com/jongonzlz/Calculadora-de-Salarios-y-Progresividad-en-Fr-o).
Ese repositorio aportó el modelo Python inicial y el Excel histórico que sirven
como referencia de migración.

Este proyecto conserva esa referencia como oracle legacy, pero separa dos
objetivos:

- reproducir salidas observables del Excel original cuando haga falta validar
  compatibilidad;
- construir un motor fiscal explicable, trazable y extensible, con dinero
  decimal y redondeos explícitos.

## Qué contiene

La aplicación es una sola página que liquida un caso fiscal anual en el
navegador y enseña de dónde sale cada cifra:

- **Hoja**: las casillas de la liquidación en el orden del cálculo, de los
  rendimientos a la cuota resultante y al resultado a ingresar o a devolver. Los
  datos del caso se editan sobre la propia hoja: escribiendo el importe, con las
  flechas o arrastrándolo. Unos carriles de color enseñan qué casillas alimentan
  la elegida.
- **Lente**: para la cifra elegida, su fórmula, la cuenta con los importes del
  caso, los tramos de la escala cuando los hay y las normas que la fijan. En un
  móvil es una hoja que sube desde abajo.
- **Comparar**: el mismo caso con la normativa de un año anterior, en euros del
  año de referencia ajustados por IPC, o con la de otra comunidad, columna a
  columna y con la diferencia.
- **Auditar**: contrasta una declaración ya hecha, la de ejemplo o una pegada en
  JSON, con la liquidación de la ley. Señala las casillas donde se aparta y hasta
  dónde arrastra esa diferencia.
- **BOE**: el pasaje que fija cada cifra en el facsímil sellado del BOE, con su
  huella SHA-256 comprobada en el navegador y el título oficial de la norma.
- **Gráficas**: el tipo efectivo según el salario de un asalariado sin hijos ni
  otras rentas, frente al de un año anterior y con tu caso encima; el reparto del
  coste laboral hasta el salario neto, y tu base en cada escala, tramo a tramo.

Lo que se ve (caso, vista, comparación, cifra elegida y tema) vive en el
fragmento de la URL: un enlace reproduce la misma página.

El motor cubre, según el caso soportado:

- rendimientos del trabajo;
- rendimientos de capital inmobiliario;
- ganancias y pérdidas patrimoniales;
- base imponible general y base del ahorro;
- mínimos personales, familiares y por discapacidad;
- escalas estatales y autonómicas;
- reducciones por rendimientos del trabajo;
- deducciones autonómicas de 2025, excepto regímenes forales: 346 de las 351
  se calculan con los datos de su solicitud, tres se liquidan desde los hechos
  del caso y dos solo aplican el importe declarado;
- cotizaciones sociales del trabajador y de la empresa;
- retenciones del trabajo;
- obligación de declarar;
- IPC de diciembre del INE para comparaciones reales; el de 2026 es una previsión.

Los datos normativos están versionados como código y acompañados, cuando existe
trazabilidad suficiente, por fuentes normalizadas en `docs/fuentes/`.

## Cómo hostearlo

IRoboPF es un sitio estático: `bun run build` deja en `dist/` todo lo que se
publica. El cálculo fiscal se ejecuta en el navegador de quien lo usa, con el
mismo motor que la CLI y el servidor MCP. Ni salarios ni casos fiscales salen
del navegador, y no hay ningún servidor de cálculo que desplegar.

Requisitos: Bun (o el entorno fijado con `nix develop`).

```bash
bun install --frozen-lockfile
bun run dev      # desarrollo, en http://localhost:5173
bun run build    # sitio estático en dist/
bun run start    # sirve dist/ en local para revisarlo
```

Para publicarlo basta con servir `dist/` desde cualquier alojamiento de
ficheros estáticos. En Vercel, `vercel.json` fija la instalación, la orden de
build, la carpeta de salida y la caché de `/assets/`, cuyos nombres llevan huella. El sitio usa rutas relativas, así que también funciona desde
una subcarpeta o un espejo estático.

Las direcciones de la versión anterior siguen abriendo: `/auditoria` lleva a las
gráficas por salario, `/liquidacion-irpf` a la hoja y `/errata` conserva la nota
sobre el redondeo del script Python. `/auditoria` descarta `perfil=pareja_con_hijos`,
`rango` y `grafica`, porque las gráficas solo cubren al asalariado sin hijos.
El alojamiento tiene que servir `auditoria.html` en `/auditoria`; en Vercel ya
lo hace `vercel.json`.

### Originales del BOE (opcional)

Los facsímiles sellados de `lib/procedencia/facsimiles/` viajan dentro del
sitio y el navegador comprueba su huella SHA-256. Los documentos originales
completos no se guardan en el repositorio. Si quieres que el navegador también
compruebe los originales sin que el usuario los descargue a mano, publica el
almacén direccionado por contenido de `bun run procedencia obtener` (ficheros
`sha256/<huella>`) en un cubo R2 con dominio público y construye con su URL base.
Con un remoto `r2` de rclone (tipo `s3`, proveedor `Cloudflare`):

```bash
rclone copy --immutable --header-upload "Cache-Control: public, max-age=31536000, immutable" \
  <almacén>/sha256 r2:<cubo>/boe/sha256
VITE_BOE_ARCHIVO_URL=https://<dominio-del-cubo>/boe bun run build
```

El cubo necesita esta política CORS, porque el sitio lee los ficheros desde otro
origen:

```json
[{ "AllowedOrigins": ["*"], "AllowedMethods": ["GET", "HEAD"] }]
```

En Vercel la variable va en el entorno de build del proyecto. Vale cualquier otro
almacenamiento estático que sirva las mismas rutas con CORS.

Sin esa variable el sitio funciona igual: enlaza a boe.es y deja comprobar en
local la huella de un original que el usuario haya descargado.

Comprobaciones antes de desplegar o de publicar una rama (las mismas que ejecuta
CI, con las herramientas fijadas por `flake.lock`): tipos, lint, Vitest, build
y privacidad, que revisa también el `dist/` recién compilado.

```bash
nix develop -c nu scripts/comprobar.nu rapidas
```

Validaciones legacy pesadas (el Excel histórico celda a celda y la liquidación
euro a euro):

```bash
nix develop -c nu scripts/comprobar.nu pesadas
```

Regenerar el fixture canónico tabular:

```bash
bun run fixture:canonico-tabular
```

## Arquitectura

La arquitectura está documentada en `GLOSSARY.md` y en `docs/adr/`. Esta sección
resume las decisiones que más condicionan el código.

### Dominio antes que pantalla

La UI vive en `web/`. El cálculo vive en `lib/dominio/`.

Esa separación evita que una pantalla decida reglas fiscales. La hoja, la
comparación, la auditoría de una declaración y las gráficas presentan la misma
liquidación, y el lenguaje del dominio sigue siendo el mismo: caso fiscal
anual, liquidación, retención, cotización, mínimo, deducción, escala, impacto
normativo y rastro de cálculo.

### Legacy y canónico no son lo mismo

El proyecto original es imprescindible para validar la migración, pero no debe
dictar la arquitectura futura.

Por eso existen dos modos:

- **compatible legacy**: reproduce contratos observables del Excel histórico,
  incluidos nombres de hojas, columnas, orden y redondeos heredados cuando se
  audita compatibilidad;
- **canónico**: usa dinero decimal, redondeo half-up en fronteras explícitas y
  valores intermedios con significado fiscal.

Esta decisión viene de `docs/adr/0001-separar-modo-compatible-legacy-y-modo-canonico.md`.
Permite comprobar que no se rompe la referencia histórica sin convertir floats o
redondeos implícitos en verdad permanente.

### Motor legacy, retenciones y liquidación anual

El cálculo inicial mezclaba salario neto, IRPF simplificado, cotizaciones,
comparaciones por IPC, auditoría y exportación. Esa mezcla era útil para empezar,
pero impedía crecer sin confundir conceptos.

Ahora hay fronteras separadas:

- `lib/dominio/compatibilidad-legacy/`: perfil histórico de progresividad en frío
  y contratos observables del modelo original.
- `lib/dominio/irpf/liquidacion/`: liquidación anual del IRPF.
- `lib/dominio/irpf/retenciones/`: procedimiento de retención del trabajo.
- `lib/dominio/laboral/`: cotizaciones sociales.
- `lib/dominio/auditoria/`: auditoría de progresividad en frío e impacto
  normativo histórico.
- `lib/export/`: exportaciones educativas y compatibles.

La razón está en `docs/adr/0003-separar-motor-legacy-retenciones-y-liquidacion-anual.md`:
una retención no es una declaración anual, y una auditoría histórica no debe
depender de atajos del Excel legacy.

### Effect para capacidades

El dominio usa Effect v4 para modelar capacidades con frontera clara:
liquidación anual, retenciones, auditoría, parámetros normativos, política
monetaria, cotizaciones, rendimientos, bases, mínimos, escalas, deducciones y
explicación.

No cada función pura es un servicio. La aritmética simple sigue siendo simple.
Effect se reserva para dependencias explícitas, composición, errores recuperables
tipados y ausencia legítima sin `null` ni `undefined`.

La decisión está en `docs/adr/0004-refactorizar-dominio-con-servicios-effect.md`.
El objetivo es que un caso no soportado sea visible, testeable y recuperable, no
un cero silencioso ni una excepción accidental.

### Dinero exacto y redondeos visibles

Los importes monetarios se representan con decimal exacto. El redondeo ocurre en
fronteras declaradas: salida pública, exportación o comparación.

Esto importa porque el proyecto explica céntimos, no solo tendencias. Un float
puede ocultar o inventar diferencias de un céntimo; para una herramienta de
auditoría, ese ruido acaba pareciendo una regla fiscal.

### Ejecución local

La aplicación prioriza ejecución local: los cálculos y exportaciones se hacen sin
mandar el salario del usuario a un servidor de cálculo. La decisión está en
`docs/adr/0002-ejecucion-local-de-calculo-y-exportacion.md`.

La consecuencia es que las exportaciones grandes y los barridos salariales deben
cuidar el rendimiento del navegador. Cuando hace falta, el código usa ejecución
incremental, progreso visible y fixtures para validar contratos pesados sin
obligar a correrlos siempre.

### Normativa trazable

La normativa no se trata como texto decorativo. Primero se normaliza en fuentes
legibles; después se convierte en parámetros y reglas ejecutables.

Esto permite preguntar por qué existe un número, de qué fuente sale y qué parte
del resultado cambia cuando se modifica una medida normativa. También evita que
la UI sea la única documentación de una regla fiscal.

## Tests

La suite combina pruebas unitarias, caracterización legacy, equivalencia tabular,
fronteras de arquitectura y casos de dominio fiscal.

Comando habitual:

```bash
bun run test
```

Pruebas pesadas:

```bash
bun run test:pesadas
```

Las pruebas pesadas existen porque parte del valor del proyecto es demostrar que
el motor nuevo puede compararse contra el oracle histórico sin depender de una
captura visual ni de una hoja de cálculo abierta a mano.

## Aviso

IRoboPF es una herramienta educativa. Sus resultados dependen de los datos
normativos versionados, las hipótesis declaradas y los casos soportados por el
motor. No sustituye a una revisión profesional fiscal, laboral o contable.
