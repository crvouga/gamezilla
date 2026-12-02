# Power of 10

This repository's code is written by AI agents, so its correctness cannot rest on
anyone remembering a convention. This standard adapts NASA/JPL's [Power of
10](https://en.wikipedia.org/wiki/The_Power_of_10:_Rules_for_Developing_Safety-Critical_Code)
to TypeScript on Bun, and `lint` enforces it. No instruction file is part of
the enforcement.

## Where each rule lives

- **Rule catalog:** [`p10-rules.ts`](../libs/tools-harness-ts/scripts/p10-rules.ts)
  gives every analyzer rule a stable id (`P10-<rule>-<NAME>`), what a violation
  is, the remedy printed with each diagnostic, and whether the check is a
  `proof` (complete over the syntax it names) or an `approximation`, with its
  limits written out.
- **Analyzer:** `p10-analyze.ts`, `p10-recursion.ts` and `p10-scope.ts` parse
  each file once with the TypeScript compiler API and walk it iteratively.
  `p10-lint.ts` applies the policy; `lint-package.ts` runs it in every
  package's `lint` and in the root lint. A new package, directory or file is
  covered with no registration, because the file list comes from git.
- **Configuration audit:** `p10-config-policy.ts` requires every strict
  compiler option, rejects any tsconfig that weakens the base, pins the Biome
  guards at `error` and its caps at or below the standard, requires oxlint to
  deny warnings, and rejects workflow steps that can pass while failing.
- **Inventory:** [`p10-coverage.json`](../libs/tools-harness-ts/p10-coverage.json)
  maps the ten rules to the mechanisms that enforce them and lists every
  limitation that remains, each with a stable `GAP-` id and the next step.
  `bun run p10:coverage` prints it with the live violation count of each rule.

## Scope

Every TypeScript and JavaScript file git tracks or sees as new and not ignored:
`.ts`, `.tsx`, `.mts`, `.cts`, `.js`, `.mjs`, `.cjs`, `.jsx`. Product code,
tests, scripts, tooling and the design system are held to the same limits.
Generated files are the gitignored ones; no marker inside a file can declare it
generated. The only excluded files are those of the third-party skills pinned
in `skills-lock.json`.

## Limits

The numeric limits are in `P10_THRESHOLDS`: cyclomatic complexity 10, control
nesting 3, 60 lines (and 60 statements) per function. They apply to named
functions, callbacks, methods and components, in tests and scripts as well as
product code.

## Suppressions and exceptions

There is no inline way to disable a rule. A suppression comment is accepted
only for a path and rule listed in `LINT_SUPPRESSIONS`, and an exception to an
analyzer rule only for a path, rule and exact count listed in `P10_EXCEPTIONS`,
both in [`p10-policy.ts`](../libs/tools-harness-ts/scripts/p10-policy.ts) with a
reason. An exception is exact: it fails when the file has more or fewer
occurrences. Enforcement files are listed in `.github/CODEOWNERS`.

## Burn-down

Rules in `P10_BURN_DOWN_RULES` were not yet at zero when the standard was
adopted. For those, each package records the exact count per file in its
`p10-debt.json`. The record is exact in both directions: a file with more
violations than recorded fails, and a file with fewer fails until the count is
lowered, so recorded room cannot be reused. A file with no entry, and every file
of a new package, has no allowance. A rule never carries debt unless it is in
the burn-down list.

To pay debt down, fix the code, then run `bun run p10:debt`. It rewrites each
`p10-debt.json` with the lower counts and refuses any increase. `bun run libs/tools-harness-ts/scripts/p10-debt-cli.ts --against <ref>` fails when any count is above its value at `<ref>`. A rule leaves the
burn-down list when no package records debt for it.

## What is proven and what is not

A `proof` rule is complete over its syntactic definition. An `approximation`
says in its `limits` what it does not see: recursion through function values,
the finiteness of the collection a `for … of` iterates, and a catch handler that
does something meaningless. Whatever cannot be established mechanically is a
`GAP-` entry in the inventory, never an assumption. Bounded recursion and
iteration go through `@pkgs/async-root-shared-ts/bounded-iteration`.

## Changing the standard

A change to an enforcement file loosens or tightens the standard for every
package. Tightening goes through the ordinary pull request. Never edit
`p10-policy.ts`, a threshold or a configuration guard to make a violation pass;
fix the code.
