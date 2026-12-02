# Sound style guide

The sound of the app is one identity, decided here the way the look is decided
in [`@pkgs/ui-root-client-ts`](../../ui-root-client-ts/README.md): a premium
game table of soft plastic, felt and wood. Screens and games never name a
sound; they name what happened (a press, a toggle, a success, a captured
piece) and the theme decides how it sounds.

## Character

Warm, tactile, confident and never shouty. Taps feel like pressing a molded key
onto its lip; pieces feel like felt and wood; good news rings like a mallet on
a wooden bar with a little glass on top; bad news is soft, low and brief, never
a buzzer.

## Instruments

Every sound is built from five voices in [`scripts/synth`](../../sounds-server-ts/scripts/synth/voices.ts).

| Voice | Material | Used for |
| ----- | -------- | -------- |
| key | Plastic key: a short pitch-dropped body with a surface tick | presses, toggles, selections |
| tick | Plastic edge: a bright filtered click | releases, slider steps, typing |
| bar | Felt mallet on a wooden bar, three partials | confirmations, notifications, scores |
| bell | Glass bell with inharmonic partials | rewards, mentions, achievements |
| felt | Soft thump under filtered cloth | pieces moving, landing, being taken |
| air | Band-passed breath | sheets sliding, cards, pages |

## One key

Every pitch is in D major pentatonic (`SONIC_KEY`), so any two sounds heard
together or in quick succession stay consonant. Meaning is carried by contour,
register and rhythm before loudness (Brewster's earcon guidelines, followed by
Material's sound choreography):

- Positive and forward: rising intervals, higher register, mallet and bell.
- Negative and backward: falling intervals, lower register, soft tone and felt.
- Neutral and informational: a single note, or a repeated note for attention.
- Reversible actions are lighter than irreversible ones; destructive presses
  sit lower and carry a thud.
- The more important the moment in the hierarchy, the longer and richer the
  sound; routine taps stay under 160 ms.

## Layers

Loudness follows importance. The layers, their loudness targets and their
duration caps are `SONIC_LAYERS` in
[`sonic-identity.ts`](../src/sonic-identity.ts); `touch`, `control`,
`feedback`, `play`, `message` and `reward` rise in weight in that order. Every
file is mastered to its layer's loudness, peaks no higher than the ceiling in
`SONIC_MASTER`, and is measured into the manifest. `tests/sonic-identity.test.ts`
fails a sound that outlasts its layer, drifts from its loudness, clips, plays at
anything but unity volume, or lacks a layer. There are no looping sounds.

## Silence is a design choice

Hover, focus and typing are silent in the design system; repeated cues of one
kind collapse within a short window; nothing plays while sounds are muted or the
device asks for reduced motion; sound never carries meaning alone, so every cue
sits beside a visible state change.

## Adding or changing a sound

1. Write or edit its recipe in `scripts/synth/recipes-*.ts` (a recipe is a layer
   plus voices placed in time).
2. Run `bun run pkgs/sounds-server-ts/scripts/synthesize-sounds.ts`, then
   `generate-manifest.ts`, then `bunx biome format --write` on the manifest.
3. Name it in the cue theme that owns it (`UiCue` for the design system,
   `GameCue` for games) and let the tests prove it.

A recording is the exception: only real-world foley that synthesis cannot match
(`commerce.coins`, `commerce.gems`) is curated from a CC0 pack through the same
mastering. Never commit audio that is not CC0 or original.

## References

- Material Design, [Sound choreography](https://m2.material.io/design/sound/sound-choreography.html):
  related earcons share timbre and register, loudness follows the hierarchy,
  repeated actions vary slightly.
- Brewster, Wright and Edwards, [Experimentally derived guidelines for the
  creation of earcons](https://www.dcs.gla.ac.uk/~stephen/papers/HCI95.pdf):
  start a family with timbre, register and rhythm; keep earcons short.
