---
name: ci-workflows-green
description: "Only when the user explicitly invokes /ci-workflows-green or $ci-workflows-green. Drive every CI workflow — Verify PR, Verify Nightly, Release, Infra, Health — to green from one PR, in a loop; survey what is red, fix root causes, push, re-verify, repeat"
---

<!-- generated from .agents/commands by `bun run agents:sync` — do not edit -->

Run the `/ci-workflows-green` command. Its single source of truth is `.agents/commands/ci-workflows-green.md`.

Read that file in full now and follow it exactly. Treat any text the user
typed after the command as its arguments.
