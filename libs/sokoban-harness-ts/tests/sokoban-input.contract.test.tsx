import { expect, test } from 'bun:test';
import { SokobanEditor } from '@libs/sokoban-client-ts/sokoban-editor';
import { SokobanPlayerView as SokobanPlayer } from '@libs/sokoban-client-ts/sokoban-player';
import {
  DENSE_MAXIMUM_BOARD,
  MAXIMUM_BOARD,
  TWO_CRATES,
} from '@libs/sokoban-client-ts/sokoban-player.example';
import { decodeSokobanBoard } from '@libs/sokoban-shared-ts/sokoban-definition';
import { sokobanPuzzleContent } from '@libs/sokoban-shared-ts/sokoban-puzzle-content';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { fireEvent, screen } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { createSignal, flush } from 'solid-js';

const CORRIDOR = JSON.stringify({ format: 1, rows: ['#@$ .'] });

function render(ui: () => JSX.Element, width = 390) {
  const time = createHarnessClock();
  return renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={{ width, height: 844 }}>{ui()}</ThemeProvider>
    </ClockProvider>
  ));
}

function player(width = 390, definition = CORRIDOR) {
  const rules = sokobanPuzzleContent.rules;
  const start = rules.initial(definition);
  if (!start.accepted) throw new Error('corridor refused');
  const [state, setState] = createSignal(start.state);
  const [disabled, setDisabled] = createSignal(false);
  const actions: string[] = [];
  const view = render(
    () => (
      <SokobanPlayer
        onReturnToLibrary={() => {
          throw new Error('Unexpected navigation');
        }}
        definition={definition}
        state={state()}
        disabled={disabled()}
        onAction={(action) => {
          const change = rules.apply(definition, state(), action);
          if (!change.accepted)
            throw new Error('the player sent a refused move');
          actions.push(action);
          setState(change.state);
        }}
      />
    ),
    width
  );
  return {
    view,
    actions,
    setDisabled,
    board: view.getByTestId('sokoban-board'),
  };
}

// regression: sokoban-keyboard-needs-click
test('the first arrow key moves when the player opens', () => {
  const { actions, board } = player();
  flush();
  expect(board.ownerDocument.activeElement).toBe(board);
  fireEvent.keyDown(board, { key: 'ArrowRight' });
  expect(actions).toEqual(['r']);
});

test('arrow keys, W A S D and the buttons send only moves the rules accept', () => {
  const { view, actions, board } = player();
  fireEvent.keyDown(board, { key: 'ArrowLeft' });
  flush();
  expect(actions).toEqual([]);
  expect(screen.getByTestId('sokoban-refusal').getAttribute('data-code')).toBe(
    'blocked'
  );
  fireEvent.keyDown(board, { key: 'ArrowRight' });
  fireEvent.keyDown(board, { key: 'd' });
  fireEvent.click(view.getByTestId('sokoban-move-up'));
  expect(actions).toEqual(['r', 'r']);
  expect(screen.queryByTestId('sokoban-refusal')).not.toBeNull();
  expect(view.getByTestId('sokoban-counts').getAttribute('data-pushes')).toBe(
    '2'
  );
});

test('a held arrow cannot leave extra steps behind a save', () => {
  const { actions, board, setDisabled } = player();
  setDisabled(true);
  flush();
  fireEvent.keyDown(board, { key: 'ArrowRight' });
  for (let i = 0; i < 6; i++)
    fireEvent.keyDown(board, { key: 'ArrowRight', repeat: true });
  fireEvent.keyUp(board, { key: 'ArrowRight' });
  setDisabled(false);
  flush();
  expect(actions).toEqual(['r']);
  expect(screen.queryByTestId('sokoban-saving')).toBeNull();
});

test('moves pressed while one is being kept are sent in order once it lands', () => {
  const { actions, board, setDisabled } = player();
  setDisabled(true);
  flush();
  fireEvent.keyDown(board, { key: 'ArrowRight' });
  fireEvent.keyDown(board, { key: 'ArrowRight' });
  expect(actions).toEqual([]);
  setDisabled(false);
  flush();
  expect(actions).toEqual(['r', 'r']);
});

// regression: sokoban-wide-touch-screen-hides-steering
test('a wide touch screen retains the named movement pad', () => {
  const { view, actions } = player(1440);
  fireEvent.click(view.getByRole('button', { name: 'Move right' }));
  expect(actions).toEqual(['r']);
  expect(view.getByTestId('sokoban-move').getAttribute('data-layout')).toBe(
    'arrows'
  );
});

