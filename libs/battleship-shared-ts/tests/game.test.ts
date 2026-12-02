import { describe, expect, test } from 'bun:test';
import { battleshipAutomation } from '@libs/battleship-shared-ts/battleship-automation';
import { CELLS, cellLabel } from '@libs/battleship-shared-ts/battleship-board';
import { chooseBattleshipShot } from '@libs/battleship-shared-ts/battleship-bot';
import { battleshipGameShared } from '@libs/battleship-shared-ts/battleship-game';
import { battleshipNoticeText } from '@libs/battleship-shared-ts/battleship-notice-text';
import { battleshipRecord } from '@libs/battleship-shared-ts/battleship-record';
import type { GameRecordMetadata } from '@pkgs/turn-game-shared-ts/game-rules';
import { rules } from './battleship-oracle';

type Ui = Parameters<typeof battleshipAutomation.perform>[0];
type UiNode = ReturnType<Ui['get']>;
type FakeElement = Pick<UiNode, 'isVisible' | 'wait' | 'key'>;

function unexpectedCall(): never {
  throw new Error('Battleship automation made an unexpected driver call');
}
const unusedNode: UiNode = {
  get: unexpectedCall,
  attribute: unexpectedCall,
  tap: unexpectedCall,
  tapAt: unexpectedCall,
  drag: unexpectedCall,
  layout: unexpectedCall,
  input: unexpectedCall,
  selectFile: unexpectedCall,
  clear: unexpectedCall,
  key: unexpectedCall,
  scroll: unexpectedCall,
  wait: unexpectedCall,
  expect: {
    visible: unexpectedCall,
    hidden: unexpectedCall,
    text: unexpectedCall,
  },
  isVisible: unexpectedCall,
  text: unexpectedCall,
};
// A driver whose elements implement only the calls the automation makes.
function fakeDriver(element: (id: string) => FakeElement): Ui {
  const node = (id: string): UiNode => ({ ...unusedNode, ...element(id) });
  return {
    kind: 'fake',
    launch: unexpectedCall,
    close: unexpectedCall,
    get: node,
    key: unexpectedCall,
    snapshotHtml: unexpectedCall,
  };
}

const METADATA: GameRecordMetadata = {
  participants: [
    { name: 'Ada', rating: '1500' },
    { name: 'Grace', rating: null },
  ],
  outcome: 'white',
  reason: 'fleet sunk',
  timeControl: null,
};

describe('the Battleship registration', () => {
  test('offers game sessions, matchmaking and history, and no puzzles', () => {
    expect(battleshipGameShared.id).toBe('battleship');
    expect(Object.keys(battleshipGameShared.capabilities).sort()).toEqual([
      'history',
      'matchmaking',
      'vs-bot',
      'vs-human',
    ]);
    expect(battleshipGameShared.capabilities.matchmaking.namespace).toBe(
      'battleship/'
    );
    expect(battleshipGameShared.turnGame.rules.setup).toBeDefined();
  });
  test('the notice names the fleets and the ending', () => {
    expect(battleshipNoticeText.side('white')).toBe('Blue fleet');
    expect(battleshipNoticeText.side('black')).toBe('Red fleet');
    expect(battleshipNoticeText.ending('fleet sunk')).toBe(
      'Sank the whole fleet.'
    );
    expect(battleshipNoticeText.ending('four in a row')).toBeUndefined();
    expect(battleshipNoticeText.timeoutDraw('black')).toBe(
      'Red fleet ran out of time, but the other side cannot win.'
    );
  });
  test('the record lists the public shots and never a fleet', () => {
    const position = rules.replay(['c2:hit', 'a1:hit', 'c3:sunk:destroyer'], 3);
    const record = JSON.parse(battleshipRecord(position, '', METADATA));
    expect(record).toEqual({
      game: 'battleship',
      ruleset: 'classic-10x10-v1',
      metadata: METADATA,
      position,
      shots: ['C2 hit', 'A1 hit', 'C3 sunk'],
    });
    expect(JSON.stringify(record)).not.toContain('fleet:');
    expect(cellLabel('j10')).toBe('J10');
    expect(CELLS).toHaveLength(100);
  });
});

describe('Battleship automation', () => {
  test('chooses as the medium bot does', () => {
    const position = rules.replay(['e5:hit', 'a1:miss'], 2);
    for (const draw of [0, 0.4, 0.9])
      expect(battleshipAutomation.choose(position, () => draw, null)).toBe(
        chooseBattleshipShot(position, 'medium', () => draw)
      );
  });
  test('selects an enabled target, then confirms the shot', async () => {
    const calls: string[] = [];
    const ui = fakeDriver((id) => ({
      isVisible: async () => id === 'board-region',
      wait: async (state) => {
        calls.push(`${id} wait ${String(state)}`);
      },
      key: async (key) => {
        calls.push(`${id} key ${key}`);
      },
    }));
    await battleshipAutomation.perform(ui, 'board', 'e5');
    expect(calls).toEqual([
      'board-confirmation wait visible',
      'board-area-4 wait enabled',
      'board-area-4 key enter',
      'board-aim-e5 wait enabled',
      'board-aim-e5 key enter',
      'board-fire wait enabled',
      'board-fire key enter',
    ]);
    await expect(
      battleshipAutomation.perform(ui, 'board', 'e5:hit')
    ).rejects.toThrow();
  });
});

// regression: battleship-journey-target-region-not-ready
test('a shot waits for its region after the opponent move arrives', async () => {
  let controlsShown = false;
  let regionReady = false;
  let fired = false;
  const ui = fakeDriver((id) => ({
    isVisible: async () => controlsShown && id === 'multiplayer-board-region',
    wait: async () => {
      if (id === 'multiplayer-board-confirmation') controlsShown = true;
      if (id === 'multiplayer-board-area-1') regionReady = true;
    },
    key: async () => {
      if (!regionReady) throw new Error('Keyboard target not found');
      if (id === 'multiplayer-board-fire') fired = true;
    },
  }));
  await battleshipAutomation.perform(ui, 'multiplayer-board', 'i2');
  expect(fired).toBe(true);
});
