import { afterEach, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LightCyclesBoardView } from '@libs/light-cycles-client-ts/light-cycles-board-view';
import { lightCyclesConfig } from '@libs/light-cycles-shared-ts/light-cycles-config';
import { lightCyclesPositionCodec } from '@libs/light-cycles-shared-ts/light-cycles-position';
import {
  initialLightCyclesState,
  type LightCyclesState,
} from '@libs/light-cycles-shared-ts/light-cycles-state';
import { createLightCyclesStep } from '@libs/light-cycles-shared-ts/light-cycles-step';
import { GameSeatSwatch } from '@pkgs/game-ui-client-ts/game-seat-swatch';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, screen } from '@solidjs/testing-library';
import { For } from 'solid-js';
import { renderInDevice } from './render-in-device';

afterEach(cleanup);

const POSITION = lightCyclesPositionCodec(3).encode(
  initialLightCyclesState(lightCyclesConfig(), ['white', 'black', 'red'])
);

function mount(
  width: number,
  position = POSITION,
  sides: readonly GameSide[] = ['white']
): void {
  renderInDevice(() => (
    <ThemeProvider fixedLayout={{ width, height: 900 }}>
      <LightCyclesBoardView
        position={position}
        orientation="white"
        interactive={false}
        sound={false}
        syncKey={0}
        testId="arena"
        setup={null}
        hand={null}
        committed={[]}
        commitment={null}
        onAction={() => undefined}
        simulation={{
          paused: false,
          stale: false,
          sides,
          onInput: () => undefined,
          onRelease: () => undefined,
        }}
      />
    </ThemeProvider>
  ));
}

// regression: light-cycles-pad-on-desktop
// regression: light-cycles-desktop-input-undiscoverable
test('wide: no direction pad, one line on steering by keys', () => {
  mount(1440);
  expect(screen.queryByTestId('arena-white-pad-up')).toBeNull();
  expect(
    screen.getByText(/Click the arena or Tab to it, then steer with arrow keys/)
  ).toBeTruthy();
  expect(screen.getByText(/You can also drag to steer/)).toBeTruthy();
});

test('phone: the direction pad is under the arena, with a line on swiping', () => {
  mount(390);
  expect(screen.getByTestId('arena-white-pad-up')).toBeTruthy();
  expect(screen.getByText(/Swipe the arena or use the pad/)).toBeTruthy();
});

// regression: light-cycles-compact-keyboard-help-missing
test('compact layouts explain keyboard focus and both shared rider mappings', () => {
  mount(390, POSITION, ['white', 'black']);
  const hint = screen.getByText(/Keyboard: click or Tab to the arena/);
  expect(hint.textContent).toContain('Comet uses arrow keys');
  expect(hint.textContent).toContain('Ember uses W, A, S and D');
  cleanup();
  mount(768);
  expect(
    screen.getByText(/Keyboard: click or Tab to the arena/).textContent
  ).toContain('arrow keys or W, A, S and D');
});

// regression: light-cycles-scores-twice
test('the scores and the round are said to a listener, not drawn over the arena again', () => {
  mount(1440);
  for (const id of ['arena-score-white', 'arena-round']) {
    const hidden = screen
      .getByTestId(id)
      .closest('[data-component="VisuallyHidden"]');
    expect(hidden).not.toBeNull();
  }
});

