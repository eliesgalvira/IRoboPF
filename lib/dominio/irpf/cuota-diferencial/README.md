# Cuota diferencial (F9)

Cierre de la autoliquidación del IRPF de 2012 a 2026: de la cuota líquida
incrementada a la cuota resultante, la cuota diferencial (art. 79 LIRPF) y el
resultado a ingresar o a devolver, más el simulador del tipo de retención del
trabajo. Es dominio puro: no lee ficheros ni red y no depende de la UI.

## Puntos de entrada

| Función                                                                                                                                                             | Qué devuelve                                                                                                                                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `cerrarCuotaDiferencial` (`cierre-cuota-diferencial.ts`)                                                                                                            | Casillas del Modelo 100 en orden, cuota resultante, cuota diferencial, resultado, límite de devolución del art. 103 y empates a medio céntimo |
| `simularRetencionTrabajo` (`retencion-trabajo/simulador-retencion-trabajo.ts`)                                                                                      | Tipo e importe anual del procedimiento general (arts. 82-86 RIRPF) con la traza de cada paso                                                  |
| `tipoRetencionCapitalMobiliario`, `tipoRetencionRentaGeneral`, `tipoRetencionFijoTrabajo`                                                                           | Porcentajes fijos de retención por fecha                                                                                                      |
| `calcularDeduccionDobleImposicionInternacional`, `calcularDeduccionMaternidad`, `calcularDeduccionesArt81Bis`, `calcularDeduccionArt80Bis`, `calcularDeduccionDa61` | Cada deducción por separado                                                                                                                   |

Todas devuelven un `Effect` que falla con `EntradaCuotaDiferencialInvalida` o
`SupuestoCuotaDiferencialNoSoportado` (`errores.ts`); nunca un cero silencioso.

## Procedencia y redondeo

Cada paso y cada casilla llevan referencias al texto consolidado del BOE
(`procedencia.ts`): bloque, redacción (`id_norma`) y fecha de efectos. El
estado es `verificado_boe` si la regla se ha cotejado con ese texto y
`pendiente_verificacion` si procede de un criterio de la AEAT o de una
interpretación, con una nota que dice cuál. Los números de casilla salen del
anexo de cada orden anual del Modelo 100 publicada en el BOE (2012-2025); sin
orden publicada (2026) las casillas quedan `pendiente_verificacion`, y un paso
sin ninguna referencia nunca sale verificado.

En los ejercicios cuyos parámetros de retención cambian dentro del año, el
simulador no supone el 31 de diciembre: exige `fechaPago`, el `mesDevengo` en
2012 y 2023 (el corte de enero va por devengo) y `diferimientoPagador` para
los pagos de las ventanas de julio de 2015 y 2018 y de febrero de 2024.
`calcularRetencionTrabajoAeat` (`retenciones/`) sigue el algoritmo de la AEAT
de 2026 en 2025 y 2026 y este simulador en los demás ejercicios, así que sin
fecha de pago rechaza 2012, 2015, 2018, 2023 y 2024. En esos otros ejercicios
`limite43Centimos` es la cuota cuando el límite del art. 85.3 RIRPF no se
aplica, y no el límite calculado que devuelve el algoritmo de 2026.

Las casillas calculadas se liquidan al céntimo con la mitad hacia arriba y las
siguientes operan sobre importes ya liquidados, como las fórmulas impresas. Los
tipos «con dos decimales» se truncan, como el algoritmo de retenciones y el
Manual de la AEAT; el resultado guarda el valor redondeado para ver cuándo la
elección cambia el importe.

## Comprobaciones

La configuración raíz de Vitest recoge las pruebas de `lib/**/*.test.ts` junto
con `tests/**/*.test.ts`:

```bash
bun run test
vitest run --dir lib/dominio/irpf/cuota-diferencial --maxWorkers=1
```

## Fuera de alcance

Regularización del tipo a lo largo del año (art. 87 RIRPF), Ceuta y Melilla y
La Palma, procedimiento especial de pensiones (art. 89), incremento de custodia
de hijos adoptados, incrementos de maternidad no aplicados en 2020-2021 que el
modelo de 2022 recoge en sus casillas 1912 a 1916, y casilla de discrepancia de
criterio (0669).
