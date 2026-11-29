import { expect, test } from 'bun:test';
import { auditTree, formatFailure } from '@pkgs/a11y-shared-ts/audit';
import { renderWithI18n as render } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import {
  WordTileBoard,
  type WordTileBoardCell,
} from '@pkgs/ui-root-client-ts/word-tile-board';
import WordTileBoardExample from '@pkgs/ui-root-client-ts/word-tile-board/word-tile-board.example';
import { fireEvent } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';

function example() {
  const { clock, timers } = createHarnessClock();
  return render(() => (
    <ClockProvider clock={clock} timers={timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <SurfaceStackProvider>
          <WordTileBoardExample />
        </SurfaceStackProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
}

// regression: board-coordinate-labels-obscure-cell-content
test('squares print their bonus, tiles their letter, and each state is in its label', () => {
  const view = example();
  const board = view.getByRole('group', { name: 'Example word board' });
  expect(board.querySelectorAll('[data-cell]')).toHaveLength(25);
  const start = view.getByRole('button', { name: 'A 1, c3' });
  expect(start.getAttribute('data-state')).toBe('committed');
  expect(
    view.getByRole('button', { name: 'T 1, d3' }).getAttribute('data-state')
  ).toBe('recent');
  const corner = view.getByRole('button', { name: '3W, a1, empty' });
  expect(corner.textContent).toBe('3W');
  const tile = corner.parentElement;
  expect(tile?.querySelector('[data-axis="row"]')?.textContent).toBe('1');
  expect(tile?.querySelector('[data-axis="column"]')?.textContent).toBe('a');
  expect(start.getAttribute('aria-disabled')).toBe('true');
});

test('a rack tile placed on a square becomes tentative there and an empty rack slot', () => {
  const view = example();
  const tile = view.getByRole('button', { name: 'S, 1 point' });
  fireEvent.click(tile);
  expect(
    view
      .getByRole('button', { name: 'S, 1 point' })
      .getAttribute('aria-pressed')
  ).toBe('true');
  fireEvent.click(view.getByRole('button', { name: 'e3, empty' }));
  const placed = view.getByRole('button', { name: 'S 1, e3, tentative' });
  expect(placed.getAttribute('data-state')).toBe('tentative');
  expect(tile.isConnected).toBe(true);
  expect(tile.getAttribute('data-placed')).toBe('true');
});

test('arrow keys move focus across squares', () => {
  const view = example();
  const first = view.getByRole('button', { name: 'A 1, c3' });
  first.focus();
  fireEvent.keyDown(first, { key: 'ArrowRight' });
  expect(document.activeElement?.getAttribute('data-cell')).toBe('d3');
});

test('the board and rack pass the accessibility audit', () => {
  const view = example();
  const failures = auditTree(view.container);
  expect(failures.map(formatFailure)).toEqual([]);
});

// regression: word-tiles-opponent-placement-motion
test('a received tile settles on the board while previously placed tiles stay still', () => {
  const [received, setReceived] = createSignal(false);
  const cells = () =>
    ['a1', 'b1'].map((id): WordTileBoardCell => {
      const filled = id === 'a1' || received();
      return {
        id,
        label: id,
        letter: filled ? 'A' : '',
        points: filled ? 1 : null,
        state: filled ? 'committed' : 'empty',
        square: null,
        enabled: false,
      };
    });
  const view = render(() => (
    <WordTileBoard
      testId="watch"
      label="Word board"
      columnLabels={['a', 'b']}
      rowLabels={['1']}
      cells={cells()}
      squareText={(square) => square}
    />
  ));
  expect(view.container.querySelector('[data-arrived]')).toBeNull();
  setReceived(true);
  flush();
  expect(view.getByTestId('watch-cell-b1').hasAttribute('data-arrived')).toBe(
    true
  );
  expect(view.getByTestId('watch-cell-a1').hasAttribute('data-arrived')).toBe(
    false
  );
  view.unmount();
});

test('the board reads its squares once per change, however a caller computes them', () => {
  let reads = 0;
  const [letter, setLetter] = createSignal('A');
  const cells = (shown: string): readonly WordTileBoardCell[] => {
    reads += 1;
    return Array.from({ length: 9 }, (_, at) => ({
      id: `c${String(at)}`,
      label: `square ${String(at)}`,
      state: at === 4 ? ('committed' as const) : ('empty' as const),
      letter: at === 4 ? shown : '',
      points: at === 4 ? 1 : null,
      square: null,
      enabled: true,
    }));
  };
  const view = render(() => (
    <WordTileBoard
      label="Counted board"
      testId="counted"
      columnLabels={['a', 'b', 'c']}
      rowLabels={['1', '2', '3']}
      cells={cells(letter())}
      squareText={(square) => square}
    />
  ));
  expect(reads).toBe(1);
  setLetter('B');
  flush();
  expect([reads, view.getByTestId('counted-cell-c4').textContent]).toEqual([
    2,
    'B 1',
  ]);
});

// regression: word-tiles-native-scrollbar-clips-squares
test('a 390px board centers the selected tile in the space between classic scrollbars', () => {
  const view = example();
  const viewport = view.getByRole('region', { name: 'Scrollable word board' });
  Object.defineProperties(viewport, {
    offsetWidth: { value: 359 },
    clientWidth: { value: 344 },
    offsetHeight: { value: 314 },
    clientHeight: { value: 299 },
  });
  fireEvent.click(view.getByRole('button', { name: 'Enlarge board' }));
  expect(viewport.style.getPropertyValue('--word-tile-gutter-x')).toBe('15px');
  expect(viewport.style.getPropertyValue('--word-tile-gutter-y')).toBe('15px');
});

// regression: word-tiles-enlarged-context-loss
test('enlargement retains all squares in an overview and announces the chosen mode', () => {
  const view = example();
  const enlarge = view.getByRole('button', { name: 'Enlarge board' });
  fireEvent.click(enlarge);
  expect(
    view
      .getByRole('button', { name: 'Enlarge board' })
      .getAttribute('aria-pressed')
  ).toBe('true');
  const overview = view.getByRole('img', {
    name: 'Whole board overview; outline shows the enlarged area',
  });
  expect(overview.querySelectorAll('[data-state]')).toHaveLength(25);
  const indicator = overview.querySelector('[data-viewport-indicator]');
  expect(indicator).not.toBeNull();
  const viewport = view.getByRole('region', { name: 'Scrollable word board' });
  // regression: word-tiles-enlarged-coordinate-axes
  // The 800px square area and its visible 320×260 part exclude 24px axes.
  Object.defineProperties(viewport, {
    scrollWidth: { value: 824 },
    scrollHeight: { value: 824 },
    clientWidth: { value: 344 },
    clientHeight: { value: 284 },
    scrollLeft: { value: 240 },
    scrollTop: { value: 320 },
  });
  const row = viewport.querySelector<HTMLElement>('[data-axis="row"]');
  const column = viewport.querySelector<HTMLElement>('[data-axis="column"]');
  if (row === null || column === null)
    throw new Error('The enlarged board is missing its coordinate headers');
  row.getBoundingClientRect = () => new DOMRect(0, 0, 24, 44);
  column.getBoundingClientRect = () => new DOMRect(0, 0, 44, 24);
  fireEvent.scroll(viewport);
  expect(indicator?.getAttribute('x')).toBe('1.5');
  expect(indicator?.getAttribute('y')).toBe('2');
  expect(indicator?.getAttribute('width')).toBe('2');
  expect(indicator?.getAttribute('height')).toBe('1.625');
  fireEvent.click(view.getByRole('button', { name: 'Fit board' }));
  expect(view.queryByRole('img')).toBeNull();
  expect(
    view
      .getByRole('button', { name: 'Enlarge board' })
      .getAttribute('aria-pressed')
  ).toBe('false');
});

// regression: word-tiles-overview-unreadable-context
// regression: word-tiles-map-stale-harness-name
test('board map locates a committed intersection without placing the selected rack tile', () => {
  const view = example();
  fireEvent.click(view.getByRole('button', { name: 'S, 1 point' }));
  fireEvent.click(view.getByRole('button', { name: 'Enlarge board' }));
  const find = view.getByRole('button', { name: 'Find a square' });
  expect(find.textContent).toBe('Find a square');
  fireEvent.click(find);
  const locator = view.getByRole('group', { name: 'Whole board locator' });
  const cell = locator.querySelector<HTMLButtonElement>('[data-cell="c3"]');
  expect(cell?.getAttribute('aria-disabled')).toBe('false');
  expect(cell?.textContent).toContain('A');
  if (!cell) throw new Error('Missing locator intersection');
  fireEvent.click(cell);
  expect(view.queryByRole('dialog')).toBeNull();
  const original = view.getByRole('button', { name: 'A 1, c3' });
  expect(document.activeElement).toBe(original);
  expect(view.getByTestId('example-rack-0').getAttribute('data-placed')).toBe(
    'false'
  );
});

// regression: compact-word-tile-values-unavailable
test('square details show the center value, inspect committed tiles, and preserve editable taps', () => {
  const actions: string[] = [];
  const letters = ['Q', '', '', '', 'A', '', '', '', ''];
  const [cells, setCells] = createSignal<readonly WordTileBoardCell[]>(
    letters.map((letter, index) => ({
      id: `cell-${index}`,
      letter,
      points: letter === '' ? null : index === 0 ? 10 : 0,
      square: null,
      state: letter === '' ? 'empty' : 'committed',
      label:
        index === 0
          ? 'Q 10, a1, committed'
          : index === 4
            ? 'A 0, b2, blank played as A'
            : `square ${index}, empty`,
      enabled: letter === '',
    }))
  );
  const time = createHarnessClock();
  const view = render(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <WordTileBoard
          label="Inspected board"
          testId="inspected-board"
          columnLabels={['a', 'b', 'c']}
          rowLabels={['1', '2', '3']}
          cells={cells()}
          squareText={(square) => square}
          onActivate={(id) => actions.push(id)}
        />
      </ThemeProvider>
    </ClockProvider>
  ));
  const details = view.getByTestId('inspected-board-square-details');
  expect(details.textContent).toBe('A 0, b2, blank played as A');
  const committed = view.getByRole('button', { name: 'Q 10, a1, committed' });
  fireEvent.click(committed);
  expect(details.textContent).toBe('Q 10, a1, committed');
  expect(actions).toEqual([]);
  committed.focus();
  fireEvent.keyDown(committed, { key: 'ArrowRight' });
  expect(details.textContent).toBe('square 1, empty');
  expect(actions).toEqual([]);
  fireEvent.click(view.getByTestId('inspected-board-cell-cell-1'));
  expect(actions).toEqual(['cell-1']);
  setCells((previous) =>
    previous.map((cell, index) =>
      index === 1
        ? {
            ...cell,
            letter: 'Z',
            points: 10,
            state: 'tentative',
            label: 'Z 10, b1, your tentative tile',
          }
        : cell
    )
  );
  flush();
  expect(details.textContent).toBe('Z 10, b1, your tentative tile');
  expect(actions).toEqual(['cell-1']);
});

// regression: word-tile-overview-rebuilds-squares
test('a placement updates the changed square in place instead of rebuilding the board and overview', () => {
  const [letter, setLetter] = createSignal('');
  // A fresh object for every square on every change, as a caller computes them.
  const cells = (shown: string): readonly WordTileBoardCell[] =>
    Array.from({ length: 9 }, (_, at) => ({
      id: `c${String(at)}`,
      label: `square ${String(at)}`,
      state:
        at === 4 && shown !== '' ? ('tentative' as const) : ('empty' as const),
      letter: at === 4 ? shown : '',
      points: at === 4 && shown !== '' ? 1 : null,
      square: null,
      enabled: true,
    }));
  const time = createHarnessClock();
  const view = render(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <WordTileBoard
          label="Stable board"
          testId="stable"
          columnLabels={['a', 'b', 'c']}
          rowLabels={['1', '2', '3']}
          cells={cells(letter())}
          squareText={(square) => square}
        />
      </ThemeProvider>
    </ClockProvider>
  ));
  fireEvent.click(view.getByRole('button', { name: 'Enlarge board' }));
  const overview = () =>
    Array.from(
      view
        .getByRole('img', {
          name: 'Whole board overview; outline shows the enlarged area',
        })
        .querySelectorAll('[data-state]')
    );
  const squaresBefore = overview();
  const untouched = view.getByTestId('stable-cell-c0');
  let labelWrites = 0;
  const setAttribute = untouched.setAttribute.bind(untouched);
  untouched.setAttribute = (name: string, value: string) => {
    labelWrites += 1;
    setAttribute(name, value);
  };
  setLetter('S');
  flush();
  const squaresAfter = overview();
  expect(squaresAfter).toHaveLength(9);
  expect(squaresAfter.every((square, at) => square === squaresBefore[at])).toBe(
    true
  );
  expect(squaresAfter[4]?.getAttribute('data-state')).toBe('tentative');
  expect(view.getByTestId('stable-cell-c4').getAttribute('data-state')).toBe(
    'tentative'
  );
  expect(labelWrites).toBe(0);
});
