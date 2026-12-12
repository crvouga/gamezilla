import { afterEach, expect, test } from 'bun:test';
import { LightCyclesBoardView } from '@libs/light-cycles-client-ts/light-cycles-board-view';
import { lightCyclesFrame } from '@libs/light-cycles-client-ts/light-cycles-frame';
import { lightCyclesConfig } from '@libs/light-cycles-shared-ts/light-cycles-config';
import {
  lightCyclesPositionCodec,
  lightCyclesStart,
} from '@libs/light-cycles-shared-ts/light-cycles-position';
import type { LightCyclesState } from '@libs/light-cycles-shared-ts/light-cycles-state';
import { createLightCyclesStep } from '@libs/light-cycles-shared-ts/light-cycles-step';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type { GameSimulationControls } from '@pkgs/turn-game-shared-ts/game-presentation';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, fireEvent } from '@solidjs/testing-library';
import { createRoot, createSignal, flush } from 'solid-js';
import { renderInDevice } from './render-in-device';

afterEach(cleanup);

const trio = lightCyclesPositionCodec(3);
const step = createLightCyclesStep(lightCyclesConfig());

function running(state: LightCyclesState): LightCyclesState {
  return { ...state, phase: 'running', phaseTick: 1 };
}

function board(sides: readonly GameSide[], initial: LightCyclesState) {
  const [position, setPosition] = createSignal(
    lightCyclesPositionCodec(
      initial.riders.length === 2 ? 2 : initial.riders.length === 4 ? 4 : 3
    ).encode(initial)
  );
  const [stale, setStale] = createSignal(false);
  const inputs: unknown[] = [];
  const view = renderInDevice(() => (
    <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
      <LightCyclesBoardView
        position={position()}
        orientation="white"
        interactive={true}
        sound={false}
        syncKey={0}
        testId="arena"
        setup={null}
        hand={null}
        committed={[]}
        commitment={null}
        onAction={() => {
          throw new Error('Light Cycles has no discrete moves');
        }}
        simulation={{
          paused: false,
          stale: stale(),
          sides,
          onInput: (side, input) => inputs.push([side, input]),
          onRelease: () => {},
        }}
      />
    </ThemeProvider>
  ));
  const set = (state: LightCyclesState) => {
    setPosition(trio.encode(state));
    flush();
  };
  return { ...view, inputs, set, setStale };
}

// regression: light-cycles-nonvisual-rider-state-missing
test('the arena describes rider locations, directions and queued turns without live tick announcements', () => {
  const state = lightCyclesStart(3, 3);
  const view = board(['white'], {
    ...state,
    riders: state.riders.map((rider) =>
      rider.seat === 'white' ? { ...rider, turns: ['up'] } : rider
    ),
  });
  const description = view.getByTestId('arena-description');
  expect(description.textContent).toContain(
    'Comet: column 10, row 7, heading right. Next turn: up.'
  );
  expect(description.textContent).toContain(
    'Ember: column 31, row 22, heading left.'
  );
  expect(
    view.getByTestId('arena-arena').getAttribute('aria-describedby')?.split(' ')
  ).toContain(description.id);
  expect(description.closest('[aria-live], [role="status"]')).toBeNull();
  view.set(until(running(state), (value) => !value.riders[2]?.alive));
  expect(description.textContent).toContain('Nova has crashed');
});

// regression: light-cycles-nonvisual-hazards-missing
test('a steered rider hears its free cells ahead and to each side before a wall or trail', () => {
  const state = lightCyclesStart(3, 3);
  const comet = present(
    state.riders.find((rider) => rider.seat === 'white'),
    'the white rider'
  );
  const view = board(['white'], state);
  const text = view.getByTestId('arena-description').textContent;
  expect(text).toContain(
    `Arena ${state.width} columns by ${state.height} rows.`
  );
  expect(text).toContain(`Nova: column 31, row ${comet.y + 1}`);
  expect(text).toContain(
    `Comet: column 10, row 7, heading right. Free cells: 20 ahead, ${comet.y} to the left, ${state.height - comet.y - 1} to the right.`
  );
  expect(text).toContain('Ember: column 31, row 22, heading left. Nova');
});

