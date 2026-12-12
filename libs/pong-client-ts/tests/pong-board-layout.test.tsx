import { afterEach, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PongBoardView } from '@libs/pong-client-ts/pong-board-view';
import { pongConfig } from '@libs/pong-shared-ts/pong-config';
import { pongPositionCodec } from '@libs/pong-shared-ts/pong-game';
import { initialPongState } from '@libs/pong-shared-ts/pong-state';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, screen } from '@solidjs/testing-library';
import { renderOnDevice } from './render';

afterEach(cleanup);

function mount(width: number): void {
  renderOnDevice(() => (
    <ThemeProvider fixedLayout={{ width, height: 900 }}>
      <PongBoardView
        seats={[
          { side: 'white', look: { color: 1 }, name: 'avery' },
          { side: 'black', look: { color: 2 }, name: 'jordan_plays' },
        ]}
        position={pongPositionCodec.encode(
          initialPongState(pongConfig(), () => 0)
        )}
        orientation="white"
        interactive={false}
        sound={false}
        syncKey={0}
        testId="pong"
        setup={null}
        hand={null}
        committed={[]}
        commitment={null}
        onAction={() => undefined}
        simulation={{
          paused: false,
          stale: false,
          sides: ['white'],
          onInput: () => undefined,
          onRelease: () => undefined,
        }}
      />
    </ThemeProvider>
  ));
}

// regression: pong-court-chrome-repeated
// regression: pong-keyboard-entry-undisclosed
// regression: pong-wide-guidance-asks-for-focus
test('wide: discover court focus, keys and dragging beside the points that win', () => {
  mount(1440);
  expect(screen.queryByTestId('pong-white-control')).toBeNull();
  expect(screen.getByTestId('pong-target').textContent).toBe('First to 11');
  expect(
    screen.getByText(/W and S or the arrow keys move your paddle/)
  ).toBeTruthy();
  expect(screen.queryByText(/Click or Tab/)).toBeNull();
  expect(screen.getByText(/You can also drag up and down/)).toBeTruthy();
});

// regression: pong-slider-sideways
// regression: pong-lane-beside-court
test("phone: the paddle's upright slider lies over its own half of the court", () => {
  mount(390);
  const slider = screen.getByTestId('pong-white-control');
  expect(slider.getAttribute('aria-orientation')).toBe('vertical');
  expect(slider.getAttribute('data-overlay')).toBe('true');
  const half = slider.parentElement;
  expect(half?.getAttribute('data-side')).toBe('first');
  const court = screen.getByTestId('pong');
  expect(half?.parentElement).toBe(court.parentElement);
  expect(rule('paddle-court/paddle-court.module.css', '.half')).toMatch(
    /position:\s*absolute;[\s\S]*width:\s*50%;[\s\S]*pointer-events:\s*none;/
  );
  expect(screen.queryByTestId('pong-black-control')).toBeNull();
  expect(
    screen.getByText(/Drag up and down anywhere on the court/)
  ).toBeTruthy();
});

// regression: pong-markers-unmatched
// regression: pong-other-half-unnamed
test("each paddle takes its seat's color, and the court names players only where the seats step out", () => {
  mount(390);
  expect(
    screen.getByTestId('pong-first-paddle').getAttribute('data-color')
  ).toBe('player1');
  expect(
    screen.getByTestId('pong-second-paddle').getAttribute('data-color')
  ).toBe('player2');
  expectShortLandscapeOnly(screen.getByTestId('pong-scoreboard'));
});

test('scores have spoken labels and the serve is visible on the court', () => {
  mount(1440);
  for (const id of ['pong-score-left', 'pong-score-right'])
    expect(
      screen.getByTestId(id).closest('[data-component="VisuallyHidden"]')
    ).not.toBeNull();
  expect(
    screen.getByTestId('pong').contains(screen.getByTestId('pong-status'))
  ).toBe(true);
});

// regression: pong-score-off-court
// regression: pong-score-over-ball-path
test('the court draws no score over the play; a listener hears it', () => {
  mount(1440);
  const scoreboard = screen.getByTestId('pong-scoreboard');
  expectShortLandscapeOnly(scoreboard);
  expect(screen.getByTestId('pong').contains(scoreboard)).toBe(false);
  expect(scoreboard.getAttribute('aria-hidden')).toBe('true');
  expect(screen.getByTestId('pong-score-left').textContent).toBe('Left 0');
});

const UI_SOURCE_ROOTS = [
  'ui-root-client-ts',
  'game-ui-client-ts',
  'game-board-ui-client-ts',
  'space-ui-client-ts',
].map((name) => join(import.meta.dirname, '../../../pkgs/' + name + '/src'));
const uiPath = (file: string): string =>
  UI_SOURCE_ROOTS.map((dir) => join(dir, file)).find((path) =>
    existsSync(path)
  ) ?? join(UI_SOURCE_ROOTS[0] ?? '', file);

function rule(file: string, selector: string): string {
  const css = readFileSync(uiPath(file), 'utf8');
  const open = css.indexOf('{', css.indexOf(`${selector} {`));
  return css.slice(open + 1, css.indexOf('}', open));
}

