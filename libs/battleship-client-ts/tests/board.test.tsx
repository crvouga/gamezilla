import { expect, test } from 'bun:test';
import {
  BattleshipBoard,
  LOCK_ON_MS,
} from '@libs/battleship-client-ts/battleship-board';
import { battleshipFrame } from '@libs/battleship-client-ts/battleship-frame';
import { CELLS } from '@libs/battleship-shared-ts/battleship-board';
import { acceptFleet } from '@libs/battleship-shared-ts/battleship-fleet';
import { encodeBattleshipPosition } from '@libs/battleship-shared-ts/battleship-position';
import {
  type GameCuePort,
  GameCuePortProvider,
} from '@pkgs/turn-game-client-ts/game-cue-port';
import type {
  GameAmbienceTheme,
  GameCue,
} from '@pkgs/turn-game-shared-ts/game-cue';
import type { GameFrameSeat } from '@pkgs/turn-game-shared-ts/game-frame';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { fireEvent } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';
import { byTestId, renderBoard } from './render';

const POSITION = encodeBattleshipPosition([
  'a1:hit',
  'e5:miss',
  'b1:sunk:destroyer',
  'c3:hit',
]);
const FLEET =
  'fleet:carrier@c3h;battleship@a5h;cruiser@a7h;submarine@a9h;destroyer@j1v';

function board(options: {
  setup: string | null;
  orientation?: GameSide;
  interactive?: boolean;
  position?: string;
  seats?: readonly GameFrameSeat[];
}) {
  const [position, setPosition] = createSignal(options.position ?? POSITION);
  const actions: string[] = [];
  const view = renderBoard(() => (
    <BattleshipBoard
      position={position()}
      orientation={options.orientation ?? 'white'}
      interactive={options.interactive ?? false}
      sound={false}
      syncKey={0}
      setup={options.setup}
      hand={null}
      committed={[]}
      commitment={null}
      testId="board"
      seats={options.seats}
      onAction={(action) => actions.push(action)}
    />
  ));
  return { actions, setPosition, clock: view.clock };
}
const own = (cell: string) => byTestId(`board-own-${cell}`);
const target = (cell: string) => byTestId(`board-target-${cell}`);
const aim = (cell: string) => {
  fireEvent.click(target(cell));
};

test('the own grid shows the viewer’s fleet from its setup and the shots fired at it', () => {
  expect(acceptFleet(FLEET)).toBe(FLEET);
  board({ setup: FLEET });
  expect(own('c3').getAttribute('data-tone')).toBe('alert');
  expect(own('c3').textContent).toBe('✕');
  expect(own('c3').getAttribute('aria-label')).toBe(
    'C3: your Carrier, hit, latest shot'
  );
  expect(own('c3').getAttribute('data-emphasis')).toBe('recent');
  expect(own('d3').getAttribute('data-tone')).toBe('occupied');
  expect(own('d3').getAttribute('aria-label')).toBe('D3: your Carrier');
  expect(own('e5').getAttribute('data-tone')).toBe('quiet');
  expect(own('e5').textContent).toBe('○');
  expect(own('e5').getAttribute('aria-label')).toBe('E5: open water, missed');
  expect(own('a1').getAttribute('data-tone')).toBe('open');
});

// regression: battleship-incoming-shot-motion
test('the incoming hit settles on the fleet and leaves the earlier miss still', () => {
  const { setPosition } = board({
    setup: FLEET,
    position: encodeBattleshipPosition([
      'a1:hit',
      'e5:miss',
      'b1:sunk:destroyer',
    ]),
  });
  expect(own('e5').hasAttribute('data-shot-arrived')).toBe(false);
  setPosition(POSITION);
  flush();
  expect(own('c3').getAttribute('aria-label')).toBe(
    'C3: your Carrier, hit, latest shot'
  );
  expect(own('c3').hasAttribute('data-shot-arrived')).toBe(true);
  expect(own('e5').hasAttribute('data-shot-arrived')).toBe(false);
});

