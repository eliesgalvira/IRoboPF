# Mutaciones deliberadas del módulo de bases imponible y liquidable.
#
# Cada mutación altera una regla normativa concreta; la suite del módulo debe
# fallar con todas. El fichero mutado se restaura tras cada ejecución.
#
# Uso, desde la raíz del repositorio y con bun y nu en el PATH:
#   nu lib/dominio/irpf/base-imponible/tests/mutaciones.nu

const modulo = "lib/dominio/irpf/base-imponible"

const mutaciones = [
  {
    regla: "art. 48.b: límite del 10 % en 2013-2014"
    fichero: "normativa.ts"
    buscar: 'porcentajeLimite: new Decimal("0.10"),'
    reemplazo: 'porcentajeLimite: new Decimal("0.25"),'
  }
  {
    regla: "DA 12.ª: compensación cruzada del 15 % en 2016"
    fichero: "normativa.ts"
    buscar: '2016: "0.15",'
    reemplazo: '2016: "0.25",'
  }
  {
    regla: "DA 56.ª: 7 % de gastos de difícil justificación en 2023"
    fichero: "normativa.ts"
    buscar: '{ porcentaje: new Decimal("0.07"), topeAnualCentimos: 200_000 },'
    reemplazo: '{ porcentaje: new Decimal("0.05"), topeAnualCentimos: 200_000 },'
  }
  {
    regla: "DT 38.ª: contratos desde el 26-05-2023 con la Ley 12/2023"
    fichero: "normativa.ts"
    buscar: 'if (fechaCelebracionContrato < ENTRADA_EN_VIGOR_LEY_12_2023) {'
    reemplazo: 'if (fechaCelebracionContrato <= ENTRADA_EN_VIGOR_LEY_12_2023) {'
  }
  {
    regla: "art. 85: diez períodos impositivos anteriores para el 1,1 %"
    fichero: "normativa.ts"
    buscar: 'revision.anioEntradaEnVigor >= anio - 10 &&'
    reemplazo: 'revision.anioEntradaEnVigor >= anio - 9 &&'
  }
  {
    regla: "art. 49.1: límite conjunto de la compensación cruzada"
    fichero: "integracion-compensacion.ts"
    buscar: 'techoContraGanancias - rendimientosCompensados'
    reemplazo: 'techoContraGanancias'
  }
  {
    regla: "arts. 48-49: plazo de cuatro años (incluido el cuarto)"
    fichero: "partidas-pendientes.ts"
    buscar: 'partida.anioOrigen >= anio - plazo && partida.anioOrigen < anio'
    reemplazo: 'partida.anioOrigen > anio - plazo && partida.anioOrigen < anio'
  }
  {
    regla: "art. 23.1.a.1.º: excesos anteriores comparten el límite del rendimiento íntegro"
    fichero: "capital-inmobiliario.ts"
    buscar: 'limite - pendientes.aplicadoCentimos'
    reemplazo: 'limite'
  }
  {
    regla: "art. 23.2 (2011-2014): la reducción alcanza al rendimiento neto negativo"
    fichero: "capital-inmobiliario.ts"
    buscar: '    base: rendimientoNeto,'
    reemplazo: '    base: parteNoNegativa(rendimientoNeto),'
  }
  {
    regla: "art. 52 (2012-2014): 50 % para mayores de 50 años"
    fichero: "prevision-social.ts"
    buscar: '? regimen.valor.porcentajeRendimientosMayores50'
    reemplazo: '? regimen.valor.porcentajeRendimientos'
  }
  {
    regla: "art. 84.2.3.º: remanente de la reducción conjunta al ahorro"
    fichero: "base-liquidable.ts"
    buscar: 'const aplicada = aplicarConRemanente(estado, importe, true)'
    reemplazo: 'const aplicada = aplicarConRemanente(estado, importe, false)'
  }
  {
    regla: "art. 50.3: compensación de bases liquidables generales negativas"
    fichero: "base-liquidable.ts"
    buscar: 'parteNoNegativa(baseLiquidableGeneral)'
    reemplazo: '0'
  }
  {
    regla: "art. 5.1 CC: plazo que vence el último día del mes"
    fichero: "fechas.ts"
    buscar: 'Math.min(dia, diasDelMes(anioVencimiento, mes))'
    reemplazo: 'dia'
  }
  {
    regla: "arts. 23.1.a.1.º y 52.2: los excesos de `pendientes` llegan al inmueble"
    fichero: "calcular-bases.ts"
    buscar: 'conArrastres.push({ ...inmueble, excesosPendientes: arrastrados })'
    reemplazo: 'conArrastres.push(inmueble)'
  }
  {
    regla: "art. 82.1.2.ª: sin cónyuge en la unidad monoparental"
    fichero: "calcular-bases.ts"
    buscar: 'if (entrada.tributacion._tag === "ConjuntaMonoparental" && rentasDelConyuge) {'
    reemplazo: 'if (entrada.tributacion._tag === "ConjuntaMonoparental" && false) {'
  }
  {
    regla: "art. 16.2 RIRPF: sin 100 % por arrendatario joven con rendimiento negativo"
    fichero: "capital-inmobiliario.ts"
    buscar: 'const conDerecho = rendimientoNeto < 0 ? 0 : jovenes'
    reemplazo: 'const conDerecho = jovenes'
  }
  {
    regla: "art. 23.2 (Ley 12/2023): sin reducción si se incumple el art. 17.6 LAU"
    fichero: "capital-inmobiliario.ts"
    buscar: 'contrato.cumpleLimiteRentaArt17_6LAU === false'
    reemplazo: 'contrato.cumpleLimiteRentaArt17_6LAU === true'
  }
  {
    regla: "art. 46.a: fondos propios negativos no dan más del 100 % a la general"
    fichero: "capital-mobiliario.ts"
    buscar: "Decimal.max(\n    0,\n    new Decimal(cesion.fondosPropiosEntidadCentimos)"
    reemplazo: "Decimal.max(\n    -Infinity,\n    new Decimal(cesion.fondosPropiosEntidadCentimos)"
  }
  {
    regla: "art. 7.y (2012-2014): exención de dividendos hasta 1.500 euros"
    fichero: "normativa.ts"
    buscar: '? parametro<Centimos | undefined>(150_000, ['
    reemplazo: '? parametro<Centimos | undefined>(100_000, ['
  }
  {
    regla: "art. 5.1 CC y art. 46.b: solo fechas civiles existentes"
    fichero: "fechas.ts"
    buscar: 'dia <= diasDelMes(anio, mes)'
    reemplazo: 'dia <= 31'
  }
  {
    regla: "art. 52.1.b y art. 51 RIRPF (2021): excesos del contribuyente dentro del importe base"
    fichero: "prevision-social.ts"
    buscar: '? Math.min(tope - usado, importeBase - baseOcupada)'
    reemplazo: '? tope - usado'
  }
  {
    regla: "art. 52.1.b.1.º (desde 2023): multiplicador 1 solo por encima de 60.000 euros"
    fichero: "prevision-social.ts"
    buscar: 'rendimientosEmpresa > UMBRAL_RENDIMIENTOS_EMPRESA_LEY_31_2022'
    reemplazo: 'rendimientosEmpresa >= UMBRAL_RENDIMIENTOS_EMPRESA_LEY_31_2022'
  }
]