test('a rider steers only its own seat, with its round, from spoken actions and the keyboard', () => {
  const view = board(['black'], running(lightCyclesStart(3, 3)));
  expect(view.queryByTestId('arena-white-pad-up')).toBeNull();
  fireEvent.click(view.getByRole('button', { name: 'Steer Ember up' }));
  const arena = view.getByRole('application', { name: 'Light Cycles arena' });
  fireEvent.keyDown(arena, { key: 'ArrowLeft' });
  expect(view.inputs).toEqual([
    ['black', { round: 1, heading: 'up' }],
    ['black', { round: 1, heading: 'left' }],
  ]);
  expect(view.getByTestId('arena-status').dataset['steering']).toBe('riding');
  // regression: light-cycles-board-without-its-own-test-id
  expect(view.getByTestId('arena')).toBeDefined();
  expect(view.getByTestId('arena-arena-rider-1').dataset['x']).toBe('30');
});

function until(
  state: LightCyclesState,
  done: (state: LightCyclesState) => boolean
): LightCyclesState {
  let current = state;
  for (let tick = 1; tick <= 2000 && !done(current); tick++) {
    current = step(current, [], {
      tick,
      deltaMs: 1000 / 30,
      elapsedMs: (tick * 1000) / 30,
      random: () => 0,
    });
  }
  if (!done(current)) throw new Error('the scripted round never got there');
  return current;
}

test('a crashed rider, a round result and a lost connection each refuse steering with a reason', () => {
  const start = lightCyclesStart(3, 3);
  const crashed = until(start, (state) => state.crashes.length > 0);
  const seat = present(crashed.crashes[0], 'the first crash').seat;
  const view = board([seat], crashed);
  expect(view.getByTestId('arena-status').dataset['steering']).toBe('crashed');
  // regression: light-cycles-crash-pad-and-obscured-result
  expect(view.queryByRole('button', { name: /Steer/ })).toBeNull();
  expect(view.inputs).toEqual([]);
  fireEvent.keyDown(view.getByTestId('arena-arena'), { key: 'ArrowUp' });
  expect(view.inputs).toEqual([]);
  const over = until(crashed, (state) => state.phase === 'round-over');
  view.set(over);
  expect(view.getByTestId('arena-status').dataset['steering']).toBe(
    'round-over'
  );
  expect(view.getByTestId('arena-arena-overlay').dataset['open']).toBe('false');
  // regression: light-cycles-round-result-fragmented
  expect(
    view.getByTestId('arena-status').contains(view.getByTestId('arena-result'))
  ).toBe(true);
  // regression: light-cycles-round-over-no-countdown
  const config = lightCyclesConfig();
  const seconds = Math.ceil(
    (config.roundOverTicks - over.phaseTick + config.countdownTicks) /
      config.tickRate
  );
  expect(view.getByTestId('arena-status').textContent).toContain(
    `Next round starts in ${seconds} s.`
  );
  expect(view.queryByText(/The round result is showing/)).toBeNull();
  expect(view.getByTestId('arena-result').textContent).toContain(
    'wins the round'
  );
  const winner = over.roundWinner;
  if (winner !== null && winner !== 'draw')
    expect(view.getByTestId(`arena-score-${winner}`).dataset['score']).toBe(
      '1'
    );
  view.set(running(start));
  view.setStale(true);
  flush();
  expect(view.getByTestId('arena-status').dataset['steering']).toBe('away');
  // regression: light-cycles-reconnecting-arena-looks-live
  expect(view.getByTestId('arena-arena').dataset['dimmed']).toBe('true');
  const overlay = view.getByTestId('arena-arena-overlay');
  expect(overlay.dataset['open']).toBe('true');
  expect(overlay.textContent).toContain('Reconnecting');
  view.set(over);
  expect(view.queryByTestId('arena-result')).toBeNull();
  expect(view.getByTestId('arena-status').dataset['steering']).toBe('away');
  view.setStale(false);
  flush();
  expect(view.getByTestId('arena-result')).toBeTruthy();
  expect(view.getByTestId('arena-arena').dataset['dimmed']).toBe('false');
  expect(view.getByTestId('arena-arena-overlay').dataset['open']).toBe('false');
});

