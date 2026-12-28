## Effect Best Practices

<!-- effect-solutions:start -->

**IMPORTANT:** Always consult effect-solutions before writing Effect code.

1. Run `effect-solutions list` to see available guides
2. Run `effect-solutions show <topic>...` for relevant patterns (supports multiple topics)
3. Search `~/.local/share/effect-solutions/effect` for real implementations

Topics: quick-start, project-setup, tsconfig, basics, services-and-layers, data-modeling, error-handling, config, testing, cli.

Never guess at Effect patterns - check the guide first.

<!-- effect-solutions:end -->

## Local Effect Source

The Effect v4 repository is cloned to `~/.local/share/effect-solutions/effect` for reference.
Use this to explore APIs, find usage examples, and understand implementation details when the documentation is not enough.

## Checks and publication

This repository is public: every pushed branch is published.

- Before each push, run `nix develop -c nu scripts/comprobar.nu rapidas --desde origin/main`. CI runs the same checks (privacy in its own workflow, `privacidad.yml`), and the command must end with every step `ok`. Heavy legacy comparisons run with `nix develop -c nu scripts/comprobar.nu pesadas`.
- Keep the tree publishable: source, tests and public normative sources only. Personal documents (payslips, tax returns, PDFs, spreadsheets), machine paths, hostnames, agent thread ids and briefs stay outside Git. `scripts/privacidad.nu` enforces this on the tree and on every new commit.
- Private names live outside the repository: a file with one regex per line, passed through `IROBOPF_PATRONES_PRIVADOS` locally and the `PATRONES_PRIVADOS` secret in CI. They never appear in commits, code or exceptions.
- A false positive gets an entry in `scripts/privacidad-excepciones.json` with the file's SHA-256 and a reason a reviewer can verify. Any change to the file invalidates the exception and forces a new review.
- Write scripts and guards in Nushell or TypeScript; the repository has no Python. The legacy oracle is `tests/oraculo-legacy/calculo-salario-irpf.ts`, sealed cell by cell against the historical Excel (`huellas.json`).
