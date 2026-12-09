import { afterEach, expect, test } from 'bun:test';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { DirectionPad } from '@pkgs/game-board-ui-client-ts/direction-pad';
import { cleanup, fireEvent, render } from '@solidjs/testing-library';

afterEach(cleanup);

const LABELS = {
  up: 'Steer up',
  right: 'Steer right',
  down: 'Steer down',
  left: 'Steer left',
};

function pad(disabled = false) {
  const headings: string[] = [];
  const view = render(() => (
    <DirectionPad
      labels={LABELS}
      disabled={disabled}
      testId="pad"
      onDirection={(heading) => headings.push(heading)}
    />
  ));
  return { ...view, headings };
}

function holdingPad(keyHintLabel?: string) {
  const steps: string[] = [];
  const time = createHarnessClock();
  const view = render(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <DirectionPad
        labels={LABELS}
        disabled={false}
        size="xl"
        layout="arrows"
        repeat
        keyHintLabel={keyHintLabel}
        testId="pad"
        onDirection={(heading, repeated) =>
          steps.push(repeated ? `${heading}+` : heading)
        }
      />
    </ClockProvider>
  ));
  return { ...view, steps, time };
}

function touchOnlyDevice(touchOnly: boolean): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: !touchOnly,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
  });
}

function padButton(
  getByTestId: (id: string) => HTMLElement,
  heading: string
): HTMLButtonElement {
  const element = getByTestId(`pad-${heading}`);
  if (!(element instanceof HTMLButtonElement)) {
    throw new Error(`pad-${heading} is not a button`);
  }
  return element;
}

test('four named buttons, each with its own test id', () => {
  const view = pad();
  expect(view.getByRole('group').dataset['component']).toBe('DirectionPad');
  for (const heading of ['up', 'right', 'down', 'left'] as const) {
    const button = view.getByRole('button', { name: LABELS[heading] });
    expect(button.dataset['testid']).toBe(`pad-${heading}`);
    expect(button.getAttribute('type')).toBe('button');
  }
});

test('a touch steers on pointer-down and its click does not steer again', () => {
  const view = pad();
  const up = view.getByTestId('pad-up');
  fireEvent.pointerDown(up, { pointerType: 'touch', pointerId: 1 });
  expect(view.headings).toEqual(['up']);
  fireEvent.click(up, { detail: 1 });
  expect(view.headings).toEqual(['up']);
  const left = view.getByTestId('pad-left');
  fireEvent.pointerDown(left, { pointerType: 'mouse', button: 2 });
  fireEvent.pointerDown(left, { pointerType: 'mouse', button: 0 });
  fireEvent.click(left, { detail: 1 });
  expect(view.headings).toEqual(['up', 'left']);
});

test('keyboard and assistive-technology clicks steer on click', () => {
  const view = pad();
  const right = view.getByTestId('pad-right');
  right.focus();
  expect(document.activeElement).toBe(right);
  fireEvent.click(right, { detail: 0 });
  fireEvent.click(view.getByTestId('pad-down'), { detail: 1 });
  expect(view.headings).toEqual(['right', 'down']);
});

test('a cancelled touch does not swallow the next click', () => {
  const view = pad();
  const down = view.getByTestId('pad-down');
  fireEvent.pointerDown(down, { pointerType: 'touch', pointerId: 1 });
  fireEvent.pointerCancel(down, { pointerId: 1 });
  fireEvent.click(down, { detail: 1 });
  expect(view.headings).toEqual(['down', 'down']);
});

test('a disabled pad steers nothing', () => {
  const view = pad(true);
  for (const heading of ['up', 'right', 'down', 'left'] as const) {
    const button = padButton(view.getByTestId, heading);
    expect(button.disabled).toBe(true);
    fireEvent.pointerDown(button, { pointerType: 'touch', pointerId: 1 });
    fireEvent.click(button, { detail: 0 });
  }
  expect(view.headings).toEqual([]);
});