test('a watcher sees every rider and no steering control', () => {
  const view = board([], running(lightCyclesStart(3, 3)));
  expect(view.getByTestId('arena-status').dataset['steering']).toBe('watching');
  for (const index of [0, 1, 2])
    expect(view.getByTestId(`arena-arena-rider-${index}`)).toBeDefined();
  expect(view.queryByRole('button', { name: /Steer/ })).toBeNull();
});

test('a finished game tells its riders it is finished, not that they watch', () => {
  // regression: light-cycles-finished-game-says-watching
  const start = lightCyclesStart(3, 1);
  const finished = until(
    running(start),
    (state) => state.phase === 'completed'
  );
  const view = renderInDevice(() => (
    <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
      <LightCyclesBoardView
        position={trio.encode(finished)}
        orientation="white"
        interactive={false}
        sound={false}
        syncKey={0}
        testId="arena"
        setup={null}
        hand={null}
        committed={[]}
        commitment={null}
        onAction={() => {}}
      />
    </ThemeProvider>
  ));
  expect(view.getByTestId('arena-status').dataset['steering']).toBe('finished');
});

function otherDeviceSimulation(onClaim: () => void): GameSimulationControls {
  return {
    paused: false,
    stale: false,
    sides: [],
    elsewhere: ['white' as const],
    claim: onClaim,
    onInput: () => {
      throw new Error('a device that does not steer sends no turn');
    },
    onRelease: () => {},
  };
}

function renderOtherDeviceArena(
  position: string,
  simulation: GameSimulationControls
) {
  return renderInDevice(() => (
    <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
      <LightCyclesBoardView
        position={position}
        orientation="white"
        interactive={true}
        sound={false}
        syncKey={0}
        testId="arena"
        setup={null}
        hand={null}
        committed={[]}
        commitment={null}
        onAction={() => {}}
        simulation={simulation}
      />
    </ThemeProvider>
  ));
}

function rideFromThisDevice(
  position: string,
  simulation: GameSimulationControls
) {
  return createRoot((dispose) => {
    const session = lightCyclesFrame(3).createBoard({
      position,
      orientation: 'white',
      interactive: true,
      sound: false,
      syncKey: 0,
      testId: 'arena',
      setup: null,
      hand: null,
      committed: [],
      commitment: null,
      onAction: () => {},
      simulation,
      viewer: 'white',
      seats: [],
    });
    const [ride] = session.actions();
    ride?.run();
    const line = session.line?.();
    dispose();
    return { ride, line };
  });
}

test("a person's other device says it does not steer their rider and offers to ride from it", () => {
  let claims = 0;
  const simulation = otherDeviceSimulation(() => {
    claims += 1;
  });
  const position = trio.encode(running(lightCyclesStart(3, 3)));
  const view = renderOtherDeviceArena(position, simulation);
  expect(view.getByTestId('arena-status').dataset['steering']).toBe(
    'elsewhere'
  );
  expect(view.queryByTestId('arena-white-pad-up')).toBeNull();
  const { ride, line } = rideFromThisDevice(position, simulation);
  expect(ride?.id).toBe('ride-here');
  expect(ride?.placement).toBe('session');
  expect(ride?.label).toBe('Ride from this device');
  expect(claims).toBe(1);
  expect(line).toBe('Round 1 · You ride Comet on another device.');
});

// regression: light-cycles-shared-device-guidance
test('both local riders and their swipe halves are named', () => {
  const view = board(['white', 'black'], running(lightCyclesStart(3, 3)));
  expect(view.getByTestId('arena-status').textContent).toContain(
    'You ride Comet.'
  );
  expect(view.getByTestId('arena-status').textContent).toContain(
    'You ride Ember.'
  );
  expect(
    view.getByText(/Swipe your half\. Avoid solid walls and trails\./)
  ).toBeDefined();
});

// regression: light-cycles-pad-swipe-spatial-mismatch
test('shared actions follow the left Ember and right Comet swipe regions', () => {
  const view = board(['white', 'black'], running(lightCyclesStart(3, 3)));
  // regression: light-cycles-unmarked-touch-halves
  expect(view.getByTestId('arena-arena-touch-0').textContent).toBe(
    'Left: Ember'
  );
  expect(view.getByTestId('arena-arena-touch-1').textContent).toBe(
    'Right: Comet'
  );
  fireEvent.click(view.getByRole('button', { name: 'Steer Ember up' }));
  fireEvent.click(view.getByRole('button', { name: 'Steer Comet down' }));
  expect(view.inputs).toEqual([
    ['black', { round: 1, heading: 'up' }],
    ['white', { round: 1, heading: 'down' }],
  ]);
});