function expectShortLandscapeOnly(scoreboard: HTMLElement): void {
  expect(scoreboard.parentElement?.getAttribute('data-board-scores')).toBe(
    'short-landscape'
  );
  expect(
    rule(
      'paddle-court/paddle-court.module.css',
      '.frame[data-scoreboard="short-landscape"] > .scoreboard'
    )
  ).toMatch(/display:\s*none;/);
}

// regression: pong-phone-court-small
// regression: pong-phone-court-small-again
test('phone: the court takes the whole width, its paddles and score readable', () => {
  mount(390);
  const stage = screen.getByTestId('pong').parentElement;
  expect(stage?.children).toHaveLength(2);
  expect(stage?.querySelectorAll('input[type="range"]')).toHaveLength(1);
  expect(
    stage?.parentElement?.querySelectorAll('input[type="range"]')
  ).toHaveLength(1);
  const paddle = screen.getByTestId('pong-first-paddle');
  expect(Number(paddle.getAttribute('width'))).toBe(
    pongConfig().paddleWidth * 2
  );
  const opacity = /opacity: ([\d.]+)/.exec(
    rule('paddle-court/paddle-court.module.css', '.score')
  )?.[1];
  expect(Number(opacity)).toBeGreaterThanOrEqual(0.7);
});

// regression: pong-score-muted-on-court
test('the score is drawn in the bright ink, each side named small beside it', () => {
  mount(390);
  const score = rule('paddle-court/paddle-court.module.css', '.score');
  expect(score).toMatch(/color:\s*var\(--ui-color-text\);/);
  expect(Number(/opacity: ([\d.]+)/.exec(score)?.[1])).toBeGreaterThanOrEqual(
    0.9
  );
  expect(score).toMatch(/font-size:\s*var\(--ui-font-size-2xl\);/);
  expect(rule('paddle-court/paddle-court.module.css', '.own')).toMatch(
    /font-size:\s*var\(--ui-font-size-sm\);/
  );
  const first = screen.getByTestId('pong-court-score-first');
  const mark = screen
    .getByTestId('pong-scoreboard')
    .querySelector('[data-side="first"][data-own]');
  if (mark === null) throw new Error('no side name');
  expect(mark.parentElement).toBe(first.parentElement);
});

// regression: pong-thumb-over-play
// regression: pong-drag-lane-narrow
test('phone: a thumb-wide drag lane runs along the outer edge of the person’s own half', () => {
  mount(390);
  const config = pongConfig();
  const lane = screen.getByTestId('pong-first-lane');
  expect(Number(lane.getAttribute('x'))).toBe(0);
  const width = Number(lane.getAttribute('width'));
  expect(width).toBeGreaterThan(config.paddleInset);
  expect(width).toBeGreaterThanOrEqual(config.width / 6);
  expect(width).toBeLessThan(config.width / 4);
  expect(screen.queryByTestId('pong-second-lane')).toBeNull();
});

// regression: pong-slider-stray
test("phone: the paddle's slider draws only a focus ring around its half", () => {
  mount(390);
  const control = screen.getByTestId('pong-white-control');
  expect(control.getAttribute('data-paddle')).toBe('player1');
  expect(control.getAttribute('aria-label')).toBe('Left paddle');
  const thumb = rule(
    'range-control/range-control.module.css',
    '.vertical[data-paddle][data-overlay="true"]::-webkit-slider-thumb'
  );
  expect(thumb).toMatch(/width:\s*0;/);
  expect(
    rule(
      'range-control/range-control.module.css',
      '.vertical[data-paddle][data-overlay="true"]:focus-visible'
    )
  ).toMatch(/outline:\s*2px solid var\(--ui-color-focus-ring\)/);
});

// regression: pong-ball-tiny
test('the ball is drawn round, larger than it plays, centred where it plays', () => {
  mount(390);
  const config = pongConfig();
  const ball = screen.getByTestId('pong-ball');
  expect(ball.tagName.toLowerCase()).toBe('circle');
  expect(Number(ball.getAttribute('r'))).toBe(config.ballRadius * 2.4);
  expect(Number(ball.getAttribute('cx'))).toBe(config.width / 2);
});

// regression: pong-drag-lane-unexplained-band
test('only the held or keyboard-focused side lights its own drag lane', () => {
  const lane = rule('paddle-court/paddle-court.module.css', '.lane');
  expect(lane).toMatch(/opacity:\s*0;/);
  const css = readFileSync(
    uiPath('paddle-court/paddle-court.module.css'),
    'utf8'
  );
  for (const side of ['first', 'second']) {
    const ownLane = `.lane[data-side="${side}"]`;
    expect(css).toContain(`.court[data-held-${side}="true"] ${ownLane}`);
    expect(css).toContain(
      `.stage:has(.half[data-side="${side}"] :focus-visible) ${ownLane}`
    );
  }
  expect(css).not.toContain('.stage:active .lane');
  expect(css).toMatch(/\.lane\[data-side="second"\] \{\s*opacity: 0\.55;/);
});
