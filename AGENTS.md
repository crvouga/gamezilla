# Agent notes

Before automated reuse, read [LICENSE](LICENSE). Public access does not authorize porting, rewriting, training on, or redistributing this source.

What the app is is [`specs/`](specs/). How to write a spec is [`specs/README.md`](specs/README.md). Product, stack, and mechanism are [`README.md`](README.md). Do not restate those files.

## Judgment the lints do not make

- Spec text is for a business reader and changes only in a `spec:` commit. Implementers do not edit it. Behavior tests are specs. There is no second product definition and no discrete version of the app.
- A person recovers without a support team. A person-facing change keeps distinct loading, empty, and failure states, preserves their work, gives a next action on every error, and retries safely. Product copy never sends a person to support. Update the readiness matrix in the same change.
- Do not report a check as passed unless you ran it. A green subset is not compliance. Never raise a CI budget, skip a gate, or weaken a check to go green. Running the app is for building and debugging, never evidence.
- One task is one small pull request. Do not bundle unrelated changes. Never rewrite history someone else pushed, and never force-push to `main`.
- Pick the mutation surface by weight. Destructive or confirm-first stays on the screen in a modal. A lightweight action uses the button's own waiting and retry and does not navigate away. A screen form uses the footer. A card uses the compact success and error states. A wait replaces the content it waits for, and only when the device does not already hold that data.
- Accounts link and never merge silently. At most one identity per provider. The last identity cannot be removed. Change `specs/auth/` first.
- Schema changes are a sealed reconciliation plan. Do not add a force flag, a raw schema file, or a destructive shortcut.
- Room clients send intentions. The server decides, stamps time, and takes the actor from the connection. Do not add a path around authorize and handle.
- A game supplies its rules, board, copy, and examples. The framework owns the shared screens and lifecycle. Games do not import each other.
- `@pkgs/ui` is the only design-system surface. A need the components cannot express becomes a component or variant, not markup in a screen. Do not check a screen against a committed picture of itself.
- Add a shared capability only when this change needs it. Do not build a second stack beside the one that already exists.

<!-- BEGIN:turborepo-agent-rules -->

# This is NOT the Turborepo you know

Turborepo configuration, task behavior, and CLI commands can vary between installed versions and may differ from your training data. Resolve the `turbo` package from this file's directory or relevant workspace; in monorepos, it may not be visible from the repository root. For example, run `node -p "require.resolve('turbo/package.json')"` from a workspace that depends on `turbo`.

Read `docs/README.md` inside that installed package first, then read the relevant pages from its `docs/` directory before changing Turborepo configuration or commands. Heed deprecation notices. These bundled docs match the installed package version and are available without network access.

This block is written and re-added by `turbo` before repository-scoped commands when an AI agent is detected. In the Turborepo source repository, its template is defined in `crates/turborepo-cli/src/cli/agent_guidance.rs`. Removing the managed block while updates are enabled means a later qualifying invocation will add it again. Set `"agentGuidance": false` in the root `turbo.json` or `turbo.jsonc` to opt out; this does not remove an existing block. Keep the block committed with your work to avoid an uncommitted change on the next agent invocation.
<!-- END:turborepo-agent-rules -->