// regression: light-cycles-rider-name-and-result-hierarchy
test('seat statistics count wins while round context does not repeat the outcome', () => {
  const state = until(
    running(lightCyclesStart(3, 3)),
    (value) => value.phase === 'round-over'
  );
  const position = trio.encode(state);
  const frame = lightCyclesFrame(3);
  expect(frame.seats.stat(position, 'white')?.label).toBe('Wins');
  expect(frame.seats.stat(position, 'black')?.label).toBe('Wins');
  expect(frame.turnStatus(position, 'white', [], () => null)).toContain(
    'Round 1'
  );
  expect(frame.turnStatus(position, 'white', [], () => null)).not.toContain(
    'wins'
  );
  expect(
    board(['white'], state).getByTestId('arena-result').textContent
  ).toBeTruthy();
});

// regression: light-cycles-next-turn-skipped
test('the marked and spoken next turn is first in the queue, even if the second returns to the current heading', () => {
  const state = lightCyclesStart(3, 3);
  const view = board(['white'], {
    ...state,
    riders: state.riders.map((rider) =>
      rider.seat === 'white' ? { ...rider, turns: ['up', 'right'] } : rider
    ),
  });
  expect(
    view.getByTestId('arena-arena-rider-0').getAttribute('data-next')
  ).toBe('up');
  expect(view.getByTestId('arena-description').textContent).toContain(
    'Next turn: up.'
  );
});

test('camera choices identify the followed rider and never steer a cycle', () => {
  const state = running(lightCyclesStart(3, 3));
  const view = board(['white'], state);
  const arena = view.getByTestId('arena-arena');
  expect(view.queryByRole('combobox')).toBeNull();
  const head = view.getByRole('button', { name: 'Follow Ember' });
  fireEvent.keyDown(head, { key: 'Enter' });
  expect(arena.dataset['follow']).toBe('1');
  expect(head.getAttribute('aria-pressed')).toBe('true');
  fireEvent.keyDown(head, { key: ' ' });
  expect(arena.dataset['follow']).toBe('arena');
  expect(view.inputs).toEqual([]);
  fireEvent.keyDown(arena, { key: 'ArrowUp' });
  expect(view.inputs).toEqual([['white', { round: 1, heading: 'up' }]]);
});

test('two people sharing one board start with both riders in view', () => {
  const view = board(['white', 'black'], running(lightCyclesStart(3, 3)));
  expect(view.getByTestId('arena-arena').getAttribute('data-follow')).toBe(
    'arena'
  );
  expect(view.queryByRole('combobox')).toBeNull();
});

test('Circuit and Gates render the authoritative board and explain the openings', () => {
  const state = {
    ...lightCyclesStart(3, 3),
    circuit: true,
    gates: true,
    overtime: true,
  } as const;
  const view = board(['white'], state);
  expect(view.container.querySelectorAll('[data-gate]')).toHaveLength(4);
  expect(view.container.querySelectorAll('[data-barrier]')).toHaveLength(8);
  expect(view.getByTestId('arena-description').textContent).toContain(
    'rows 11 to 18 and columns 17 to 24'
  );
  expect(view.getByTestId('arena-description').textContent).toContain(
    'lead every rival by two'
  );
  expect(view.getByTestId('arena-arena-overlay').textContent).toContain(
    'Islands'
  );
  const frame = lightCyclesFrame(3);
  const position = trio.encode(state);
  expect(frame.options.map((option) => option.read(position))).toEqual([
    3,
    'overtime',
    'circuit',
    'gates',
  ]);
  expect(frame.target?.(position)).toContain('lead by two');
  view.set(lightCyclesStart(3, 3));
  expect(
    view.container.querySelectorAll('[data-gate],[data-barrier]')
  ).toHaveLength(0);
});

