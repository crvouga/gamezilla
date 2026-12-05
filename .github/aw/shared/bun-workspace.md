---
description: Shared Bun 1.4.3 workspace installation and repository engineering standards
runtimes:
  bun:
    version: "1.4.3"
steps:
  - name: Install workspace dependencies without lifecycle scripts
    run: bun install --frozen-lockfile --ignore-scripts
---

## Repository Engineering Standards

- Monorepo layout: Bun 1.4.3 workspaces under `apps/*`, `libs/*`, and `pkgs/*`; executable Gherkin specs under `specs/`.
- Enforce strict TypeScript with zero `as` type assertions, zero `@ts-ignore`/`@ts-expect-error`, zero `biome-ignore`/`oxlint-disable`, and zero source comments in `.ts`/`.tsx`/`.js`/`.jsx` files (other than pre-existing `// @io-wall-ok` directives).
- Preserve flat `src/` package layout (only `pkgs/*-client-ts/src/<component>/*` allows one component subdirectory) and workspace package import boundaries (never use cross-package relative `../../` imports).
- Never create new `.md`/`.txt` documentation files outside `specs/` (enforced by `sync-agent-commands.ts --check`), and keep `README.md` and `CONTRIBUTING.md` within their 2048-byte limit.
- Never modify protected control-plane files (`.github/`, `package.json`, `bun.lock`, `mise.toml`, `biome*.json`, `oxlint.config.mts`, `tsconfig*.json`, `turbo.json`, `libs/infra-*`, `libs/srp-lint-harness-ts/`, `SECURITY.md`, `LICENSE`).
- Never delete or skip tests (`test.skip`, `test.only`, `it.skip`). Always validate changes with targeted `bun test`, `bunx biome check <files>`, `bunx oxlint <files>`, and package typechecks (`bunx turbo run tc lint --filter=<pkg>`).
