# Sound asset licenses

Every committed sound is original or CC0 1.0 and may be redistributed without
restriction.

## Original synthesis

Nearly every sound is synthesized from the recipes in
[`pkgs/sounds-server-ts/scripts/synth`](../../sounds-server-ts/scripts/synth)
and released under CC0 1.0. The manifest records `origin: "synthesized"`.

## Recorded foley

| Source | License | URL | Used for |
| ------ | ------- | --- | -------- |
| Kenney Casino Audio | CC0 1.0 | https://kenney.nl/assets/casino-audio | `commerce.coins` |
| Kenney RPG Audio | CC0 1.0 | https://kenney.nl/assets/rpg-audio | `commerce.gems` |

Optional credit: Kenney (kenney.nl). CC0 text: https://creativecommons.org/publicdomain/zero/1.0/

## Never committed

These forbid redistributing raw files as a library, or restrict commercial use:
Sonniss GDC Game Audio Bundles, Shapeforms Audio Free SFX, and the Lichess
sound sets (the default set is not free; the others are AGPL or
non-commercial).

## Verification

`bun run --filter @pkgs/sounds-server-ts verify:licenses` checks that every
manifest entry has a recognized license and a source URL.
