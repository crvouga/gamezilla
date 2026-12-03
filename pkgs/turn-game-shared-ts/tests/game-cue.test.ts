import { expect, test } from 'bun:test';
import {
  assertGameCues,
  GAME_CUES,
  isTableCue,
  LIFECYCLE_CUES,
  PUZZLE_CUES,
  TABLE_CUES,
} from '@pkgs/turn-game-shared-ts/game-cue';

test('the three groups of cues are disjoint and make up the vocabulary', () => {
  const names = [...LIFECYCLE_CUES, ...TABLE_CUES, ...PUZZLE_CUES];
  expect(new Set(names).size).toBe(names.length);
  expect([...GAME_CUES]).toEqual(names);
});

test('every cue is a kebab-case name', () => {
  for (const cue of GAME_CUES) expect(cue).toMatch(/^[a-z]+(-[a-z]+)*$/);
});

test('a game may declare only the table cues, never a lifecycle or puzzle cue', () => {
  for (const cue of TABLE_CUES) expect(isTableCue(cue)).toBe(true);
  for (const cue of [...LIFECYCLE_CUES, ...PUZZLE_CUES])
    expect(isTableCue(cue)).toBe(false);
  expect(isTableCue('whoosh')).toBe(false);
});

test('a declaration is a function or the board-owned marker and nothing else', () => {
  expect(() => assertGameCues('race', () => [])).not.toThrow();
  expect(() => assertGameCues('race', 'board-owned')).not.toThrow();
  for (const declared of ['move', ['move'], {}, null, 1])
    expect(() => assertGameCues('race', declared)).toThrow(
      'race: presentation.cues must be a function'
    );
});
