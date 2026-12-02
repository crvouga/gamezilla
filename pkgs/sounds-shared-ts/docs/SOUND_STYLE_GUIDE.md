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

## Taste

Sound earns its place: a cue exists where a person did or learned something,
and nowhere else.

- One gesture is one sound. Every cue a gesture raises settles together and the
  heaviest layer is the one heard (`createPolicedCuePort`), so a press that
  opens a dialog is the dialog opening, never a click on top of it.
- A repeat of one cue inside its quiet time is dropped, and slider ticks are
  sparser than presses.
- Hover, focus and typing are silent; so is any press that changes nothing and
  any move a game's own cue already voices.
- Committed game moves are voiced once, from the position they produce.
  Staging a move (choosing a tile, putting a card back) is voiced locally.
- Nothing plays while sounds are muted or the device asks for reduced motion,
  and sound never carries meaning alone: every cue sits beside a visible state
  change.

## The pit of success

Nothing here relies on remembering. The wrong thing fails a check, and the right
thing is the default:

| A contributor... | ...is stopped or guided by |
| --- | --- |
| adds a control with a handler and no cue | `cue-coverage.test.ts` scans every design-system and board package, and each exception is a named `SILENT` entry with a reason |
| adds a cue nothing emits, or a cue with no sound | `cue-vocabulary.test.ts` and the exhaustive theme tables |
| adds a game without saying what its board makes heard | `cues` is required by `defineGameClient`, and the shared `game-sound` spec runs for every game |
| plays a sound from a screen | the `direct-sound-playback` lint refuses the engine, players, ids and URLs outside the packages that own sound |
| adds a sound no cue plays | `sound-coverage.test.ts` in the composition root |
| masters a sound too loud, too long or off key | `sonic-identity.test.ts` and the synthesis tests |
| lets sound drift from the preference | the engine reads mute and volume at play time, so a setting applies at once |

A screen therefore names what happened, a game declares what its board made
happen, and the theme in the composition root decides how it sounds.

## Adding or changing a sound

1. Write or edit its recipe in `scripts/synth/recipes-*.ts` (a recipe is a layer
   plus voices placed in time).
2. Run `synthesize` in `@pkgs/sounds-server-ts` (renders the files and
   rewrites the manifest), then `bunx biome format --write` on the manifest.
3. Name it in the cue theme that owns it (`UiCue` for the design system,
   `GameCue` for games) and let the tests prove it.

Every sound is original synthesis; there are no recordings and no third-party
audio. Never commit audio that is not original or CC0.

## References

- Material Design, [Sound choreography](https://m2.material.io/design/sound/sound-choreography.html):
  related earcons share timbre and register, loudness follows the hierarchy,
  repeated actions vary slightly.
- Brewster, Wright and Edwards, [Experimentally derived guidelines for the
  creation of earcons](https://www.dcs.gla.ac.uk/~stephen/papers/HCI95.pdf):
  start a family with timbre, register and rhythm; keep earcons short.