test('the targeting grid shows only the public shots, never a ship that was not hit', () => {
  board({ setup: FLEET });
  const fired = new Set(['a1', 'b1']);
  for (const cell of CELLS) {
    const element = target(cell);
    if (fired.has(cell)) continue;
    expect(element.getAttribute('data-tone')).toBe('open');
    const rank = cell.slice(1);
    const rowLabel = cell.startsWith('a') ? rank : '';
    const columnLabel = rank === '1' ? cell.charAt(0).toUpperCase() : '';
    expect(element.textContent).toBe('');
    expect(element.parentElement?.textContent).toBe(rowLabel + columnLabel);
    expect(element.getAttribute('aria-label')).toBe(
      `${cell.toUpperCase()}: not fired at`
    );
  }
  const grid = byTestId('board-target-grid');
  expect(grid.querySelectorAll('[data-tone="occupied"]')).toHaveLength(0);
  expect(grid.textContent).not.toContain('■');
  for (const cell of ['a1', 'b1']) {
    expect(target(cell).getAttribute('data-tone')).toBe('critical');
    expect(target(cell).getAttribute('data-outlined')).toBe('true');
    expect(target(cell).textContent).toBe('✖');
  }
  expect(target('b1').getAttribute('aria-label')).toBe(
    'B1: hit, sunk Destroyer, latest shot'
  );
  expect(byTestId('board').textContent).not.toContain('Destroyer sunk');
  expect(battleshipFrame.seats.stat(POSITION, 'black')).toEqual({
    label: 'Ships',
    value: '4',
  });
  expect(battleshipFrame.seats.stat(POSITION, 'white')).toEqual({
    label: 'Ships',
    value: '5',
  });
});

test('interactive targets fire through onAction and wait, aiming, for the outcome', () => {
  // regression: battleship-preview-overrides-pending-shot
  const view = board({ setup: FLEET, interactive: true });
  expect(byTestId('board-view-panels').getAttribute('data-selected')).toBe(
    'target'
  );
  expect(target('e5').getAttribute('aria-disabled')).toBe('false');
  expect(target('e5').getAttribute('aria-label')).toBe('Fire at E5');
  expect(target('a1').getAttribute('aria-disabled')).toBe('true');
  aim('a1');
  expect(view.actions).toEqual([]);
  aim('e5');
  expect(view.actions).toEqual([]);
  expect(byTestId('board-lock-on').textContent).toContain('Locking on E5');
  view.clock.advance(LOCK_ON_MS);
  flush();
  expect(view.actions).toEqual(['e5']);
  expect(target('e5').getAttribute('data-emphasis')).toBe('pending');
  expect(target('e5').getAttribute('aria-disabled')).toBe('true');
  aim('e5');
  expect(view.actions).toEqual(['e5']);
  view.setPosition(
    encodeBattleshipPosition([
      'a1:hit',
      'e5:miss',
      'b1:sunk:destroyer',
      'c3:hit',
      'e5:miss',
    ])
  );
  flush();
  expect(target('e5').getAttribute('data-emphasis')).toBe('recent');
  expect(target('e5').getAttribute('data-tone')).toBe('quiet');
});

test('read-only boards refuse every target, and the switch keeps both grids mounted', () => {
  const view = board({ setup: FLEET });
  expect(byTestId('board-view-panels').getAttribute('data-selected')).toBe(
    'own'
  );
  const before = target('e5');
  expect(before.getAttribute('aria-disabled')).toBe('true');
  fireEvent.click(before);
  expect(view.actions).toEqual([]);
  fireEvent.click(byTestId('board-view-target'));
  expect(byTestId('board-view-panels').getAttribute('data-selected')).toBe(
    'target'
  );
  expect(target('e5')).toBe(before);
  fireEvent.click(byTestId('board-view-own'));
  expect(byTestId('board-view-panels').getAttribute('data-selected')).toBe(
    'own'
  );
});

test("the frame's turn line announces the latest shot and whose turn it is", () => {
  board({ setup: FLEET });
  expect(document.querySelector('[data-testid="board-status"]')).toBeNull();
  expect(battleshipFrame.turnStatus(POSITION, 'white', [], () => null)).toBe(
    'Hit at C3. Your turn.'
  );
});

