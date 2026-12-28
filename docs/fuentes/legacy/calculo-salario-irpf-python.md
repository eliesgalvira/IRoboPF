# Cálculo de salario e IRPF legacy

El proyecto original era un cuaderno que escribía
`Auditoria_Integral_Nominas_e_Inflacion_2012_2026.xlsx`. No es una fuente normativa: fija las
cifras históricas que el modo compatible reproduce.

- Archivo original: `Calculo_Salario_IRPF.py`, retirado del árbol. Sigue en el historial de Git:
  blob `40318220fa69b49c1ed2332d1972089e9b3e6521`, SHA-256
  `16deef52f91a3aee30da6f8ec76df941cd4c4449c5bd20d1807caee1b52bdc6e`.
- Transcripción ejecutable: `tests/oraculo-legacy/calculo-salario-irpf.ts`, línea a línea y con la
  misma aritmética de coma flotante.
- Excel original: SHA-256 `106c8cd765c60d587938939fff5b0dec8ff1ea76b690eee142fc59e16739c1a7`,
  151.830.635 bytes, fuera del repositorio. `tests/oraculo-legacy/huellas.json` sella cada una de
  sus 18 hojas y `nu scripts/comprobar.nu pesadas` comprueba que la transcripción da las mismas
  celdas, sin tolerancia. Con el libro a mano, el sello se rehace con
  `bun scripts/huellas-excel-legacy.ts <ruta.xlsx>`.