// regression: sokoban-save-queue-silently-drops-fifth-direction
test('the fifth queued direction reports the limit without promising it was saved', () => {
  const { view, board, setDisabled } = player();
  setDisabled(true);
  flush();
  for (const key of [
    'ArrowRight',
    'ArrowRight',
    'ArrowLeft',
    'ArrowLeft',
    'ArrowRight',
  ])
    fireEvent.keyDown(board, { key });
  expect(screen.getByTestId('sokoban-saving').textContent).toContain(
    'Not added: four moves waiting.'
  );
  setDisabled(false);
  flush();
  expect(screen.queryByTestId('sokoban-saving')).toBeNull();
  expect(view.getByTestId('sokoban-counts').getAttribute('data-moves')).toBe(
    '4'
  );
});

test('a tap beside the worker steps toward it and any other tap does nothing', () => {
  const { actions, board } = player();
  board.getBoundingClientRect = () => new DOMRect(0, 0, 500, 100);
  const tap = (x: number) => {
    fireEvent.pointerDown(board, { clientX: x, clientY: 50 });
    fireEvent.pointerUp(board, { clientX: x, clientY: 50 });
  };
  tap(450);
  expect(actions).toEqual([]);
  tap(250);
  expect(actions).toEqual(['r']);
});

test('the editor paints with its tools, refuses misplaced pieces and lists corrections', () => {
  const [definition, setDefinition] = createSignal(CORRIDOR);
  const view = render(() => (
    <SokobanEditor
      definition={definition()}
      disabled={false}
      onChange={setDefinition}
    />
  ));
  fireEvent.click(view.getByTestId('sokoban-tool-worker'));
  fireEvent.click(view.getByTestId('sokoban-square-A1'));
  expect(definition()).toBe(CORRIDOR);
  expect(
    view.getByTestId('sokoban-edit-refusal').getAttribute('data-code')
  ).toBe('not_standable');
  fireEvent.click(view.getByTestId('sokoban-tool-erase'));
  fireEvent.click(view.getByTestId('sokoban-square-B1'));
  const board = decodeSokobanBoard(definition());
  expect(board.valid && board.value.worker).toBeNull();
  expect(view.queryByTestId('sokoban-correction-needs_worker')).not.toBeNull();
  expect(view.queryByLabelText('Columns')).toBeNull();
  fireEvent.click(view.getByTestId('sokoban-size-toggle'));
  fireEvent.input(view.getByLabelText('Columns'), { target: { value: '3' } });
  fireEvent.click(view.getByTestId('sokoban-resize'));
  expect(view.getByTestId('sokoban-removed').getAttribute('data-removed')).toBe(
    'goal E1'
  );
});

// regression: sokoban-editor-tools-as-buttons
test('the editor offers its tools as one group, with the chosen tool marked', () => {
  const view = render(() => (
    <SokobanEditor
      definition={CORRIDOR}
      disabled={false}
      onChange={() => undefined}
    />
  ));
  const group = view.getByRole('radiogroup', { name: 'Tool' });
  const chips = group.querySelectorAll('[role="radio"]');
  expect(chips).toHaveLength(8);
  // regression: sokoban-editor-tools-text-only
  const swatch = (tool: string): Element | null =>
    view
      .getByTestId(`sokoban-tool-${tool}`)
      .querySelector('[data-board-theme="sokoban"] [data-tone]');
  expect(
    ['wall', 'floor', 'goal', 'outside', 'worker', 'crate'].map((tool) => [
      swatch(tool)?.getAttribute('data-tone'),
      swatch(tool)?.getAttribute('data-identity') ?? null,
    ])
  ).toEqual([
    ['occupied', null],
    ['open', null],
    ['open', 'four'],
    ['quiet', null],
    ['open', 'three'],
    ['open', 'one'],
  ]);
  expect(view.getByTestId('sokoban-tool-crate').textContent).toContain('Crate');
  const wall = view.getByTestId('sokoban-tool-wall');
  const crate = view.getByTestId('sokoban-tool-crate');
  expect(group.contains(crate)).toBe(true);
  fireEvent.click(crate);
  expect(crate.getAttribute('aria-checked')).toBe('true');
  expect(wall.getAttribute('aria-checked')).toBe('false');
});