test("the frame's turn line names the player whose turn it is, like other boards", () => {
  const names = (side: string) => (side === 'white' ? 'avery' : 'jordan');
  expect(battleshipFrame.turnStatus(POSITION, 'black', [], names)).toBe(
    'Hit at C3. avery to fire.'
  );
  expect(battleshipFrame.turnStatus(POSITION, null, [], names)).toBe(
    'Hit at C3. avery to fire.'
  );
});

test('the other side sees its own fleet and shots from its orientation', () => {
  board({
    setup:
      'fleet:carrier@a3h;battleship@a5h;cruiser@a7h;submarine@a9h;destroyer@a1h',
    orientation: 'black',
  });
  expect(own('a1').getAttribute('aria-label')).toBe('A1: your Destroyer, sunk');
  expect(own('b1').getAttribute('data-tone')).toBe('critical');
  expect(own('b1').getAttribute('data-emphasis')).toBe('recent');
  expect(own('a3').getAttribute('aria-label')).toBe('A3: your Carrier');
  expect(target('c3').getAttribute('data-tone')).toBe('alert');
  expect(target('e5').getAttribute('data-tone')).toBe('quiet');
  expect(battleshipFrame.turnStatus(POSITION, 'black', [], () => null)).toBe(
    'Hit at C3. Blue to fire.'
  );
});

test('a watcher sees two public shot boards named by side, with no ships', () => {
  board({ setup: null });
  expect(byTestId('board-own-grid').getAttribute('aria-label')).toBe(
    'Blue fleet waters'
  );
  expect(byTestId('board-target-grid').getAttribute('aria-label')).toBe(
    'Red fleet waters'
  );
  expect(document.querySelectorAll('[data-tone="occupied"]')).toHaveLength(0);
  expect(own('c3').getAttribute('aria-label')).toBe('C3: hit, latest shot');
  expect(own('d3').getAttribute('data-tone')).toBe('open');
  expect(battleshipFrame.turnStatus(POSITION, null, [], () => null)).toBe(
    'Hit at C3. Blue to fire.'
  );
});

test('a watcher sees each board named for the player whose waters it is', () => {
  board({
    setup: null,
    seats: [
      { side: 'white', look: { mark: 'B' }, name: 'jordan' },
      { side: 'black', look: { mark: 'R' }, name: 'avery' },
    ],
  });
  expect(byTestId('board-own-grid').getAttribute('aria-label')).toBe(
    'jordan’s waters'
  );
  expect(byTestId('board-target-grid').getAttribute('aria-label')).toBe(
    'avery’s waters'
  );
});

test('own fleet renders all five warship silhouettes and targeting reveals only sunk enemy wrecks', () => {
  board({ setup: FLEET });
  const ownGrid = byTestId('board-own-grid');
  expect(ownGrid.querySelectorAll('[data-ship-class]')).toHaveLength(5);

  const targetGrid = byTestId('board-target-grid');
  const revealed = targetGrid.querySelectorAll('[data-ship-class]');
  expect(revealed).toHaveLength(1);
  expect(revealed[0]?.getAttribute('data-ship-class')).toBe('destroyer');
  expect(revealed[0]?.getAttribute('data-ship-state')).toBe('sunk');

  expect(byTestId('board-own-roster').textContent).toContain('5/5 afloat');
  expect(byTestId('board-target-roster').textContent).toContain('4/5 afloat');
});

test('tablet viewports aim directly on the whole targeting board without the cramped workbench', () => {
  const actions: string[] = [];
  const view = renderBoard(
    () => (
      <BattleshipBoard
        position={POSITION}
        orientation="white"
        interactive
        sound={false}
        syncKey={0}
        setup={FLEET}
        hand={null}
        committed={[]}
        commitment={null}
        testId="tablet-board"
        onAction={(action) => actions.push(action)}
      />
    ),
    768
  );
  expect(
    document.querySelector('[data-testid="tablet-board-area-0"]')
  ).toBeNull();
  fireEvent.click(byTestId('tablet-board-target-e5'));
  expect(byTestId('tablet-board-lock-on').textContent).toContain(
    'Locking on E5'
  );
  view.clock.advance(LOCK_ON_MS);
  expect(actions).toEqual(['e5']);
});

