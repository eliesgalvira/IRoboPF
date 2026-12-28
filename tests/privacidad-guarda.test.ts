// Integration harness: runs the Nushell privacy guard against a throwaway Git
// repository, so Node child-process, filesystem and env access are intentional.
// @effect-diagnostics effect/nodeBuiltinImport:off
// @effect-diagnostics effect/processEnv:off
import { spawnSync } from "node:child_process"
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"

import { afterEach, describe, expect, it } from "vitest"

const RAIZ = resolve(import.meta.dirname, "..")
const GUARDA = join(RAIZ, "scripts/privacidad.nu")
const EXCEPCIONES = "scripts/privacidad-excepciones.json"

interface Excepcion {
  readonly ruta: string
  readonly regla: string
  readonly sha256: string
}

// El facsímil exento por su SHA-256: la ruta exacta que un binario ajeno podría ocupar.
const facsimil = (
  JSON.parse(
    readFileSync(join(RAIZ, EXCEPCIONES), "utf8")
  ) as ReadonlyArray<Excepcion>
).find((e) => e.regla === "binario-no-permitido")!
const PNG_AUTORIZADO = readFileSync(join(RAIZ, facsimil.ruta))
// Mismo comienzo que un PNG y un NUL en los primeros bytes: Git y la guarda lo ven binario.
const BINARIO_AJENO = Buffer.concat([
  PNG_AUTORIZADO.subarray(0, 16),
  Buffer.from("binario sin revisar\0", "latin1"),
])

const ENTORNO = {
  ...process.env,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "prueba",
  GIT_AUTHOR_EMAIL: "prueba@users.noreply.github.com",
  GIT_COMMITTER_NAME: "prueba",
  GIT_COMMITTER_EMAIL: "prueba@users.noreply.github.com",
  GITHUB_ACTIONS: "",
  IROBOPF_PATRONES_PRIVADOS: "",
}

const repos: Array<string> = []

afterEach(() => {
  for (const repo of repos.splice(0))
    rmSync(repo, { recursive: true, force: true })
})

const ejecutar = (
  cwd: string,
  orden: string,
  argumentos: ReadonlyArray<string>
) => spawnSync(orden, argumentos, { cwd, env: ENTORNO, encoding: "utf8" })

const git = (cwd: string, ...argumentos: ReadonlyArray<string>) => {
  const salida = ejecutar(cwd, "git", argumentos)
  expect(salida.status, `git ${argumentos[0]}: ${salida.stderr}`).toBe(0)
  return salida.stdout.trim()
}

/** Repositorio con la excepción del facsímil y un commit por versión del fichero exento. */
const repositorio = (versiones: ReadonlyArray<Buffer>) => {
  const repo = mkdtempSync(join(tmpdir(), "irobopf-privacidad-"))
  repos.push(repo)
  git(repo, "init", "--quiet", "--initial-branch=main")
  mkdirSync(join(repo, "scripts"))
  writeFileSync(
    join(repo, EXCEPCIONES),
    `${JSON.stringify([facsimil], null, 2)}\n`
  )
  git(repo, "add", ".")
  git(repo, "commit", "--quiet", "--no-verify", "--message", "base")
  const base = git(repo, "rev-parse", "HEAD")
  mkdirSync(join(repo, dirname(facsimil.ruta)), { recursive: true })
  versiones.forEach((contenido, i) => {
    writeFileSync(join(repo, facsimil.ruta), contenido)
    git(repo, "add", ".")
    git(
      repo,
      "commit",
      "--quiet",
      "--no-verify",
      "--message",
      `version ${i + 1}`
    )
  })
  return { repo, base }
}

const guarda = (repo: string, base: string) =>
  ejecutar(repo, "nu", [GUARDA, "--desde", base])

describe("guarda de privacidad: excepciones por SHA-256 en el historial", () => {
  it("deja pasar el facsímil autorizado", () => {
    const { repo, base } = repositorio([PNG_AUTORIZADO])
    const salida = guarda(repo, base)
    expect(salida.status, salida.stderr).toBe(0)
    expect(salida.stdout).toContain("Privacidad: sin hallazgos")
  })

  it("bloquea un binario ajeno en la ruta exenta aunque un commit posterior restaure el facsímil", () => {
    const { repo, base } = repositorio([BINARIO_AJENO, PNG_AUTORIZADO])
    const ajeno = git(repo, "rev-parse", "--short=8", "HEAD~1")
    const salida = guarda(repo, base)
    expect(salida.status).toBe(1)
    // Solo el blob ajeno: el árbol y el commit que restaura el facsímil siguen excusados.
    expect(salida.stderr.split("\n").filter((l) => l.startsWith("✗"))).toEqual([
      `✗ binario-no-permitido ${facsimil.ruta} (commit ${ajeno})`,
    ])
  })
})

/**
 * Las muestras se componen al ejecutar la prueba: escritas tal cual, la
 * guarda las encontraría en este mismo fichero.
 */
const j = (...partes: ReadonlyArray<string>) => partes.join("")

/** Repositorio con un commit y unos ficheros, para revisar solo el árbol. */
const arbol = (ficheros: Readonly<Record<string, string>>) => {
  const { repo } = repositorio([PNG_AUTORIZADO])
  for (const [ruta, contenido] of Object.entries(ficheros)) {
    mkdirSync(join(repo, dirname(ruta)), { recursive: true })
    writeFileSync(join(repo, ruta), contenido)
  }
  return repo
}

const bloqueos = (repo: string) => {
  const salida = ejecutar(repo, "nu", [GUARDA])
  return {
    estado: salida.status,
    lineas: salida.stderr
      .split("\n")
      .filter((l) => l.startsWith("✗"))
      .sort(),
  }
}