test('holding a button steps again on the injected clock until it is released', () => {
  const view = holdingPad();
  const right = view.getByTestId('pad-right');
  fireEvent.pointerDown(right, { pointerType: 'touch', pointerId: 1 });
  expect(view.steps).toEqual(['right']);
  expect(right.getAttribute('data-pressed')).toBe('true');
  view.time.clock.advance(359);
  expect(view.steps).toEqual(['right']);
  view.time.clock.advance(1);
  view.time.clock.advance(150);
  view.time.clock.advance(150);
  expect(view.steps).toEqual(['right', 'right+', 'right+', 'right+']);
  fireEvent.pointerUp(right, { pointerType: 'touch', pointerId: 1 });
  expect(right.getAttribute('data-pressed')).toBe('false');
  view.time.clock.advance(1000);
  expect(view.steps).toHaveLength(4);
});

test('a pad that does not repeat needs no clock and steps once per press', () => {
  const view = pad();
  const up = view.getByTestId('pad-up');
  fireEvent.pointerDown(up, { pointerType: 'touch', pointerId: 1 });
  fireEvent.pointerUp(up, { pointerType: 'touch', pointerId: 1 });
  expect(view.headings).toEqual(['up']);
});

test('the largest pad is four named square buttons in arrow-key order', () => {
  const view = holdingPad();
  const group = view.getByRole('group');
  expect(group.dataset['size']).toBe('xl');
  expect(group.dataset['layout']).toBe('arrows');
  expect(
    [...group.querySelectorAll('button')].map(
      (button) => button.dataset['heading']
    )
  ).toEqual(['up', 'left', 'down', 'right']);
});

test('a device with a keyboard names the arrow keys and W A S D, a touch screen shows nothing', () => {
  touchOnlyDevice(false);
  const keyboard = holdingPad('Move');
  const keys = keyboard.getByTestId('direction-pad-keys');
  expect(
    [...keys.querySelectorAll('kbd')].map((key) => key.textContent)
  ).toEqual(['↑', '←', '↓', '→', 'W', 'A', 'S', 'D']);
  expect(keys.textContent).toContain('Move');
  keyboard.unmount();
  touchOnlyDevice(true);
  const touch = holdingPad('Move');
  expect(touch.queryByTestId('direction-pad-keys')).toBeNull();
});

function padWithKeyHints(activeHeadings?: ReadonlySet<'right'>) {
  return render(() => (
    <DirectionPad
      labels={LABELS}
      disabled={false}
      size="xl"
      layout="arrows"
      keyHints={{ up: 'W', left: 'A', down: 'S', right: 'D' }}
      activeHeadings={activeHeadings}
      testId="pad"
      onDirection={() => undefined}
    />
  ));
}

test('colocated keyHints render inside each button only while a modifier key is held on keyboard devices, and activeHeadings drive data-pressed', () => {
  touchOnlyDevice(false);
  const desktop = padWithKeyHints(new Set(['right'] as const));
  const expected = [
    ['up', 'W'],
    ['left', 'A'],
    ['down', 'S'],
    ['right', 'D'],
  ] as const;

  for (const [heading, key] of expected) {
    const button = desktop.getByTestId(`pad-${heading}`);
    expect(button.querySelector('kbd')).toBeNull();
    expect(button.getAttribute('aria-keyshortcuts')).toContain(key);
  }

  fireEvent.keyDown(document.body, { key: 'Control', ctrlKey: true });
  for (const [heading, key] of expected) {
    const kbd = desktop.getByTestId(`pad-${heading}`).querySelector('kbd');
    expect(kbd?.getAttribute('data-key-hint')).toBe(key);
    expect(kbd?.getAttribute('aria-hidden')).toBe('true');
  }

  fireEvent.keyUp(document.body, { key: 'Control', ctrlKey: false });
  for (const [heading] of expected) {
    expect(
      desktop.getByTestId(`pad-${heading}`).querySelector('kbd')
    ).toBeNull();
  }

  expect(desktop.getByTestId('pad-right').getAttribute('data-pressed')).toBe(
    'true'
  );
  expect(desktop.getByTestId('pad-left').getAttribute('data-pressed')).toBe(
    'false'
  );
  desktop.unmount();

  touchOnlyDevice(true);
  const touch = padWithKeyHints();
  fireEvent.keyDown(document.body, { key: 'Control', ctrlKey: true });
  for (const [heading] of expected) {
    expect(touch.getByTestId(`pad-${heading}`).querySelector('kbd')).toBeNull();
  }
  fireEvent.keyUp(document.body, { key: 'Control', ctrlKey: false });
});
