import { afterEach, expect, test } from 'bun:test';
import { LightCyclesBoard } from '@libs/light-cycles-client-ts/light-cycles-board';
import { lightCyclesFrame } from '@libs/light-cycles-client-ts/light-cycles-frame';
import { lightCyclesConfig } from '@libs/light-cycles-shared-ts/light-cycles-config';
import {
  lightCyclesPositionCodec,
  lightCyclesStart,
} from '@libs/light-cycles-shared-ts/light-cycles-position';
import type { LightCyclesState } from '@libs/light-cycles-shared-ts/light-cycles-state';
import { createLightCyclesStep } from '@libs/light-cycles-shared-ts/light-cycles-step';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import type { GameSimulationControls } from '@pkgs/turn-game-shared-ts/game-presentation';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, fireEvent } from '@solidjs/testing-library';
import { createRoot, createSignal, flush } from 'solid-js';

afterEach(cleanup);

const trio = lightCyclesPositionCodec(3);
const step = createLightCyclesStep(lightCyclesConfig());

function running(state: LightCyclesState): LightCyclesState {
  return { ...state, phase: 'running', phaseTick: 1 };
}

function board(sides: readonly GameSide[], initial: LightCyclesState) {
  const [position, setPosition] = createSignal(trio.encode(initial));
  const [stale, setStale] = createSignal(false);
  const inputs: unknown[] = [];
  const view = renderWithI18n(() => (
    <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
      <LightCyclesBoard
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
    "state.riders.find((rider) => rider.seat === 'white')"
  );
  const view = board(['white'], state);
  const text = view.getByTestId('arena-description').textContent ?? '';
  expect(text).toContain(
    `Arena ${state.width} columns by ${state.height} rows.`
  );
  expect(text).toContain(`Nova: column 31, row ${comet.y + 1}`);
  expect(text).toContain(
    `Comet: column 10, row 7, heading right. Free cells: 20 ahead, ${comet.y} to the left, ${state.height - comet.y - 1} to the right.`
  );
  expect(text).toContain('Ember: column 31, row 22, heading left. Nova');
});

