# Impeccable (opt-in design skill)

This repository pins the upstream [Impeccable](https://github.com/pbakaus/impeccable) skill via a Git submodule at `vendor/impeccable`. Upstream revision: `89dd7ea1627fa5a68fc528212293fa9e46ee8972`. Project-local links expose the native skill for OpenCode, Codex, Claude Code and Hermes Agent. No production dependency, build step, design hook, CI gate or frontend modification is introduced.

## Activate in a local checkout

From the repository root:

```sh
git submodule update --init --recursive
test -f .opencode/skills/impeccable
test -f .agents/skills/impeccable
test -f .claude/skills/impeccable
test -f .hermes/skills/impeccable
test -f .opencode/commands/impeccable.md
test -f vendor/impeccable/.opencode/skills/impeccable/SKILL.md
```

Los stubs de `.opencode|.agents|.claude|.hermes/skills/impeccable` están
registrados como symlinks en Git (`120000`) y en checkouts sin soporte de
symlinks aparecen como archivos regulares con el destino relativo
(`../../vendor/impeccable/...`); este check verifica su presencia sin asumir el
contrato de resolución de cada loader. El `SKILL.md` upstream se consulta en
`vendor/impeccable/`.

Reload the agent. Use `/impeccable` in OpenCode/Claude Code, or `$impeccable` in Codex. Hermes may require explicit project-skill trust (`hermes skills trust`); do not enable hooks or trust automatically. The skill can bootstrap its own engine when invoked; review the upstream engine and network behavior first. Project telemetry is disabled in `.impeccable/config.json`.

## Scope and safety

- Follow the repository's existing canonical instructions, design system, security, performance and test contracts. They take precedence over external skill guidance.
- Installation only: do not run init, document, live, generate or any command that writes project files or changes UI without a separate approved task.
- Start future design work with an explicitly read-only critique/audit against representative desktop and mobile renders. Do not change the frontend, assets, business logic, routes, tracking, SEO, dependencies or tests during that audit.
- Do not enable automatic hooks, live Apply, unsandboxed execution, external uploads, or CI enforcement by default. Upstream live Apply may bypass approvals; do not use it.
- If a future UI change is authorized, use a separate branch, capture before/after evidence, and pass the repository's existing validation gates.

## Updating

Review upstream changes and engine behavior, then update the submodule to a deliberately chosen commit in a separate PR. Do not track a floating branch. The submodule is intentionally not initialized by existing CI workflows.

Official installation instructions: https://github.com/pbakaus/impeccable#installation
