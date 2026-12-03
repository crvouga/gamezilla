import { describe, expect, test } from 'bun:test';
import { numberlinkCues } from '@libs/numberlink-shared-ts/numberlink-cues';
import { encodeNumberlinkDefinition } from '@libs/numberlink-shared-ts/numberlink-definition';
import { numberlinkPuzzleContent } from '@libs/numberlink-shared-ts/numberlink-puzzle-content';
import type { Cell } from '@libs/numberlink-shared-ts/numberlink-types';
import type {
  GameCueMover,
  TableCue,
} from '@pkgs/turn-game-shared-ts/game-cue';
import { rowBoard } from './numberlink-fixtures';

const { rules } = numberlinkPuzzleContent;

const MOVERS: readonly GameCueMover[] = ['viewer', 'opponent', 'watcher'];

const DEFINITION = encodeNumberlinkDefinition(rowBoard(5, 3).definition);

const row = (y: number, to: number): readonly Cell[] =>
  Array.from({ length: to + 1 }, (_, x) => ({ x, y }));

const stroke = (pairId: string, cells: readonly Cell[]): string =>
  JSON.stringify({ pairId, cells });

function stateAfter(actions: readonly string[]): string {
  const initial = rules.initial(DEFINITION);
  if (!initial.accepted) throw new Error('the fixture board is refused');
  return actions.reduce((state, action) => {
    const next = rules.apply(DEFINITION, state, action);
    if (!next.accepted) throw new Error(`the fixture stroke is refused`);
    return next.state;
  }, initial.state);
}

function cuesOf(
  played: readonly string[],
  action: string,
  mover: GameCueMover = 'viewer'
): readonly TableCue[] {
  return numberlinkCues({
    before: stateAfter(played),
    after: stateAfter([...played, action]),
    action,
    mover,
    definition: DEFINITION,
  });
}

describe('numberlink cues', () => {
  for (const mover of MOVERS) {
    test(`a stroke that stops short extends a path for the ${mover}`, () => {
      expect(cuesOf([], stroke('row-0', row(0, 2)), mover)).toEqual([
        'path-extend',
      ]);
    });

    test(`a stroke that reaches the other end connects its pair for the ${mover}`, () => {
      expect(cuesOf([], stroke('row-0', row(0, 4)), mover)).toEqual([
        'pair-connected',
      ]);
    });
  }
});

describe('numberlink cuts', () => {
  test('a stroke across another path cuts it', () => {
    const across = [
      { x: 2, y: 0 },
      { x: 2, y: 1 },
    ];
    const cuesBy = cuesOf(
      [stroke('row-1', row(1, 4))],
      stroke('row-0', [...row(0, 1), ...across])
    );
    expect(cuesBy).toEqual(['path-extend', 'path-cut']);
  });

  test('a stroke across the end of a connected path cuts it and extends', () => {
    const connected = [stroke('row-0', row(0, 4)), stroke('row-1', row(1, 4))];
    expect(
      cuesOf(connected, stroke('row-2', [...row(2, 1), { x: 1, y: 1 }]))
    ).toEqual(['path-extend', 'path-cut']);
  });

  test('a stroke that redraws a connected pair along another route extends rather than connects', () => {
    const detour = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 3, y: 1 },
      { x: 3, y: 0 },
      { x: 4, y: 0 },
    ];
    expect(
      cuesOf([stroke('row-0', row(0, 4))], stroke('row-0', detour))
    ).toEqual(['path-extend']);
  });
});

describe('numberlink silence', () => {
  test('erasing a path makes no cue', () => {
    expect(cuesOf([stroke('row-0', row(0, 2))], stroke('row-0', []))).toEqual(
      []
    );
  });

  test('a state that did not change makes no cue', () => {
    const same = stateAfter([stroke('row-0', row(0, 2))]);
    expect(
      numberlinkCues({
        before: same,
        after: same,
        action: stroke('row-0', row(0, 2)),
        mover: 'viewer',
        definition: DEFINITION,
      })
    ).toEqual([]);
  });

  test('a transition with nothing before it, no action or no puzzle makes no cue', () => {
    const after = stateAfter([stroke('row-0', row(0, 2))]);
    const base = {
      before: stateAfter([]),
      after,
      action: stroke('row-0', row(0, 2)),
      mover: 'viewer',
      definition: DEFINITION,
    } as const;
    expect(numberlinkCues({ ...base, before: null })).toEqual([]);
    expect(numberlinkCues({ ...base, action: null })).toEqual([]);
    expect(numberlinkCues({ ...base, definition: undefined })).toEqual([]);
    expect(numberlinkCues({ ...base, action: 'not a stroke' })).toEqual([]);
  });
});
