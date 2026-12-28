# Bases imponible y liquidable del IRPF (2012-2026)

Calcula, para un ejercicio de 2012 a 2026, las rentas que integran la base
imponible general y la del ahorro, su integración y compensación, las
reducciones hasta la base liquidable y las partidas que pasan al ejercicio
siguiente. Cada paso devuelve sus importes en céntimos y las redacciones del
BOE que aplica, con un estado de verificación explícito.

Es un módulo de dominio puro: no depende de la liquidación anual
(`liquidar-irpf-anual.ts`) ni la modifica. Recibe ya calculados los
rendimientos del trabajo (neto del art. 19 y neto reducido tras el art. 20).

## Uso

```ts
import { Effect } from "effect"

import { calcularBasesIrpf } from "@/lib/dominio/irpf/base-imponible/calcular-bases"
import { sinPartidasPendientesCompensacion } from "@/lib/dominio/irpf/base-imponible/integracion-compensacion"

const bases = Effect.runSync(
  calcularBasesIrpf({
    anio: 2025,
    tributacion: { _tag: "Individual" },
    rendimientosTrabajo: [
      {
        titular: "declarante",
        rendimientoNetoCentimos: 3_600_000,
        rendimientoNetoReducidoCentimos: 3_600_000,
      },
    ],
    capitalMobiliario: [],
    capitalInmobiliario: [],
    inmueblesConImputacion: [],
    actividades: [],
    gananciasPatrimoniales: [],
    previsionSocial: { declarante: { aportacionesPropiasCentimos: 150_000 } },
    pendientes: {
      compensacion: sinPartidasPendientesCompensacion,
      basesLiquidablesGeneralesNegativas: [],
    },
  })
)

bases.baseLiquidableGeneralSometidaAGravamenCentimos // 3_450_000
bases.pendientesSiguienteEjercicio // entrada `pendientes` del año siguiente, tal cual
bases.traza // pasos con importes, referencias BOE y verificación
```

Un caso reconocido pero no modelado falla con `BaseImponibleNoSoportada`
(motivo y precepto), nunca con un cero. También falla cuando falta un dato
que cambia el resultado:

- 2012-2014: `elegibleExencionDividendos` en cada rendimiento del art. 25.1
  (exención de 1.500 euros del art. 7.y).
- Contratos de vivienda de la Ley 12/2023 en zona tensionada:
  `cumpleLimiteRentaArt17_6LAU` (sin él no se sabe si hay reducción).
- Desde 2023, `rendimientosIntegrosTrabajoEmpresaCentimos` del instrumento de
  empleo cuando el umbral de 60.000 euros cambia el multiplicador.
- 2021-2022: la `procedencia` de cada exceso de previsión social anterior
  (aportación del contribuyente o contribución del promotor). Los excesos que
  calcula el módulo ya la llevan.
- Fechas que no son civiles (`AAAA-MM-DD` existentes) o adquisiciones
  posteriores a la transmisión.

Los excesos de gastos inmobiliarios y de previsión social se arrastran por
`pendientes`; si vienen a la vez en el inmueble o en las aportaciones, el
cálculo falla para no aplicarlos dos veces.

## Verificación

- `verificado_boe`: la regla y sus parámetros están en el texto consolidado
  del BOE (API de datos abiertos, todas las redacciones) para ese ejercicio.
  Cada referencia indica norma, bloque, precepto, norma que dio la redacción y
  fecha de efectos; sin cláusula de efectos se sigue el art. 10.2 LGT.
- `pendiente_verificacion`: siempre con motivos. Por ejemplo, el ejercicio
  2026 (no devengado a la fecha del cotejo, 19-12-2026), el límite de
  previsión social de 2022 o el prorrateo temporal de la amortización.
- El Manual práctico de Renta 2025 de la AEAT figura como testigo de campaña
  y sus casos resueltos son oráculos de los tests.

Normas y fechas que conviene conocer: el límite de compensación de pérdidas
generales es del 25 % en 2012 y del 10 % solo en 2013-2014 (Ley 16/2012, con
efectos desde 2013); la DT 7.ª fija el destino de los saldos pendientes de
2009-2014; los contratos de vivienda celebrados después del 1-12-2026 siguen
el régimen del Real Decreto-ley 29/2026, que no se modela.

## Comprobaciones

La configuración raíz de Vitest recoge las pruebas de `lib/**/*.test.ts` junto
con `tests/**/*.test.ts`:

```bash
bun run test
bun run test -- --dir lib/dominio/irpf/base-imponible --maxWorkers=1 --no-file-parallelism
nu lib/dominio/irpf/base-imponible/tests/mutaciones.nu   # 22 mutaciones que deben fallar
```

## Fuera de alcance

- Reducciones de los arts. 53 y 54 (discapacidad y patrimonios protegidos),
  disp. adic. 11.ª (deportistas), seguros colectivos de dependencia y seguros
  de dependencia a favor de terceros (art. 51.5).
- Reducciones del art. 32 (actividades) y la opción del art. 26.1 RIRPF; las
  actividades en estimación directa normal u objetiva.
- Rendimientos irregulares negativos o por encima de 300.000 euros, y el
  régimen de arrendamiento de vivienda del Real Decreto-ley 29/2026.
- La cuantificación de cada ganancia o pérdida (arts. 33 a 39): llega dada.