for (const count of [2, 3, 4] as const) {
  test(`each spectator target toggles without steering in ${count}-rider play`, () => {
    const view = board([], running(lightCyclesStart(count, 3)));
    const field = view.getByTestId('arena-arena');
    field.setPointerCapture = () => {};
    for (let i = 0; i < count; i++) {
      const head = view.getByTestId(`arena-arena-rider-${i}`);
      const tap = {
        pointerId: 7,
        button: 0,
        clientX: 50,
        clientY: 90,
        pointerType: 'touch',
      };
      fireEvent.pointerDown(head, tap);
      fireEvent.pointerUp(field, tap);
      expect(field.dataset['follow']).toBe(String(i));
      fireEvent.pointerDown(head, tap);
      fireEvent.pointerUp(field, tap);
      expect(field.dataset['follow']).toBe('arena');
    }
    expect(view.inputs).toEqual([]);
  });
}
test('rider taps tolerate jitter but never follow after cancellation, an out-and-back swipe or pinch', () => {
  const view = board(['white'], running(lightCyclesStart(3, 3)));
  const field = view.getByTestId('arena-arena');
  const head = view.getByTestId('arena-arena-rider-0');
  field.setPointerCapture = () => {};
  const rect = () => new DOMRect(0, 0, 400, 280);
  field.getBoundingClientRect = rect;
  view.getByTestId('arena-arena-drawing').getBoundingClientRect = rect;
  head.getBoundingClientRect = () => new DOMRect(90, 90, 20, 20);
  const tap = {
    pointerId: 7,
    button: 0,
    clientX: 120,
    clientY: 100,
    pointerType: 'touch',
  };
  fireEvent.pointerDown(field, tap);
  fireEvent.pointerUp(field, { ...tap, clientX: 123 });
  expect(field.dataset['follow']).toBe('arena');
  fireEvent.pointerDown(head, tap);
  fireEvent.pointerCancel(field, tap);
  fireEvent.pointerUp(field, tap);
  fireEvent.pointerDown(head, tap);
  fireEvent.pointerMove(field, { ...tap, clientY: 84 });
  fireEvent.pointerUp(field, tap);
  expect(field.dataset['follow']).toBe('arena');
  fireEvent.pointerDown(head, tap);
  fireEvent.pointerDown(field, { ...tap, pointerId: 8, clientX: 180 });
  fireEvent.pointerMove(field, { ...tap, pointerId: 8, clientX: 240 });
  fireEvent.pointerUp(field, { ...tap, pointerId: 8, clientX: 240 });
  fireEvent.pointerMove(field, { ...tap, clientX: 155 });
  fireEvent.pointerUp(field, tap);
  expect(Number(field.dataset['zoom'])).toBeCloseTo(2);
  expect(field.dataset['follow']).toBe('arena');
  expect(view.inputs).toEqual([['white', { round: 1, heading: 'up' }]]);
  fireEvent.keyDown(field, { key: 'Home' });
  expect(field.dataset['zoom']).toBe('1');
  fireEvent.wheel(head, { deltaY: -110, clientX: 100, clientY: 100 });
  expect(Number(field.dataset['zoom'])).toBeGreaterThan(1);
  fireEvent.pointerDown(field, { ...tap, clientX: 100, clientY: 180 });
  fireEvent.pointerUp(field, { ...tap, clientX: 100, clientY: 180 });
  expect(view.inputs.at(-1)).toEqual(['white', { round: 1, heading: 'down' }]);
});

test('a live update keeps inspection scale and a swipe in progress', () => {
  const start = running(lightCyclesStart(3, 3));
  const view = board(['white'], start);
  const field = view.getByTestId('arena-arena');
  field.setPointerCapture = () => {};
  fireEvent.keyDown(field, { key: 'Home' });
  fireEvent.keyDown(field, { key: '+' });
  const touch = {
    pointerType: 'touch',
    pointerId: 1,
    button: 0,
    clientX: 98,
    clientY: 90,
  };
  fireEvent.pointerDown(field, touch);
  view.set({ ...start, phaseTick: 2 });
  expect(field.dataset['zoom']).toBe('1.5');
  fireEvent.pointerMove(field, { ...touch, clientY: 68 });
  expect(view.inputs).toEqual([['white', { round: 1, heading: 'up' }]]);
});
