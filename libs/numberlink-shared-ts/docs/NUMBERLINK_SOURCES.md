# Numberlink puzzle sources

Where the shipped Numberlink puzzles come from, whether we may use them, and
how to rebuild them. The first-party packs (`src/numberlink-catalog.json`) are
ours. The Tsunagi packs (`src/numberlink-tsunagi-catalog.json`) are imported.

## Tsunagi levels

| | |
| --- | --- |
| Source | [johnmorrisdotca/tsunagi](https://github.com/johnmorrisdotca/tsunagi), connect-the-pairs levels each proved to have exactly one answer |
| Rights | MIT License, Copyright (c) 2026 John Morris. The full notice is below and must travel with the levels |
| Pinned to | commit `dce56fa4e72ce006d2e259d1a5db7d51dce8b7ca` |

### What ships

Twelve packs of 32, one per board size from 4×4 to 15×15, named
`numberlink-tsunagi-<size>x<size>`:

| Sizes | Difficulty |
| --- | --- |
| 4×4, 5×5 | Beginner |
| 6×6, 7×7 | Easy |
| 8×8, 9×9 | Medium |
| 10×10, 11×11 | Hard |
| 12×12, 13×13 | Expert |
| 14×14, 15×15 | Master |

Upstream orders each size easiest first by its own measure, so each pack takes
32 levels spread evenly along that order. Only plain boards ship: those with no
bridges, walls or portals, where every cell is covered. Sizes 20, 25 and 30 and
the portal levels are left out because this game's notation allows at most
20 by 20, and its rules play neither bridges nor portals as upstream does.

### How a level gets in

`bun run import:tsunagi` in this package:

1. Downloads each size's file from the pinned commit and refuses it unless its
   SHA-256 equals the one in `src/tsunagi-sources.ts`.
2. Keeps plain levels and respells each as canonical NL1 notation, relettering
   so letters appear in reading order.
3. Drops a board that repeats a shipped one under rotation, reflection or
   relettering.
4. Replays the answer as a drawing under the game's own rules and drops a level
   it does not complete.
5. For boards of 49 cells or fewer, runs the game's solver and drops a board it
   finds a second answer for.
6. Spreads 32 across each pack and writes `src/numberlink-tsunagi-catalog.json`,
   including the commit, the checksum of each file read and how many levels each
   step kept.

`bun run import:tsunagi -- --check` does the same and fails when the committed
file differs.

Larger boards rely on upstream's own proof of one answer. The tests re-prove it
for a sample of the small boards.

### Where the packs live

The packs are not in the app bundle. `src/numberlink-seed-packs.ts` lists them and
`bun run puzzles:seed-packs` (Release runs it; so does the Populate workflow)
writes them into the puzzle content tables, from which the sync engine delivers
them to every device.

### Other collections

Looked at and not used:

- [puzzlekit-dataset](https://github.com/SmilingWayne/puzzlekit-dataset), 52
  thousand puzzles of more than a hundred kinds. It states no licence, so no
  right to redistribute it.
- [thomasahle/numberlink](https://github.com/thomasahle/numberlink), a
  generator and solver under AGPL-3.0. Pulling its code or output into the app
  would carry that licence with it.
- Flow Free and similar commercial level sets, which are not ours to copy.

### MIT notice for Tsunagi

```text
MIT License

Copyright (c) 2026 John Morris

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