def ejecutar-suite []: nothing -> int {
  let salida = do { ^bun run test -- --dir $modulo --maxWorkers=1 --no-file-parallelism } | complete
  $salida.exit_code
}

def main [] {
  if (ejecutar-suite) != 0 {
    error make { msg: "La suite sin mutar debe pasar antes de mutar." }
  }

  let resultados = $mutaciones | each {|mutacion|
    let ruta = $"($modulo)/($mutacion.fichero)"
    let original = open --raw $ruta
    let apariciones = ($original | split row $mutacion.buscar | length) - 1
    if $apariciones != 1 {
      error make { msg: $"($mutacion.regla): el patrón aparece ($apariciones) veces en ($ruta)" }
    }
    $original | str replace $mutacion.buscar $mutacion.reemplazo | save --force $ruta
    let codigo = ejecutar-suite
    $original | save --force $ruta
    { regla: $mutacion.regla, fichero: $mutacion.fichero, atrapada: ($codigo != 0) }
  }

  print ($resultados | each {|resultado|
    $"(if $resultado.atrapada { 'atrapada' } else { 'ESCAPADA' })  ($resultado.fichero): ($resultado.regla)"
  } | str join "\n")
  let escapadas = $resultados | where atrapada == false | length
  print $"Mutaciones atrapadas: (($resultados | length) - $escapadas) de ($resultados | length)"
  if $escapadas > 0 { exit 1 }
}