function precedes(a: Element, b: Element): boolean {
  return (
    (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
  );
}

// regression: sokoban-editor-size-below-fold
test('the editor puts the tools above the board, the size beside it, pieces as tokens', () => {
  const view = render(() => (
    <SokobanEditor
      definition={JSON.stringify({ format: 1, rows: ['#@$.*'] })}
      disabled={false}
      onChange={() => undefined}
    />
  ));
  const size = view.getByTestId('sokoban-size');
  const tools = view.getByTestId('sokoban-tools');
  const board = view.getByTestId('sokoban-editor-board');
  expect(precedes(tools, board)).toBe(true);
  const said =
    view.queryByTestId('sokoban-ready') ??
    view.getByTestId('sokoban-corrections');
  expect(precedes(size, said)).toBe(true);
  const notes = size.closest('[data-component="EditorWorkbench"] > div > div');
  expect(notes?.contains(said)).toBe(true);
  expect(notes?.contains(board)).toBe(false);
  expect(notes?.contains(tools)).toBe(false);
  const identity = (square: string): string | null =>
    view.getByTestId(`sokoban-square-${square}`).getAttribute('data-identity');
  expect(
    ['A1', 'B1', 'C1', 'D1', 'E1'].map((square) => identity(square))
  ).toEqual([null, 'three', 'one', 'four', 'two']);
});

// regression: sokoban-editor-board-below-config
// regression: sokoban-editor-phone-size-over-board
test('on a phone the board follows its tools, then the size a closed row, the notes after it', () => {
  const view = render(() => (
    <SokobanEditor
      definition={CORRIDOR}
      disabled={false}
      onChange={() => undefined}
    />
  ));
  const toggle = view.getByTestId('sokoban-size-toggle');
  expect(toggle.getAttribute('aria-expanded')).toBe('false');
  expect(toggle.textContent).toBe('Board size · 5 × 1');
  const board = view.getByTestId('sokoban-editor-board');
  expect(precedes(view.getByTestId('sokoban-tools'), board)).toBe(true);
  expect(precedes(board, view.getByTestId('sokoban-size'))).toBe(true);
  const said =
    view.queryByTestId('sokoban-ready') ??
    view.getByTestId('sokoban-corrections');
  expect(precedes(board, said)).toBe(true);
});

// regression: sokoban-direction-text-row
// regression: sokoban-phone-puzzle-too-tall
test('the moves are a large spatial pad of named icon buttons', () => {
  const { view, actions } = player();
  const pad = view.getByTestId('sokoban-move');
  expect(pad.getAttribute('data-component')).toBe('DirectionPad');
  expect(pad.getAttribute('data-size')).toBe('xl');
  for (const [heading, name] of [
    ['up', 'Move up'],
    ['left', 'Move left'],
    ['right', 'Move right'],
    ['down', 'Move down'],
  ] as const) {
    const button = view.getByTestId(`sokoban-move-${heading}`);
    expect(pad.contains(button)).toBe(true);
    expect(button.getAttribute('aria-label')).toBe(name);
    expect(button.textContent).toBe('');
  }
  fireEvent.click(view.getByTestId('sokoban-move-right'));
  expect(actions).toEqual(['r']);
});

// regression: sokoban-maximum-board-pieces-too-small
test('a maximum board has a close view that follows the worker and maps taps to the full board', () => {
  const { view, board, actions } = player(320, MAXIMUM_BOARD);
  expect(board.querySelectorAll('[role="img"]')).toHaveLength(400);
  fireEvent.click(view.getByRole('button', { name: 'Look closer' }));
  expect(board.querySelectorAll('[role="img"]')).toHaveLength(36);
  for (let move = 0; move < 5; move++)
    fireEvent.keyDown(board, { key: 'ArrowRight' });
  expect(view.getByRole('img', { name: 'G2: floor, worker' })).toBeTruthy();
  board.getBoundingClientRect = () => new DOMRect(0, 0, 288, 288);
  fireEvent.pointerDown(board, { clientX: 264, clientY: 72 });
  fireEvent.pointerUp(board, { clientX: 264, clientY: 72 });
  expect(actions).toEqual(['r', 'r', 'r', 'r', 'r', 'r']);
  expect(view.getByRole('img', { name: 'H2: floor, worker' })).toBeTruthy();
  fireEvent.click(view.getByRole('button', { name: 'Show whole board' }));
  expect(board.querySelectorAll('[role="img"]')).toHaveLength(400);
  expect(view.getByTestId('sokoban-counts').getAttribute('data-moves')).toBe(
    '6'
  );
});

// regression: sokoban-close-view-sticks-on-smaller-board
test('changing from a close maximum board to a small board restores every square', () => {
  const [definition, setDefinition] = createSignal(MAXIMUM_BOARD);
  const state = () => {
    const initial = sokobanPuzzleContent.rules.initial(definition());
    if (!initial.accepted) throw new Error('Fixture board refused');
    return initial.state;
  };
  const view = render(() => (
    <SokobanPlayer
      definition={definition()}
      state={state()}
      disabled={false}
      onAction={() => undefined}
      onReturnToLibrary={() => undefined}
    />
  ));
  fireEvent.click(view.getByRole('button', { name: 'Look closer' }));
  expect(
    view.getByTestId('sokoban-board').querySelectorAll('[role="img"]')
  ).toHaveLength(36);
  setDefinition(TWO_CRATES);
  flush();
  expect(
    view.getByTestId('sokoban-board').querySelectorAll('[role="img"]')
  ).toHaveLength(42);
  expect(view.getByTestId('sokoban-board').getAttribute('aria-label')).toBe(
    'Sokoban board'
  );
  expect(view.queryByRole('button', { name: 'Show whole board' })).toBeNull();
});

// regression: sokoban-feedback-moves-controls
test('a blocked move is explained on the board', () => {
  const { board } = player();
  fireEvent.keyDown(board, { key: 'ArrowLeft' });
  flush();
  const refusal = screen.getByTestId('sokoban-refusal');
  expect(board.contains(refusal)).toBe(true);
  expect(refusal.textContent).toBe("The worker's way is blocked.");
});

// regression: sokoban-close-view-hides-crates-silently
test('the close view says how many crates and open goals are out of view', () => {
  const start = sokobanPuzzleContent.rules.initial(DENSE_MAXIMUM_BOARD);
  if (!start.accepted) throw new Error('Fixture board refused');
  const view = render(() => (
    <SokobanPlayer
      definition={DENSE_MAXIMUM_BOARD}
      state={start.state}
      disabled={false}
      onAction={() => undefined}
      onReturnToLibrary={() => undefined}
    />
  ));
  fireEvent.click(view.getByRole('button', { name: 'Look closer' }));
  const outside = view.getByTestId('sokoban-outside-view');
  expect(outside.getAttribute('data-crates')).toBe('34');
  expect(outside.getAttribute('data-goals')).toBe('34');
  expect(outside.textContent).toBe('Out of view: 34 crates · 34 open goals');
});

// regression: sokoban-close-view-caption-announces-every-move
test('the close view chip is read on demand, not announced on every move', () => {
  const start = sokobanPuzzleContent.rules.initial(DENSE_MAXIMUM_BOARD);
  if (!start.accepted) throw new Error('Fixture board refused');
  const view = render(() => (
    <SokobanPlayer
      definition={DENSE_MAXIMUM_BOARD}
      state={start.state}
      disabled={false}
      onAction={() => undefined}
      onReturnToLibrary={() => undefined}
    />
  ));
  fireEvent.click(view.getByRole('button', { name: 'Look closer' }));
  const caption = view.getByTestId('sokoban-outside-view');
  expect(caption.getAttribute('role')).toBeNull();
  expect(caption.closest('[aria-live]')).toBeNull();
});

test('the player shows no counts, hints or solved text, only the board and its pad', () => {
  const { view, board } = player();
  const words = (): string => view.container.textContent ?? '';
  expect(words()).not.toMatch(
    /Moves \d|Pushes \d|Swipe, tap|arrow keys, W A S D|Solved:|Saving your move/
  );
  fireEvent.keyDown(board, { key: 'ArrowRight' });
  fireEvent.keyDown(board, { key: 'ArrowRight' });
  expect(words()).not.toMatch(
    /Moves \d|Pushes \d|Swipe, tap|arrow keys, W A S D|Solved:|Saving your move/
  );
  expect(view.queryByRole('button', { name: 'More puzzles' })).toBeNull();
});

test('a large board keeps its view switch and chip under the board, never over it', () => {
  const { view, board } = player(390, MAXIMUM_BOARD);
  const controls = view
    .getByTestId('sokoban-playfield')
    .querySelector('[data-playfield-slot="controls"]');
  const switchButton = view.getByRole('button', { name: 'Look closer' });
  expect(board.contains(switchButton)).toBe(false);
  expect(controls?.contains(switchButton)).toBe(true);
  fireEvent.click(switchButton);
  const chip = view.getByTestId('sokoban-outside-view');
  expect(board.contains(chip)).toBe(false);
  expect(controls?.contains(chip)).toBe(true);
  fireEvent.click(view.getByRole('button', { name: 'Show whole board' }));
  expect(view.queryByTestId('sokoban-outside-view')).toBeNull();
});

// regression: sokoban-saving-message-shifts-layout
test('a move being saved changes no text and no element on the screen', () => {
  const { view, board, setDisabled } = player();
  const before = view.container.innerHTML;
  setDisabled(true);
  flush();
  expect(view.container.innerHTML).toBe(before);
  fireEvent.keyDown(board, { key: 'ArrowRight' });
  setDisabled(false);
  flush();
  expect(view.container.textContent).not.toMatch(/Saving/);
});

// regression: sokoban-delivery-remounts-crate
test('a crate keeps its drawing when it lands on a goal', () => {
  const { view, board } = player();
  const crate = (): Element | null =>
    view.container.querySelector('[data-piece="crate-0"] svg');
  const before = crate();
  expect(before).not.toBeNull();
  fireEvent.keyDown(board, { key: 'ArrowRight' });
  fireEvent.keyDown(board, { key: 'ArrowRight' });
  expect(
    view.container
      .querySelector('[data-piece="crate-0"]')
      ?.getAttribute('data-tone')
  ).toBe('settled');
  expect(crate()).toBe(before);
});