test('a rider steers only its own seat, with its round, from the pad and the keyboard', () => {
  const view = board(['black'], running(lightCyclesStart(3, 3)));
  expect(view.queryByTestId('arena-white-pad-up')).toBeNull();
  fireEvent.pointerDown(view.getByTestId('arena-black-pad-up'));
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
  for (let tick = 1; tick <= 2000; tick++) {
    if (done(current)) return current;
    current = step(current, [], {
      tick,
      deltaMs: 1000 / 30,
      elapsedMs: (tick * 1000) / 30,
      random: () => 0,
    });
  }
  if (done(current)) return current;
  throw new Error('the scripted round never got there');
}

test('a crashed rider, a round result and a lost connection each refuse steering with a reason', () => {
  const start = lightCyclesStart(3, 3);
  const crashed = until(start, (state) => state.crashes.length > 0);
  const seat = present(crashed.crashes[0], 'crashed.crashes[0]').seat;
  const view = board([seat], crashed);
  expect(view.getByTestId('arena-status').dataset['steering']).toBe('crashed');
  // regression: light-cycles-crash-pad-and-obscured-result
  const pad = view.getByTestId(`arena-${seat}-pad`);
  expect(pad.dataset['concealed']).toBe('true');
  expect(pad.getAttribute('aria-hidden')).toBe('true');
  const up = view.getByTestId(`arena-${seat}-pad-up`);
  expect(up instanceof HTMLButtonElement && up.disabled).toBe(true);
  fireEvent.click(view.getByTestId(`arena-${seat}-pad-up`));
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
  view.setStale(false);
  flush();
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
  const view = renderWithI18n(() => (
    <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
      <LightCyclesBoard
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

function otherDeviceSimulation(claim: () => void): GameSimulationControls {
  return {
    paused: false,
    stale: false,
    sides: [],
    elsewhere: ['white'],
    claim,
    onInput: () => {
      throw new Error('a device that does not steer sends no turn');
    },
    onRelease: () => {},
  };
}

function renderOtherDeviceBoard(
  position: string,
  simulation: GameSimulationControls
) {
  return renderWithI18n(() => (
    <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
      <LightCyclesBoard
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
): string | null | undefined {
  let line: string | null | undefined;
  createRoot((dispose) => {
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
    expect(ride?.id).toBe('ride-here');
    expect(ride?.placement).toBe('session');
    expect(ride?.label).toBe('Ride from this device');
    ride?.run();
    line = session.line?.();
    dispose();
  });
  return line;
}

test("a person's other device says it does not steer their rider and offers to ride from it", () => {
  let claims = 0;
  const simulation = otherDeviceSimulation(() => {
    claims += 1;
  });
  const position = trio.encode(running(lightCyclesStart(3, 3)));
  const view = renderOtherDeviceBoard(position, simulation);
  expect(view.getByTestId('arena-status').dataset['steering']).toBe(
    'elsewhere'
  );
  expect(view.queryByTestId('arena-white-pad-up')).toBeNull();
  expect(rideFromThisDevice(position, simulation)).toBe(
    'Round 1 · You ride Comet on another device.'
  );
  expect(claims).toBe(1);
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
    view.getByText(/Swipe your half or use your pad\. Avoid edges and trails\./)
  ).toBeDefined();
});

// regression: light-cycles-pad-swipe-spatial-mismatch
test('shared pads follow the left Ember and right Comet swipe regions', () => {
  const view = board(['white', 'black'], running(lightCyclesStart(3, 3)));
  // regression: light-cycles-unmarked-touch-halves
  expect(view.getByTestId('arena-arena-touch-0').textContent).toBe(
    'Left: Ember'
  );
  expect(view.getByTestId('arena-arena-touch-1').textContent).toBe(
    'Right: Comet'
  );
  const pads = view.container.querySelectorAll(
    '[data-component="DirectionPad"]'
  );
  expect(Array.from(pads, (pad) => pad.getAttribute('data-testid'))).toEqual([
    'arena-black-pad',
    'arena-white-pad',
  ]);
  fireEvent.click(view.getByTestId('arena-black-pad-up'));
  fireEvent.click(view.getByTestId('arena-white-pad-down'));
  expect(view.inputs).toEqual([
    ['black', { round: 1, heading: 'up' }],
    ['white', { round: 1, heading: 'down' }],
  ]);
});

// regression: light-cycles-rider-name-and-result-hierarchy
test('seat statistics name riders while round context does not repeat the outcome', () => {
  const state = until(
    running(lightCyclesStart(3, 3)),
    (value) => value.phase === 'round-over'
  );
  const position = trio.encode(state);
  const frame = lightCyclesFrame(3);
  expect(frame.seats.stat(position, 'white')?.label).toContain('Comet');
  expect(frame.seats.stat(position, 'black')?.label).toContain('Ember');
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
  const picker = view.getByRole('combobox', { name: 'Arena camera' });
  expect(arena.getAttribute('data-follow')).toBe('0');
  expect(picker).toHaveProperty('value', '0');
  fireEvent.pointerDown(picker, {
    pointerId: 1,
    button: 0,
    clientX: 100,
    clientY: 40,
  });
  fireEvent.pointerMove(arena, { pointerId: 1, clientX: 150, clientY: 40 });
  fireEvent.change(picker, { target: { value: '1' } });
  expect(arena.getAttribute('data-follow')).toBe('1');
  expect(view.inputs).toEqual([]);
  fireEvent.change(picker, { target: { value: 'arena' } });
  expect(arena.getAttribute('data-follow')).toBe('arena');
  fireEvent.keyDown(arena, { key: 'ArrowUp' });
  expect(view.inputs).toEqual([['white', { round: 1, heading: 'up' }]]);
});

test('two people sharing one board start with both riders in view', () => {
  const view = board(['white', 'black'], running(lightCyclesStart(3, 3)));
  expect(view.getByTestId('arena-arena').getAttribute('data-follow')).toBe(
    'arena'
  );
  expect(view.getByRole('combobox', { name: 'Arena camera' })).toHaveProperty(
    'value',
    'arena'
  );
});