test('active battle plays battleship-ocean ambience and sonar-ping when locking a target', () => {
  const cues: GameCue[] = [];
  const ambiences: GameAmbienceTheme[] = [];
  let stopped = 0;
  const port: GameCuePort = {
    play(cue) {
      cues.push(cue);
    },
    ambience(theme) {
      ambiences.push(theme);
      return () => {
        stopped += 1;
      };
    },
  };
  const rendered = renderBoard(
    () => (
      <GameCuePortProvider port={port}>
        <BattleshipBoard
          position={POSITION}
          orientation="white"
          interactive
          sound
          syncKey={0}
          setup={FLEET}
          hand={null}
          committed={[]}
          commitment={null}
          testId="audio-board"
          onAction={() => undefined}
        />
      </GameCuePortProvider>
    ),
    1200
  );
  expect(ambiences).toEqual(['battleship-ocean']);
  fireEvent.click(byTestId('audio-board-target-e5'));
  expect(cues).toContain('sonar-ping');
  rendered.unmount();
  expect(stopped).toBe(1);
});

test('arcade previews an entire round and cancels the prior lock when switching power', () => {
  const view = board({
    setup: FLEET,
    interactive: true,
    position: 'bs:2:combo:',
  });
  fireEvent.click(target('e5'));
  expect(target('f6')).toHaveAccessibleName('Pulse at E5');
  fireEvent.click(target('f6'));
  for (const id of ['e5', 'e4', 'e6', 'd5', 'f5'])
    expect(target(id)).toHaveAttribute('data-emphasis', 'preview');
  fireEvent.click(target('e5'));
  view.clock.advance(LOCK_ON_MS);
  expect(view.actions).toEqual([]);
  fireEvent.click(target('a1'));
  fireEvent.click(target('b1'));
  expect(target('b1')).toHaveAttribute('data-emphasis', 'preview');
  expect(target('a2')).toHaveAttribute('data-emphasis', 'none');
  view.clock.advance(LOCK_ON_MS);
  expect(view.actions).toEqual(['row/a1']);
  view.setPosition('bs:2:combo:combo/row/a1:hit+b1:miss');
  flush();
  expect(target('a1')).toHaveAttribute('data-emphasis', 'recent');
  expect(target('b1')).toHaveAttribute('data-emphasis', 'recent');
  expect(
    document.querySelectorAll(
      '[data-battleship-surface="target"] [data-ship-class]'
    )
  ).toHaveLength(0);
  fireEvent.click(target('c3'));
  expect(target('d3')).not.toHaveAccessibleName('Row at C3');
  fireEvent.click(target('c3'));
  view.clock.advance(LOCK_ON_MS);
  expect(view.actions).toEqual(['row/a1', 'c3']);
});

test('a synced position invalidates an outstanding round before its timer fires', () => {
  const view = board({
    setup: FLEET,
    interactive: true,
    position: 'bs:2:combo:',
  });
  fireEvent.click(target('b3'));
  fireEvent.click(target('b2'));
  view.setPosition('bs:2:combo:combo/single/e5:hit');
  flush();
  view.clock.advance(LOCK_ON_MS);
  expect(view.actions).toEqual([]);
});

test('watchers see the public effects but cannot choose power-ups or see intact ships', () => {
  board({ setup: null, position: 'bs:2:combo:combo/row/a1:hit+b1:miss' });
  expect(document.querySelector('[data-testid=board-patterns]')).toBeNull();
  expect(document.querySelector('[data-ship-class]')).toBeNull();
});

test('Escape cancels a corner Pulse before its countdown completes', () => {
  const view = board({
    setup: FLEET,
    interactive: true,
    position: 'bs:2:combo:',
  });
  aim('j10');
  expect(target('i9')).toHaveAccessibleName('Pulse at J10');
  aim('i9');
  fireEvent.keyDown(target('j10'), { key: 'Escape' });
  view.clock.advance(LOCK_ON_MS);
  expect(view.actions).toEqual([]);
});