describe("guarda de privacidad: rutas, redes, rastros de agentes y dist/", () => {
  it("bloquea rutas personales escapadas, redes locales, URI de hilos y nombres de agentes", () => {
    const repo = arbol({
      "json.txt": j('{"a": "\\', "/ho", 'me\\/alguien\\/x"}\n'),
      "url.txt": j("file:%2F", "home%2Falguien%2Fx\n"),
      "win.txt": j("C:/", "Users/alguien/x\n"),
      "lan.txt": j("192.", "168.1.20\n"),
      "hilo.txt": j("t3-", "thread://abc\n"),
      "clave.ts": j("const arbitraje_as", "tra = 1\n"),
      "tipo.ts": j("type RevisionFa", "ble = 1\n"),
    })
    const { estado, lineas } = bloqueos(repo)
    expect(estado).toBe(1)
    expect(lineas).toEqual(
      [
        "✗ nombre-agente clave.ts:1 (árbol)",
        "✗ nombre-agente tipo.ts:1 (árbol)",
        "✗ rastro-agente hilo.txt:1 (árbol)",
        "✗ red-privada lan.txt:1 (árbol)",
        "✗ ruta-personal json.txt:1 (árbol)",
        "✗ ruta-personal url.txt:1 (árbol)",
        "✗ ruta-personal win.txt:1 (árbol)",
      ].sort()
    )
  })

  it("no confunde palabras que contienen un nombre ni los ficheros de convención", () => {
    const repo = arbol({
      "texto.md":
        "Valor catastral, toma enchufable y versión 10.5 del art. 10.2.\n",
      [j("CLAU", "DE.md")]: "Instrucciones.\n",
    })
    expect(bloqueos(repo)).toEqual({ estado: 0, lineas: [] })
  })

  it("en dist/ compilado, bloquea un mapa de fuentes y una ruta personal", () => {
    const repo = arbol({
      ".gitignore": "/dist\n",
      "dist/assets/app.js": j(
        "console.log(1)\n//# sourceMapping",
        "URL=app.js.map\n"
      ),
      "dist/assets/app.js.map": "{}\n",
      "dist/index.html": j("<p>/ho", "me/alguien/x</p>\n"),
    })
    const { estado, lineas } = bloqueos(repo)
    expect(estado).toBe(1)
    expect(lineas).toEqual(
      [
        "✗ mapa-fuente dist/assets/app.js.map (dist)",
        "✗ mapa-fuente dist/assets/app.js:2 (dist)",
        "✗ ruta-personal dist/index.html:1 (dist)",
      ].sort()
    )
  })
})

describe("guarda de privacidad: nombres privados", () => {
  /** Fichero de patrones fuera del repositorio revisado, como en local y en CI. */
  const patrones = (contenido: string) => {
    const carpeta = mkdtempSync(join(tmpdir(), "irobopf-patrones-"))
    repos.push(carpeta)
    const fichero = join(carpeta, "patrones")
    writeFileSync(fichero, contenido)
    return fichero
  }
  const revisar = (repo: string, fichero: string, ...mas: Array<string>) =>
    ejecutar(repo, "nu", [GUARDA, "--privados", fichero, ...mas])

  it("bloquea contenido, nombre de fichero y mensaje de commit sin imprimir el nombre", () => {
    const { repo, base } = repositorio([PNG_AUTORIZADO])
    writeFileSync(join(repo, "nota.md"), "Nómina de Inventada Ejemplo\n")
    writeFileSync(join(repo, "inventada-ejemplo.md"), "sin nada\n")
    git(repo, "add", "nota.md")
    git(repo, "commit", "--quiet", "--no-verify", "--message", "INVENTADA 1")
    const commit = git(repo, "rev-parse", "--short=8", "HEAD")
    const salida = revisar(
      repo,
      patrones("# comentario\n\ninventada[ -]\n"),
      "--desde",
      base
    )
    expect(salida.status).toBe(1)
    expect(
      salida.stderr
        .split("\n")
        .filter((l) => l.startsWith("✗"))
        .sort()
    ).toEqual(
      [
        "✗ nombre-privado <ruta-oculta-por-regla> (nombre de fichero)",
        "✗ nombre-privado nota.md:1 (árbol)",
        `✗ nombre-privado (mensaje del commit ${commit}, línea 1)`,
        `✗ nombre-privado nota.md:1 (commit ${commit})`,
      ].sort()
    )
    expect(salida.stdout + salida.stderr).not.toMatch(/inventada/i)
    expect(salida.stderr).not.toContain("sin ejecutar")
  })

  it("avisa de que la capa no se ejecuta si no hay fichero de patrones", () => {
    const { repo, base } = repositorio([PNG_AUTORIZADO])
    const salida = guarda(repo, base)
    expect(salida.status).toBe(0)
    expect(salida.stderr).toContain("Capa de nombres privados sin ejecutar")
  })

  it.each([
    ["sin patrones", "# solo un comentario\n", "no tiene patrones"],
    ["vacío para ripgrep", "inventada|\n", "coincide con la cadena vacía"],
    ["inválido", "inventada(\n", "no es una expresión regular válida"],
  ])("rechaza un fichero %s sin mostrarlo", (_, contenido, motivo) => {
    const { repo } = repositorio([PNG_AUTORIZADO])
    const salida = revisar(repo, patrones(contenido))
    expect(salida.status).not.toBe(0)
    expect(salida.stderr).toContain(motivo)
    expect(salida.stderr).not.toContain("inventada")
  })

  it("rechaza un fichero de patrones que está dentro del repositorio", () => {
    const repo = arbol({ "privado/patrones": "inventada\n" })
    const salida = revisar(repo, join(repo, "privado/patrones"))
    expect(salida.status).not.toBe(0)
    expect(salida.stderr).toContain("debe vivir fuera del repositorio")
  })
})
