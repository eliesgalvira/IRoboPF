#!/usr/bin/env nu

# Guarda de publicación: el repositorio es público, así que bloquea lo que no debe salir.
#
#   nu scripts/privacidad.nu                         # árbol de trabajo (seguidos + nuevos sin ignorar)
#   nu scripts/privacidad.nu --desde origin/main     # además, cada commit de origin/main..HEAD
#   nu scripts/privacidad.nu --historia-completa     # además, cada commit alcanzable desde HEAD
#
# Nunca imprime el texto encontrado, solo regla, ruta y línea, y oculta la ruta si su nombre
# coincide con una regla: el propio aviso no debe filtrar lo que protege. Tampoco reenvía la
# salida de error de Git ni de ripgrep, que puede citar rutas o patrones. Si Git falla, falla.
# Los nombres privados no viven en el repo; se leen de un fichero externo (`--privados` o
# `IROBOPF_PATRONES_PRIVADOS`), una expresión regular por línea.

const EXCEPCIONES = 'scripts/privacidad-excepciones.json'
const TAMANO_MAXIMO = 5MB
const RUTA_OCULTA = '<ruta-oculta-por-regla>'

# Únicos binarios publicables: iconos e imágenes sociales de la web.
const BINARIOS_PERMITIDOS = [
    {directorio: 'public', extensiones: [png ico]}
]

# Formatos que suelen llevar datos personales (nóminas, declaraciones, hojas) o claves.
const EXTENSIONES_PROHIBIDAS = [
    pdf xlsx xlsm xls ods docx doc odt csv tsv
    zip gz tgz bz2 xz 7z rar sqlite sqlite3 db
    pem key p12 pfx crt der
]

# `alcance` dice dónde se aplica una regla; sin él, en todas partes: contenido del árbol, nombres
# de fichero, mensajes de commit, ficheros de los commits revisados y lo compilado en `dist/`.
const ALCANCE_COMPLETO = [contenido nombre mensaje historial dist]

# Lo que se revisa como texto de `dist/` cuando está compilado; fuentes e imágenes no.
const EXTENSIONES_DIST_TEXTO = [html js mjs css json svg txt webmanifest xml]