// regression: light-cycles-pad-off-screen
// regression: light-cycles-pad-beside-hint
test('phone: one rider steers from a compact pad right under the arena', () => {
  mount(390);
  const pad = screen.getByTestId('arena-white-pad');
  expect(pad.getAttribute('data-size')).toBe('sm');
  const hint = screen.getByText(/Swipe the arena or use the pad to steer/);
  const arena = screen.getByTestId('arena-arena');
  const follows = (a: Element, b: Element): boolean =>
    (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
  expect(follows(arena, pad)).toBe(true);
  expect(follows(pad, hint)).toBe(true);
  const row = pad.closest('[data-component="StackHorizontal"]');
  expect(row?.contains(hint)).toBe(false);
  expect(row?.className).toContain('justify-center');
  expect(pad.parentElement?.textContent).not.toContain('Comet');
});

// regression: light-cycles-phone-pad-outweighs-arena
test("phone: the pad is the arrow keys' T and the riders' heads are drawn larger", () => {
  mount(390);
  const pad = screen.getByTestId('arena-white-pad');
  expect(pad.getAttribute('data-layout')).toBe('arrows');
  expect(pad.getAttribute('data-size')).toBe('sm');
  expect(
    [...pad.querySelectorAll('button')].map((b) =>
      b.getAttribute('data-heading')
    )
  ).toEqual(['up', 'left', 'down', 'right']);
  for (const rider of [0, 1, 2])
    expect(
      screen.getByTestId(`arena-arena-rider-${rider}`).getAttribute('transform')
    ).toContain('scale(1.4)');
  cleanup();
  mount(1440);
  expect(
    screen.getByTestId('arena-arena-rider-0').getAttribute('transform')
  ).toContain('scale(1)');
  const css = readFileSync(
    join(
      import.meta.dirname,
      '../../../pkgs/game-board-ui-client-ts/src/direction-pad/direction-pad.module.css'
    ),
    'utf8'
  );
  const arrows = css.slice(css.indexOf('.pad[data-layout="arrows"] {'));
  expect(arrows.slice(0, arrows.indexOf('}'))).toMatch(
    /grid-template-areas:\s*". up ."\s*"left down right";/
  );
});

// regression: light-cycles-arena-double-frame
test('the arena has one frame: its walls, flush with the column', () => {
  mount(1440, POSITION, []);
  const arena = screen.getByTestId('arena-arena');
  const drawing = screen.getByTestId('arena-arena-drawing');
  const css = readFileSync(
    join(
      import.meta.dirname,
      '../../../pkgs/game-board-ui-client-ts/src/trail-arena/trail-arena.module.css'
    ),
    'utf8'
  );
  const rule = (selector: string): string => {
    const open = css.indexOf('{', css.indexOf(`\n${selector} {`));
    return css.slice(open + 1, css.indexOf('}', open));
  };
  expect(css).toMatch(/\.arena \{[^}]*background:\s*none;/);
  expect(rule('.drawing')).toMatch(/width:\s*100%;/);
  const [ground, , wall] = drawing.querySelectorAll(':scope > rect');
  expect(ground).toBeDefined();
  expect(ground?.getAttribute('fill')).toMatch(/^url\(#trail-arena-.+-deck\)$/);
  expect(wall).toBeDefined();
  for (const attribute of ['x', 'y', 'width', 'height', 'rx'])
    expect(wall?.getAttribute(attribute)).toBe(ground?.getAttribute(attribute));
  const viewBox = drawing.getAttribute('viewBox')?.split(' ').map(Number);
  expect(viewBox?.[0]).toBeLessThan(Number(wall?.getAttribute('x')));
  expect(viewBox?.[1]).toBeLessThan(Number(wall?.getAttribute('y')));
  expect(arena.contains(drawing)).toBe(true);
});

test("a trail paint's swatch matches its rider's trail token", () => {
  const css = readFileSync(
    join(
      import.meta.dirname,
      '../../../pkgs/game-board-ui-client-ts/src/trail-arena/trail-arena.module.css'
    ),
    'utf8'
  );
  const paints = [
    'trail-one',
    'trail-two',
    'trail-three',
    'trail-four',
  ] as const;
  renderInDevice(() => (
    <For each={paints}>
      {(paint) => (
        <GameSeatSwatch
          look={{ color: paint, mark: 'C' }}
          dataSet={{ testid: paint }}
        />
      )}
    </For>
  ));
  paints.forEach((paint, rider) => {
    const token = new RegExp(
      `\\.arena \\[data-rider="${rider}"\\] \\{\\s*--rider-color: var\\(--ui-color-game-light-cycles-([a-z]+)\\);`
    ).exec(css)?.[1];
    expect(token).toBeDefined();
    expect(screen.getByTestId(paint).className).toContain(
      `bg-game-light-cycles-${token ?? ''}`
    );
  });
});

// regression: light-cycles-unreadable-no-recovery
test('the literal unreadable trio position offers existing app version recovery', () => {
  mount(390, 'light-cycles-3:not-a-position');
  expect(
    screen.getByRole('link', { name: 'Check app version' }).getAttribute('href')
  ).toBe('/more/about');
  expect(screen.getByRole('alert').textContent).toContain(
    'then reopen this game'
  );
  expect(screen.queryByRole('application')).toBeNull();
});

// regression: light-cycles-unreadable-recovery-outweighed-by-resign
test('the unreadable position leads with its recovery on a warning surface', () => {
  mount(390, 'light-cycles-3:not-a-position');
  const link = screen.getByRole('link', { name: 'Check app version' });
  const notice = link.closest('[data-component="Notice"]');
  expect(notice?.getAttribute('data-tone')).toBe('warning');
  expect(notice?.contains(screen.getByRole('alert'))).toBe(true);
  const resign = screen.queryByRole('button', { name: 'Resign' });
  if (resign !== null)
    expect(
      link.compareDocumentPosition(resign) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
});

function after(ticks: number): string {
  const config = lightCyclesConfig();
  const step = createLightCyclesStep(config);
  let state: LightCyclesState = initialLightCyclesState(config, [
    'white',
    'black',
    'red',
  ]);
  for (let tick = 1; tick <= ticks; tick++)
    state = step(state, [], {
      tick,
      deltaMs: 1000 / config.tickRate,
      elapsedMs: (tick * 1000) / config.tickRate,
      random: () => 0,
    });
  return lightCyclesPositionCodec(3).encode(state);
}

test('wide: the steering keys hide once the rider is out', () => {
  mount(1440, after(140), ['red']);
  const keys = screen.getByTestId('arena-steering-keys');
  expect(keys.getAttribute('data-concealed')).toBe('true');
});

test('wide: two riders on one device keep only the keys of the one still riding', () => {
  mount(1440, after(140), ['white', 'red']);
  const keys = screen.getByTestId('arena-steering-keys');
  expect(keys.getAttribute('data-concealed')).toBeNull();
  expect(keys.textContent).toContain('Comet');
  expect(keys.textContent).not.toContain('Nova');
});

// regression: light-cycles-wide-keys-resize-arena
test('wide: the steering keys keep their room when this device steers no rider', () => {
  mount(1440);
  const steering = screen.getByTestId('arena-steering-keys');
  expect(steering.getAttribute('data-concealed')).toBeNull();
  cleanup();
  mount(1440, POSITION, []);
  const idle = screen.getByTestId('arena-steering-keys');
  expect(idle.getAttribute('data-concealed')).toBe('true');
  expect(idle.getAttribute('aria-hidden')).toBe('true');
  const css = readFileSync(
    join(
      import.meta.dirname,
      '../../../pkgs/ui-root-client-ts/src/key-hints/key-hints.module.css'
    ),
    'utf8'
  );
  expect(css).toMatch(
    /\.hints\[data-concealed="true"\] \{\s*visibility: hidden;\s*\}/
  );
});
