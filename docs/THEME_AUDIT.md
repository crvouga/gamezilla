# Theme audit: premium game table and paper shell

Inventory taken on `main` at `44e9d6c745` before the paper shell change,
and re-measured after it. Counts come from
`grep` over source (generated `tokens.css` reported separately) and from
the lint rules named below; screen states come from the Storybook screen
fixtures the evidence script captures
(`pkgs/ui-root-harness-ts/scripts/capture-evidence.ts`).

## Where visual values live

| Scope | Raw hex | `rgb()` / `rgba()` | Raw shadow | Visual inline style | `class` in product code |
| --- | --- | --- | --- | --- | --- |
| Feature code (`libs/*-client-ts/src`, `apps/product-ts/src`, `apps/product-client-ts`), before | 0 | 0 | 0 | 0 | 0 outside stories/examples |
| Feature code, after | 0 | 0 | 0 | 0 | 0 outside stories/examples |
| Design system (`pkgs/ui-root-client-ts`), excluding generated tokens | 4 | 0 | 3 | dynamic values only | n/a |
| Generated token layer (`src/tokens.css`) | 146 | – | – | – | – |

The four design-system hex values are third-party brand marks (Google and
Apple sign-in), whose colors their brand rules fix. The three raw shadows
are focus/selection rings (`0 0 0 3px var(--ui-color-…)`): token colors,
literal ring widths (see Follow-ups).

Feature code was already at zero before this change: the repo enforces it
with `design-vocabulary.ts`, `design-composition.ts`, `design-literals.ts`
and `no-inline-style-prop.grit` (see the design-system README, “Guard
rails”). This change keeps it at zero and adds no exemption.

## Tokens: brief versus repository

The brief's palette, type, radii, elevations and motion were already the
repository's tokens (`pkgs/ui-root-shared-ts/src/design-tokens.json`):
surfaces `#14121F` / `#1D1A2E` / `#272340` / `#332E52`, well `#0E0C18`,
the primary ramp `#7B6CFF` / `#8A7CFF` / `#5444E0` / `#3A2DB0` / `#A89CFF`,
amber, coral, mint and sky with their lips, text `#F4F2FF` / `#A9A4C8` /
`#6F6A92`, toggle-on `#4B3FC4`, Fredoka 600 and Nunito Sans self-hosted,
radii 10 / 12 / 16 / 999, the four elevation recipes and the spring curve.

Added for the paper shell:

| Token | Value | Note |
| --- | --- | --- |
| `paper`, `paperTop`, `paperShade`, `paperEdge`, `paperLip` | `#F3ECDD`, `#FBF7EE`, `#E9DFC8`, `#D9CDB4`, `#CDBF9F` | as briefed |
| `ink` | `#2A2540` | as briefed |
| `inkMuted` | `#625B7E` | briefed `#6B6488` is 4.17:1 on `paperShade`; darkened to hold AA (4.78:1) |
| `inkDanger` | `#9C2F3A` | destructive words on paper; coral itself is ~2.5:1 on cream |
| `paperLipDanger`, `inkHover`, `inkPress`, `primaryHalo`, `paperGloss`, `shadowContact` | – | washes, lips and shadow colors the recipes need |
| `--ui-elev-paper`, `-paper-key`, `-paper-key-pressed`, `-glow`, `-status-light` | – | `--elev-paper` exactly as briefed |
| `--ui-finish-paper`, `-paper-grain`, `-paper-key`, `-paper-key-danger`, `-paper-accent`, `-tape` | – | grain: fractal-noise SVG at 9% opacity |
| `--ui-radius-bar` | 18px | |
| `--ui-bar-height`, `--ui-bar-tape` | 58px, 72px | |

`palette-contrast.test.ts` now holds ink, ink-muted and the danger ink on
every paper stop, the focus ring on paper, and the live pill's words in
its well.

## Components

| Before | After |
| --- | --- |
| `AppHeaderIsland` (horizontal row and vertical sidebar), `sidebarRow`, breadcrumb pills in the header | `AppBar` (paper); the sidebar and the unused header-breadcrumb mode are deleted |
| Space row 1 inside `SpaceShell` | `SpaceBar` (accent-tinted, taped paper) |
| `MiniPlayerDock` / `MiniPlayerBar` | `LiveSpacePill` (in the app bar, or docked above the phone tab bar) |
| `TabBar` | `BottomTabBar` (paper, with a `dock` slot) |

To hold the design system at its 475-file cache-hygiene cap, the shell family shares one stylesheet (`paper/paper.module.css`), `LiveSpacePill` is exported from `@pkgs/ui-root-client-ts/app-bar`, `SpaceBar` from `…/space-shell` and `runShellTransition` from `…/app-frame-chrome`.
| – | `Paper` surface primitive, `Button variant="paper"`, `runShellTransition` |

## Screens and states captured

Every row is captured at 1440×900 and 390×844 before and after; the lobby
and chess also at 2560×1440.

| Area | States |
| --- | --- |
| Spaces lobby | populated, hosting several, empty, loading, refused change |
| Search | results, offline, failed |
| Notifications | populated, empty |
| Profile | ready |
| Account menu | open |
| Shell | A: app bar; B: space bar (chess); C: minimized, pill in the app bar / docked on a phone |
| Games, mid-game | chess (and in check), Sokoban, Battleship, Numberlink, Connect Four, Hearts, Quoridor, Word Tiles, Pong, Light Cycles |
| Game states | connection needed (offline), waiting for opponent |
| Style guide | theme tokens, paper, buttons, switch, select, badges, avatar, tabs, progress, skeleton, modal, board materials |

## Follow-ups

- The three ring outlines above should read a ring-width token.
- A light theme is a second primitive set over the same roles; paper
  already scopes its own ink, so it needs no change for it.
