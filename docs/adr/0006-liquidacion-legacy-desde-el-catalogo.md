# Liquidación legacy desde el catálogo

`ParametrosNormativosIrpf` lee la escala general y los mínimos, estatales y autonómicos, del catálogo normativo (ADR 0005), que pasa a ser la única transcripción de esas leyes. Donde la liquidación legacy da otro resultado, la diferencia es una fila de `lib/dominio/irpf/comunidades/discrepancias-legacy.ts`: territorio, devengos y qué cambia. Borrar una fila es adoptar en ese punto lo que dice el catálogo.

**Considered Options**

- Una tabla por año derivada de la de 2025 por diferencias: es lo que había. Una ley vigente ocho ejercicios se escribía ocho veces y cambiar 2025 cambiaba en silencio los años que se apoyaban en él.
- Una lista de modificaciones por territorio: quita la repetición, pero sigue siendo una segunda transcripción que hay que contrastar con el catálogo.
- El catálogo con sus discrepancias a la vista: se elige.

**Consequences**

Las funciones de la liquidación legacy piden `CatalogoNormativo`: compilarlo es asíncrono y se hace una vez, en el borde. Cada consulta de parámetros cuesta unas diez veces más que con las tablas (de 0,02 a 0,2 ms).

Un hueco del catálogo o una lectura `Pendiente` en un ejercicio admitido es un defecto y detiene la liquidación: no se sustituye por otro año.
