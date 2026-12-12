import { beforeAll, expect, test } from 'bun:test';
import { wordTilesPuzzleCues } from '@libs/word-tiles-shared-ts/word-tiles-cues';
import { DEFAULT_LEXICON_KEY } from '@libs/word-tiles-shared-ts/word-tiles-lexicon';
import { finalScoring } from '@libs/word-tiles-shared-ts/word-tiles-play';
import { newPosition } from '@libs/word-tiles-shared-ts/word-tiles-position';
import {
  wordTilesPuzzleContent as content,
  decodePuzzle,
  encodePuzzle,
  INITIAL_WORD_TILES_PUZZLE_STATE,
} from '@libs/word-tiles-shared-ts/word-tiles-puzzle';
import {
  INITIAL_RELAY,
  replayRelay,
} from '@libs/word-tiles-shared-ts/word-tiles-relay';
import { wordTilesSeedPacks } from '@libs/word-tiles-shared-ts/word-tiles-seed-packs';
import { WORD_TILES_STARTER } from '@libs/word-tiles-shared-ts/word-tiles-starter';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { replayPuzzleEvidence } from '@pkgs/turn-game-shared-ts/puzzle-content';
import { lexicon } from './word-tiles-fixtures';

beforeAll(async () => {
  await lexicon();
});
const { rules } = content;
const pack = present(wordTilesSeedPacks[0], 'relay pack');
const puzzle = present(pack.puzzles[0], 'opening relay');
const { definition, witness } = puzzle;
const state = (n: number) =>
  JSON.stringify({ v: 2, plays: witness.slice(0, n) });

test('relay solutions replay from every saved prefix, including blanks, cross words and seven-tile bonuses', () => {
  for (const entry of pack.puzzles) {
    const replay = replayPuzzleEvidence(rules, entry.definition, entry.witness);
    if (!replay.valid) throw new Error(entry.id);
    const result = replay.evidence.state;
    expect(rules.complete(entry.definition, result)).toBe(true);
    expect(
      content.validatePublication?.(entry.definition, replay.evidence)
    ).toEqual({ valid: true });
    for (const n of [0, 1, 2]) {
      const restored = JSON.stringify({
        v: 2,
        plays: entry.witness.slice(0, n),
      });
      expect(rules.validateState(entry.definition, restored)).toEqual({
        valid: true,
      });
      expect(rules.complete(entry.definition, restored)).toBe(false);
      expect(
        rules.apply(
          entry.definition,
          restored,
          present(entry.witness[n], 'play')
        )
      ).toEqual({
        accepted: true,
        state: JSON.stringify({ v: 2, plays: entry.witness.slice(0, n + 1) }),
      });
    }
  }
});

test('recompute every score and only spend bonuses once, even after undo', () => {
  const read = decodePuzzle(definition);
  if (!read.valid) throw new Error('puzzle');
  const run = replayRelay(read.value, state(3));
  if (!run.valid) throw new Error('replay');
  expect(run.value.moves.map((move) => move.score.total)).toEqual([10, 4, 8]);
  expect(content.statistics?.(definition, state(3))).toEqual({
    target: 21,
    score: 22,
  });
  expect(rules.apply(definition, state(2), 'rewind')).toEqual({
    accepted: true,
    state: state(1),
  });
  expect(rules.apply(definition, state(3), 'play:k8=0').accepted).toBe(false);
  const high = encodePuzzle({ ...read.value, target: 23 });
  expect(rules.complete(high, state(3))).toBe(false);
  expect(rules.apply(high, state(3), 'rewind')).toEqual({
    accepted: true,
    state: state(2),
  });
  expect(
    rules.complete(encodePuzzle({ ...read.value, target: 1 }), state(2))
  ).toBe(false);
  expect(
    content.validatePublication?.(high, { actions: witness, state: state(3) })
      .valid
  ).toBe(false);
  expect(content.validatePublication?.(definition)?.valid).toBe(false);
});

test('no skipping a rack, duplicate tiles, unknown words, overwrites or forged scores', () => {
  for (const play of [
    'rewind',
    'pass',
    'play:g8=0.h8=0',
    'play:h8=0.i8=5',
    'play:g8=1.g8=0',
    'play:h8=7',
  ])
    expect(rules.apply(definition, INITIAL_RELAY, play).accepted).toBe(false);
  expect(rules.apply(definition, state(1), 'play:h8=0').accepted).toBe(false);
  for (const plays of [
    [...witness, 'rewind'],
    ['play:h8=0'],
    [null],
    ['pass'],
  ]) {
    const forged = JSON.stringify({ v: 2, plays, score: 900 });
    expect(rules.validateState(definition, forged).valid).toBe(false);
    expect(rules.complete(definition, forged)).toBe(false);
  }
  expect(
    rules.complete(definition, JSON.stringify({ v: 2, plays: [], score: 900 }))
  ).toBe(false);
});

test('all racks draw from one inventory and legacy definitions and saves round trip', () => {
  const classic = present(WORD_TILES_STARTER.puzzles[0], 'starter').definition;
  const read = decodePuzzle(classic);
  if (!read.valid) throw new Error('starter');
  expect(encodePuzzle(read.value)).toBe(classic);
  expect(rules.initial(classic)).toEqual({
    accepted: true,
    state: INITIAL_WORD_TILES_PUZZLE_STATE,
  });
  expect(rules.validateState(classic, INITIAL_RELAY).valid).toBe(false);
  expect(
    rules.validateState(definition, INITIAL_WORD_TILES_PUZZLE_STATE).valid
  ).toBe(false);
  for (const racks of [
    ['Q', 'Q'],
    ['??', '?'],
    ['', 'A'],
    ['AAAAAAAA', 'B'],
  ] as const)
    expect(
      rules.validateDefinition(
        encodePuzzle({ ...read.value, nextRacks: racks })
      ).valid
    ).toBe(false);
});

test('only an accepted forward play produces the word cue', () => {
  const cue = (before: string, after: string) =>
    wordTilesPuzzleCues({ before, after, action: null, mover: 'viewer' });
  expect(cue(state(0), state(1))).toEqual(['word-accepted']);
  expect(cue(state(2), state(1))).toEqual([]);
  expect(cue(state(2), state(2))).toEqual([]);
});

test('public end records explain settlement for every seat count and both endings', () => {
  for (const seats of [2, 3, 4] as const) {
    const position = newPosition(seats, DEFAULT_LEXICON_KEY);
    const scores = position.scores.map(() => 50);
    const values = position.scores.map((_, i) => (i === 1 ? 0 : 4));
    const end = ';end:' + values.join(',');
    expect(finalScoring(position, 'pass' + end)).toEqual([]);
    const out = { ...position, turn: 1, scores, ended: 'out' as const };
    expect(finalScoring(out, 'play:h8A' + end).map((s) => s.before)).toEqual(
      scores.map((_, i) => (i === 1 ? 50 - 4 * (seats - 1) : 54))
    );
    expect(
      finalScoring({ ...out, ended: 'scoreless' }, 'pass' + end).map(
        (s) => s.adjustment
      )
    ).toEqual(values.map((v) => 0 - v));
    expect(finalScoring(out, null)).toEqual([]);
    expect(finalScoring(out, 'pass;end:4')).toEqual([]);
  }
});
