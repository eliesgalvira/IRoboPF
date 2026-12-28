#!/usr/bin/env nu

# Comprobaciones de IRoboPF. CI ejecuta exactamente esto, así que en local se reproduce igual:
#
#   nix develop -c nu scripts/comprobar.nu rapidas                    # privacidad, tipos, lint, Vitest, build
#   nix develop -c nu scripts/comprobar.nu rapidas --desde origin/main
#   nix develop -c nu scripts/comprobar.nu rapidas --sin-privacidad   # CI: la privacidad va aparte
#   nix develop -c nu scripts/comprobar.nu pesadas                    # validaciones legacy completas
#
# Cada paso corre aunque falle el anterior (salvo la instalación) para ver todos los fallos de una
# vez, con su tiempo real; al final sale con error si alguno falló.

const DEPENDENCIAS = {paso: 'dependencias', orden: [bun install --frozen-lockfile], limite: 5min}

def main [] {
    print 'Uso: nu scripts/comprobar.nu (rapidas | pesadas)'
}

# En torno a un minuto en local: tipos, lint, Vitest sin pruebas pesadas, build y privacidad. La
# privacidad va detrás del build para revisar también el dist/ recién compilado.
def 'main rapidas' [
    --desde: string     # Revisa también la privacidad de cada commit de <desde>..HEAD.
    --sin-privacidad    # Omite la guarda de privacidad (CI la ejecuta en su propio workflow, con el secreto).
] {
    let privacidad = if $desde == null { [nu scripts/privacidad.nu] } else { [nu scripts/privacidad.nu --desde $desde] }
    let guarda = if $sin_privacidad { [] } else { [{paso: 'privacidad', orden: $privacidad, limite: 2min}] }
    ejecutar ([
        {paso: 'tipos', orden: [bun run typecheck], limite: 5min}
        {paso: 'lint', orden: [bun run lint], limite: 5min}
        {paso: 'vitest', orden: [bun run test], limite: 5min}
        {paso: 'build', orden: [bun run build], limite: 10min}
    ] ++ $guarda)
}

# El Excel histórico, celda a celda, y la liquidación legacy, euro a euro (unos cinco minutos).
def 'main pesadas' [] {
    ejecutar [{paso: 'legacy-completo', orden: [bun run test:pesadas], limite: 30min}]
}

def ejecutar [pasos: list] {
    cd (^git rev-parse --show-toplevel | str trim)
    let instalacion = (ejecutar-paso $DEPENDENCIAS)
    let resultados = if $instalacion.codigo == 0 {
        [$instalacion] ++ ($pasos | each {|paso| ejecutar-paso $paso })
    } else {
        [$instalacion]
    }
    print ''
    print ($resultados | each {|r| {
        paso: $r.paso
        resultado: (if $r.codigo == 0 { 'ok' } else { $"falla \(($r.codigo)\)" })
        segundos: $r.segundos
    } } | table --index false)
    if ($resultados | any {|r| $r.codigo != 0 }) { exit 1 }
}

def ejecutar-paso [paso: record]: nothing -> record {
    let ci = ($env.GITHUB_ACTIONS? == 'true')
    if $ci { print $"::group::($paso.paso)" } else { print $"── ($paso.paso): ($paso.orden | str join ' ')" }
    let segundos_limite = ($paso.limite / 1sec | into int)
    let inicio = (date now)
    # `timeout` mata el grupo si un paso se cuelga, en vez de agotar el límite del job.
    let codigo = (try { ^timeout --kill-after=30s $"($segundos_limite)s" ...$paso.orden; 0 } catch { $env.LAST_EXIT_CODE })
    let segundos = (((date now) - $inicio) / 1sec | math round --precision 1)
    if $ci {
        print '::endgroup::'
        if $codigo != 0 { print $"::error::($paso.paso) falló \(código ($codigo)\)" }
    }
    {paso: $paso.paso, codigo: $codigo, segundos: $segundos}
}
