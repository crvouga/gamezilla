# Sokoban puzzle sources

Where the shipped Sokoban puzzles come from, whether we may use them, and how
to rebuild them. The first-party warehouses (`src/catalog/warehouses.json`)
are ours. The Boxoban packs (`src/catalog/boxoban.json`) are imported.

## Boxoban levels

| | |
| --- | --- |
| Source | [google-deepmind/boxoban-levels](https://github.com/google-deepmind/boxoban-levels), about 1.5 million levels of four crates in a ten by ten room |
| Rights | Apache License 2.0. The repository carries it twice (`LICENSE`, `LICENSE.txt`); the two differ only by a blank first line. Our copy is [`boxoban-levels-license.txt`](boxoban-levels-license.txt) |
| Pinned to | commit `78011d8c86ad423bfb2e1005012393b4c3c24409` |
| Credit | Guez, Mirza, Gregor, Kabra, Racaniere, Weber, Raposo, Santoro, Orseau, Eccles, Wayne, Silver, Lillicrap, Valdes, *An investigation of Model-free planning: boxoban levels*, 2018 |

Upstream lists the levels, not their answers, and states that it is not an
official Google product.

### What ships

Three files, one thousand levels each, become nine packs of 64:

| File | Packs | Difficulty |
| --- | --- | --- |
| `unfiltered/valid/000.txt` | `sokoban-boxoban-unfiltered-1` to `-3` | Easy, Easy, Medium |
| `medium/valid/000.txt` | `sokoban-boxoban-medium-1` to `-3` | Medium, Medium, Hard |
| `hard/000.txt` | `sokoban-boxoban-hard-1` to `-3` | Hard, Expert, Expert |

The full collection is far too large to publish, so the build keeps
192 levels from each file, spread evenly from the fewest pushes to the most.
Difficulty is therefore relative to each file, not a measure across files.

### How a level gets in

`bun run import:boxoban` in this package:

1. Downloads each file from the pinned commit and refuses it unless its SHA-256
   equals the one in `src/boxoban-sources.ts`.
2. Reads every level and writes it as canonical SK1 notation.
3. Searches for a win with `solveSokobanByPushes`, bounded by expansions rather
   than time, so every machine keeps the same levels. A level without a proven
   win is dropped.
4. Replays the moves under the game's own rules and drops a level they do not
   win.
5. Drops a board the first-party packs already ship, ranks the rest, spreads 192
   across the packs and writes `src/catalog/boxoban.json`, including the commit,
   the checksum of each file read and how many levels each step kept.

`bun run import:boxoban -- --check` does the same and fails when the committed
file differs, which is how to confirm a rebuild is byte for byte the same.

The pinned files make the build repeatable. To move to newer upstream files,
change the commit and checksums in `src/boxoban-sources.ts` and rebuild.

### Where the packs live

The packs are not in the app bundle. `src/sokoban-seed-packs.ts` lists them and
`bun run puzzles:seed-packs` (Release runs it; so does the Populate workflow)
writes them into the puzzle content tables, from which the sync engine delivers
them to every device.

### Other collections

Classic hand-made collections (Thinking Rabbit, Microban, Sasquatch and
others) were not evaluated for redistribution terms and are not used. Add one
only after confirming in writing that its licence allows shipping it in an app.
Boxoban is the large collection found with a licence that plainly allows it.
