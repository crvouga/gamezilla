# Sound asset licenses

Every committed sound is original synthesis from the recipes in
[`pkgs/sounds-server-ts/scripts/synth`](../../sounds-server-ts/scripts/synth),
released under CC0 1.0, and may be redistributed without restriction. The app
ships no recorded or third-party audio.

CC0 text: https://creativecommons.org/publicdomain/zero/1.0/

## Never committed

These forbid redistributing raw files as a library, or restrict commercial use:
Sonniss GDC Game Audio Bundles, Shapeforms Audio Free SFX, and the Lichess
sound sets (the default set is not free; the others are AGPL or
non-commercial).

## Verification

`bun run --filter @pkgs/sounds-server-ts verify:licenses` checks that every
manifest entry is CC0 and has a source URL.