const REGLAS = [
    # Unix, macOS y Windows; también con la barra escapada de un JSON, codificada en una URL,
    # con barras normales en una unidad de Windows o con la barra invertida doble de una cadena.
    {regla: 'ruta-personal', patron: r#'/(home|Users)/[^/\s"'`]+|\\/(home|Users)\\/[^\\\s"'`]+|(?i:%2F(home|users)%2F)|[A-Za-z]:(\\{1,2}|/)Users(\\{1,2}|/)[^\\/\s"'`]+'#}
    # Tailscale (el bloque 100.64/10 y *.ts.net) y las redes locales de la RFC 1918.
    {regla: 'red-privada', patron: '\b100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.[0-9]{1,3}\.[0-9]{1,3}\b|[A-Za-z0-9.-]+\.ts\.net\b|\b192\.168\.[0-9]{1,3}\.[0-9]{1,3}\b|\b172\.(1[6-9]|2[0-9]|3[01])\.[0-9]{1,3}\.[0-9]{1,3}\b|\b10\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\b'}
    # Escritos para no coincidir consigo mismos: la guarda también se revisa a sí misma.
    {regla: 'rastro-agente', patron: 't3code:/{2}|t3-threa[d]:/{2}|mcp:launc[h]:|\.t3/(worktrees|scratch|userdata)|/var/tmp/coordinado[r]|\.agents/[a-z-]+\.md|delegatedFro[m]'}
    # Nombres de agentes y modelos como palabra, clave (_x_) o parte de un nombre en CamelCase.
    # Solo en el contenido actual y en los mensajes: los ficheros de convención de cada herramienta
    # se llaman así, y los commits ya publicados no se reescriben desde aquí.
    {regla: 'nombre-agente', alcance: [contenido mensaje], patron: '(?i:(^|[^a-z])(ast[r]a|code[x]|opu[s]|sonne[t]|haik[u]|fabl[e]|claud[e]|gpt-[0-9])([^a-z]|$))|[a-z](Ast[r]a|Code[x]|Opu[s]|Sonne[t]|Haik[u]|Fabl[e]|Claud[e])([^a-z]|$)'}
    # Un mapa de fuentes publica el código y las rutas de quien compiló.
    {regla: 'mapa-fuente', alcance: [dist], patron: 'sourceMappingUR[L]=|sourceUR[L]='}
    {regla: 'secreto', patron: '-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(gh[pousr]_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{22,}|AKIA[0-9A-Z]{16}|sk-ant-[A-Za-z0-9_-]{20,}|sk-(proj-)?[A-Za-z0-9]{32,}|xox[baprs]-[A-Za-z0-9-]{10,}|AIza[0-9A-Za-z_-]{35})\b'}
    {regla: 'correo-personal', patron: '[A-Za-z0-9._%+-]+@(gmail|googlemail|hotmail|outlook|live|yahoo|icloud|me|proton|protonmail)\.[a-z]{2,}'}
    {regla: 'telefono', patron: '\+34[ -]?[6789][0-9]{2}[ -]?[0-9]{3}[ -]?[0-9]{3}\b'}
    {regla: 'iban', patron: '\bES[0-9]{2}( ?[0-9]{4}){5}\b'}
    {regla: 'dni-nie', patron: '\b[XYZ]?[0-9]{7,8}[A-Z]\b', validar: 'dni'}
]

def main [
    --desde: string        # Revisa también cada commit de <desde>..HEAD (metadatos, mensajes y ficheros).
    --historia-completa    # Revisa cada commit alcanzable desde HEAD, para cuando no hay base revisada.
    --privados: path       # Fichero externo con un patrón privado por línea (o IROBOPF_PATRONES_PRIVADOS).
] {
    if $historia_completa and $desde != null { error make {msg: 'Usa --desde o --historia-completa, no ambos.'} }
    let raiz = (git-ok rev-parse --show-toplevel | str trim)
    cd $raiz
    let privados = (patrones-privados $raiz ($privados | default ($env.IROBOPF_PATRONES_PRIVADOS? | default '')))
    let excepciones = (open $EXCEPCIONES)

    let hallazgos = (
        (revisar-arbol $privados)
        | append (commits-a-revisar $desde $historia_completa | each {|c| revisar-commit $c $privados } | flatten)
    )
    let resultado = (aplicar-excepciones $hallazgos $excepciones)

    if ($privados | is-empty) {
        aviso 'Capa de nombres privados sin ejecutar: falta IROBOPF_PATRONES_PRIVADOS (véase AGENTS.md).'
    }
    let avisos = (
        $resultado.bloqueos
        | append ($resultado.sobrantes | each {|e|
            {regla: 'excepcion-sobrante', ruta: $e.ruta, linea: null, origen: $"($e.regla): ya no coincide o el fichero cambió; revísala o bórrala"}
        })
        | update ruta {|h| ruta-publicable $h.ruta $privados }
    )
    for h in $avisos { informar $h }
    if ($avisos | any {|h| $h.ruta == $RUTA_OCULTA }) and ($env.GITHUB_ACTIONS? != 'true') {
        aviso 'Rutas ocultas porque su nombre coincide con una regla: localízalas con `git ls-files | rg -i -f "$IROBOPF_PATRONES_PRIVADOS"`.'
    }
    let total = ($avisos | length)
    if $total > 0 {
        print -e $"Privacidad: ($total) bloqueo\(s\)."
        exit 1
    }
    print $"Privacidad: sin hallazgos \(($resultado.excusados) coincidencias cubiertas por excepciones revisadas\)."
}

# --- Árbol de trabajo -------------------------------------------------------------------

def revisar-arbol [privados: list<string>]: nothing -> list {
    let entradas = (
        git-ok ls-files -z --eol --cached --others --exclude-standard
        | split row (char nul)
        | where $it != ''
        | parse --regex '^i/(?<i>\S*)\s+w/(?<w>\S*)\s+attr/.*?\t(?<ruta>.+)$'
        | where {|e| $e.ruta | path exists }
    )
    let rutas = ($entradas | get ruta)

    let por_ruta = ($rutas | each {|ruta| revisar-ruta $ruta } | flatten)
    let binarios = (
        $entradas
        | where w == '-text'
        | where {|e| not (binario-permitido $e.ruta) }
        | each {|e| {regla: 'binario-no-permitido', ruta: $e.ruta, linea: null, origen: 'árbol'} }
    )
    let grandes = (
        $rutas
        | each {|ruta| {ruta: $ruta, tamano: (ls $ruta | get 0.size)} }
        | where tamano > $TAMANO_MAXIMO
        | each {|e| {regla: 'fichero-grande', ruta: $e.ruta, linea: null, origen: $"($e.tamano) > ($TAMANO_MAXIMO)"} }
    )
    let nombres = ($rutas | str join (char nl) | buscar-texto $privados nombre | each {|h|
        {regla: $h.regla, ruta: ($rutas | get ($h.linea - 1)), linea: null, origen: 'nombre de fichero'}
    })
    let contenido = (buscar-ficheros $rutas $privados contenido | insert origen 'árbol')

    [$por_ruta $binarios $grandes $nombres $contenido (revisar-dist $privados)] | flatten
}

# Lo compilado, si está: `dist/` está ignorado, así que no entra por `git ls-files`. Un mapa de
# fuentes no se publica, y el texto del sitio pasa por las mismas reglas que el código.
def revisar-dist [privados: list<string>]: nothing -> list {
    if not ('dist' | path exists) { return [] }
    let ficheros = (glob dist/**/* --no-dir | each {|f| $f | path relative-to $env.PWD })
    let mapas = (
        $ficheros
        | where {|f| ($f | path parse | get extension | str lowercase) == 'map' }
        | each {|f| {regla: 'mapa-fuente', ruta: $f, linea: null, origen: 'dist'} }
    )
    let texto = ($ficheros | where {|f| ($f | path parse | get extension | str lowercase) in $EXTENSIONES_DIST_TEXTO })
    let contenido = if ($texto | is-empty) { [] } else { buscar-ficheros $texto $privados dist | insert origen 'dist' }
    [$mapas $contenido] | flatten
}

def revisar-ruta [ruta: string]: nothing -> list {
    let partes = ($ruta | path split)
    let extension = ($ruta | path parse | get extension | str lowercase)
    let nombre = ($partes | last)
    [
        (if '.cache' in $partes { 'ruta-cache' })
        (if $extension in $EXTENSIONES_PROHIBIDAS { 'extension-prohibida' })
        (if ($nombre =~ '^\.env($|\.)') and $nombre != '.env.example' { 'fichero-env' })
        (if ($nombre =~ '^id_(rsa|ecdsa|ed25519)') { 'clave-ssh' })
    ]
    | compact
    | each {|regla| {regla: $regla, ruta: $ruta, linea: null, origen: 'árbol'} }
}

def binario-permitido [ruta: string]: nothing -> bool {
    let p = ($ruta | path parse)
    $BINARIOS_PERMITIDOS | any {|b| $p.parent == $b.directorio and ($p.extension | str lowercase) in $b.extensiones }
}

# --- Commits publicados -----------------------------------------------------------------

def commits-a-revisar [desde: any, historia_completa: bool]: nothing -> list<string> {
    if $historia_completa { return (git-ok rev-list --reverse HEAD | lines) }
    if $desde == null { return [] }
    # Una base que Git no resuelve no puede dar un rango vacío y verde: se aborta.
    let base = (^git rev-parse --verify --end-of-options $"($desde)^{commit}" | complete)
    if $base.exit_code != 0 { error make {msg: 'La base de --desde no es un commit disponible en este clon; no se puede revisar el rango.'} }
    git-ok rev-list --reverse HEAD --not ($base.stdout | str trim) | lines
}

def revisar-commit [commit: string, privados: list<string>]: nothing -> list {
    let corto = ($commit | str substring 0..<8)
    let identidades = (git-ok show -s --format=%ae%n%ce $commit | lines | uniq)
    let correos = (
        $identidades
        | where {|correo| not ($correo ends-with '@users.noreply.github.com' or $correo == 'noreply@github.com') }
        | each { {regla: 'correo-en-commit', ruta: null, linea: null, origen: $"commit ($corto): usa el correo noreply de GitHub"} }
    )
    let mensaje = (
        git-ok show -s --format=%B $commit
        | buscar-texto $privados mensaje
        | each {|h| {regla: $h.regla, ruta: null, linea: null, origen: $"mensaje del commit ($corto), línea ($h.linea)"} }
    )
    # Ficheros completos que ese commit deja distintos de alguno de sus padres (todo salvo borrados):
    # así un secreto añadido y borrado en el commit siguiente sigue bloqueando, porque la rama
    # publicada lo conserva. `-m` compara un merge con cada padre; sin él, lo introducido al
    # resolver un conflicto no aparece.
    let ficheros = (
        git-ok diff-tree --no-commit-id -r -m -z --diff-filter=d --name-only --root $commit
        | split row (char nul)
        | where $it != ''
        | uniq
        | each {|ruta|
            let blob = (git-ok cat-file blob $"($commit):($ruta)" | into binary)
            # Huella del blob de ese commit: una excepción por SHA-256 se juzga con él, nunca con el
            # fichero actual, que un commit posterior pudo restaurar a la versión revisada.
            let sha256 = ($blob | hash sha256)
            let por_ruta = (revisar-ruta $ruta | update origen $"commit ($corto)")
            # Mismo criterio que Git para distinguir binarios: un NUL en los primeros 8000 bytes.
            let binario = if (($blob | bytes at 0..<8000 | bytes index-of 0x[00]) != -1) and not (binario-permitido $ruta) {
                [{regla: 'binario-no-permitido', ruta: $ruta, linea: null, origen: $"commit ($corto)"}]
            } else { [] }
            let nombre = ($ruta | buscar-texto $privados nombre | each {|h| {regla: $h.regla, ruta: $ruta, linea: null, origen: $"nombre de fichero en ($corto)"} })
            let texto = (
                $blob
                | buscar-texto $privados historial
                | each {|h| {regla: $h.regla, ruta: $ruta, linea: $h.linea, origen: $"commit ($corto)"} }
            )
            [$por_ruta $binario $nombre $texto] | flatten | upsert sha256 $sha256
        }
        | flatten
    )
    [$correos $mensaje $ficheros] | flatten
}

# --- Búsqueda ---------------------------------------------------------------------------

# Cada regla sobre todos los ficheros a la vez; `--text` también mira dentro de los binarios
# permitidos (metadatos PNG), y como nada se imprime da igual que la línea sea ilegible.
def buscar-ficheros [rutas: list<string>, privados: list<string>, contexto: string]: nothing -> list {
    reglas-activas $privados $contexto
    | each {|r| rg-json $r [...$rutas] null | each {|m| {regla: $r.regla, ruta: $m.ruta, linea: $m.linea} } }
    | flatten
}

def buscar-texto [privados: list<string>, contexto: string]: any -> list {
    let entrada = $in
    reglas-activas $privados $contexto
    | each {|r| rg-json $r ['-'] $entrada | each {|m| {regla: $r.regla, linea: $m.linea} } }
    | flatten
}

def reglas-activas [privados: list<string>, contexto: string]: nothing -> list {
    let reglas = ($REGLAS | where {|r| $contexto in ($r.alcance? | default $ALCANCE_COMPLETO) })
    if ($privados | is-empty) { $reglas } else { $reglas | append {regla: 'nombre-privado', patrones: $privados} }
}

def rg-json [regla: record, objetivos: list<string>, entrada: any]: nothing -> list {
    let patron = if ($regla.patrones? != null) {
        ['--ignore-case' ...($regla.patrones | each {|p| ['--regexp' $p] } | flatten)]
    } else {
        ['--regexp' $regla.patron]
    }
    let salida = ($entrada | ^rg --json --text --line-number --no-config ...$patron -- ...$objetivos | complete)
    if $salida.exit_code > 1 { error make {msg: $"ripgrep falló en la regla ($regla.regla) \(código ($salida.exit_code)\)."} }
    $salida.stdout
    | lines
    | each {|l| $l | from json }
    | where type == 'match'
    | where {|m| ($regla.validar? != 'dni') or ($m.data.submatches | any {|s| dni-valido $s.match.text }) }
    | each {|m| {ruta: ($m.data.path?.text? | default '-'), linea: $m.data.line_number} }
}

# Letra de control del DNI/NIE: descarta números de tablas que solo se parecen a un documento.
def dni-valido [candidato: string]: nothing -> bool {
    let letras = 'TRWAGMYFPDXBNJZSQVHLCKE'
    let caracteres = ($candidato | split chars)
    let cifras = ($caracteres | drop | str join | str replace 'X' '0' | str replace 'Y' '1' | str replace 'Z' '2')
    if ($cifras | str length) != 8 { return false }
    let indice = (($cifras | into int) mod 23)
    ($letras | str substring $indice..$indice) == ($caracteres | last)
}

# --- Excepciones ------------------------------------------------------------------------

# Una excepción vale para una regla en una ruta y solo mientras el fichero tenga el SHA-256
# revisado: cualquier cambio en el fichero obliga a revisarla de nuevo. Los hallazgos de un commit
# traen la huella de su blob; solo los del árbol se comparan con el fichero actual.
def aplicar-excepciones [hallazgos: list, excepciones: list]: nothing -> record {
    let actuales = (
        $excepciones
        | insert sha256-actual {|e| if ($e.ruta | path exists) { open --raw $e.ruta | hash sha256 } }
    )
    let clasificados = ($hallazgos | each {|h|
        let sha = ($h.sha256? | default (if ($h.ruta != null and ($h.ruta | path exists)) {
            open --raw $h.ruta | hash sha256
        }))
        let excusa = ($actuales | where ruta == $h.ruta and regla == $h.regla and sha256 == $sha | is-not-empty)
        $h | insert excusado $excusa
    })
    let usadas = ($clasificados | where excusado | select ruta regla | uniq)
    {
        bloqueos: ($clasificados | where not excusado)
        excusados: ($clasificados | where excusado | length)
        sobrantes: ($actuales | where {|e|
            $e.sha256 != $e.sha256-actual or ($usadas | where ruta == $e.ruta and regla == $e.regla | is-empty)
        })
    }
}

# --- Salida -----------------------------------------------------------------------------

# La ruta se imprime solo si ninguna regla coincide con ella; así una ruta con un nombre privado,
# un correo o un DNI no sale en ningún aviso, sea cual sea la regla que la señala.
def ruta-publicable [ruta: any, privados: list<string>]: nothing -> any {
    if $ruta == null or ($ruta | buscar-texto $privados nombre | is-empty) { $ruta } else { $RUTA_OCULTA }
}

def informar [h: record] {
    let donde = ([$h.ruta $h.linea] | compact | str join ':')
    let texto = ([$h.regla $donde $"\(($h.origen)\)"] | where $it != '' | str join ' ')
    if ($env.GITHUB_ACTIONS? == 'true') {
        # Ficheros ocultos sin `file=`: la anotación no debe apuntar a la ruta ni siquiera enlazándola.
        let ubicacion = ([
            (if $h.ruta != null and $h.ruta != $RUTA_OCULTA { $"file=(escapar-propiedad $h.ruta)" })
            (if $h.linea != null and $h.ruta != $RUTA_OCULTA { $"line=($h.linea)" })
        ] | compact | str join ',')
        print $"::error ($ubicacion)::(escapar-dato $"Privacidad: ($texto)")"
    } else {
        print -e $"✗ ($texto)"
    }
}

def aviso [mensaje: string] {
    if ($env.GITHUB_ACTIONS? == 'true') { print $"::warning::(escapar-dato $mensaje)" } else { print -e $"! ($mensaje)" }
}

# Escapes de los comandos de flujo de GitHub: una ruta con saltos de línea no debe inyectar otro.
def escapar-dato [texto: string]: nothing -> string {
    $texto | str replace --all '%' '%25' | str replace --all (char cr) '%0D' | str replace --all (char nl) '%0A'
}

def escapar-propiedad [texto: string]: nothing -> string {
    escapar-dato $texto | str replace --all ':' '%3A' | str replace --all ',' '%2C'
}

# Git con su código comprobado: si falla, la guarda falla sin reenviar su salida de error.
def --wrapped git-ok [...argumentos]: nothing -> any {
    let salida = (^git ...$argumentos | complete)
    if $salida.exit_code != 0 { error make {msg: $"git ($argumentos | first) falló \(código ($salida.exit_code)\)."} }
    $salida.stdout
}

# --- Patrones privados ------------------------------------------------------------------

def patrones-privados [raiz: string, ruta: string]: nothing -> list<string> {
    if ($ruta | is-empty) { return [] }
    let fichero = ($ruta | path expand)
    if not ($fichero | path exists) { error make {msg: $"No existe el fichero de patrones privados: ($fichero)"} }
    if ($fichero | str starts-with $"($raiz | path expand)/") {
        error make {msg: 'El fichero de patrones privados debe vivir fuera del repositorio.'}
    }
    let patrones = (open --raw $fichero | lines | str trim | where {|l| $l != '' and not ($l starts-with '#') })
    if ($patrones | is-empty) { error make {msg: 'El fichero de patrones privados no tiene patrones.'} }
    # Un patrón que coincide con la cadena vacía bloquearía todo y ocultaría los hallazgos reales.
    # Un patrón inválido se rechaza aquí, sin eco: ni el patrón ni el diagnóstico de ripgrep.
    let prueba = ((char nl) | ^rg --count --no-config --ignore-case ...($patrones | each {|p| ['--regexp' $p] } | flatten) - | complete)
    match $prueba.exit_code {
        0 => { error make {msg: 'Un patrón privado coincide con la cadena vacía.'} }
        1 => $patrones
        _ => { error make {msg: 'Un patrón privado no es una expresión regular válida para ripgrep (no se muestra).'} }
    }
}
