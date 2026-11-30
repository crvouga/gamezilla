# Compact phone readiness

This addendum records the compact-phone maintenance exception: the shared
`docs/SELF_SERVICE_READINESS.md` is owned by concurrent work and is deliberately
unchanged. Its existing phone notes are hypotheses until the hosted checks below
produce results on this revision.

The owning components are `GameLobbyScreen` (`src/game-lobby/index.tsx`),
`FixedGameSession` (`src/game-session-layout/fixed-game-session.tsx`) and
`CardTable` (`src/card-table/index.tsx`). Existing closed props suffice.
The felt, palette, finish and typography remain those of the design system.
Side-seat facts wrap between words on narrow tables instead of extending beyond
their plate. Seat names retain the existing truncation behavior.

Automated evidence is in
`../ui-root-harness-ts/tests/storybook/compact-phone/integration.checks.ts`:

- Hearts passing, play, trick completion and game completion at 320×640 and
  430×740 check containment and retain a screenshot.
- Session play and draw response at 360×640 check board width; draw response
  checks keyboard focus, 44px commands and viewport reachability.
- The long setup lobby at 360×640 scrolls to its final content above the dock.
- Every state runs serious/critical accessibility assertions.

Story IDs use `screens-games-hearts-board`, `screens-game-sessions-stage`
(`your-turn`, `draw-offered`) and `screens-game-sessions-setup--long-content`.
Browser results belong to hosted Verify Nightly diagnostics, not local viewing.
These fixtures do not establish transport, persistence or asset availability.
No new recovery or mutation path is introduced.

Shared hosted run [46432783663](https://github.com/crvouga/gamezilla/actions/runs/46432783663)
completed with 37 passing checks and five failures in the compact Hearts coverage.
The lobby reachability, normal play and draw-response checks passed, so the old
lobby/draw limitations are not reproduced by these fixtures. Hearts facts still
overflowed because the wrapping selector's CSS-module class was absent from each
fact. The follow-up attaches that class and opens the existing table disclosure
with Enter before checking passing seats on the smallest phone. A replacement
hosted verdict is required to confirm the correction.
