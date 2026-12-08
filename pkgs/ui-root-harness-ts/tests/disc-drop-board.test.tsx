import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { auditTree, formatFailure } from '@pkgs/a11y-shared-ts/audit';
import { renderWithI18n as render } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { DiscDropBoard } from '@pkgs/game-board-ui-client-ts/disc-drop-board';
import GameArenaExample from '@pkgs/game-board-ui-client-ts/disc-drop-board/game-arena.example';
import { GameBoardStage } from '@pkgs/game-ui-client-ts/game-board-stage';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { COLOR_PALETTES } from '@pkgs/ui-root-shared-ts/color-palette';
import { contrastRatio, parseColor } from '@pkgs/ui-root-shared-ts/contrast';
import { fireEvent } from '@solidjs/testing-library';
import type { JSX } from '@solidjs/web';
import { createSignal, flush, Show } from 'solid-js';

function requiredAttribute(element: Element, name: string): string {
  const value = element.getAttribute(name);
  if (value === null) throw new Error(`Missing ${name}`);
  return value;
}
function readCells(element: Element): number[] {
  const parsed: unknown = JSON.parse(requiredAttribute(element, 'data-cells'));
  if (!Array.isArray(parsed) || !parsed.every(isNumber))
    throw new Error('data-cells is not a list of numbers');
  return parsed;
}
function isNumber(value: unknown): value is number {
  return typeof value === 'number';
}
function example() {
  const { clock, timers } = createHarnessClock();
  const [interactive, setInteractive] = createSignal(true);
  const view = render(() => (
    <ClockProvider clock={clock} timers={timers}>
      <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
        <GameArenaExample boardInteractive={interactive()} />
      </ThemeProvider>
    </ClockProvider>
  ));
  return { ...view, setInteractive };
}
test('column controls expose occupancy, preserve gravity, and keep full columns inert', () => {
  const view = example();
  const board = view.getByRole('group', { name: 'Drop board' });
  expect(board.querySelectorAll('[data-cell]')).toHaveLength(12);
  expect(
    board.querySelector('[data-cell="0"]')?.getAttribute('data-testid')
  ).toBe(`${board.getAttribute('data-testid')}-cell-0`);
  const full = view.getByRole('button', { name: 'Column 1, 3 discs, full' });
  expect(full.getAttribute('aria-disabled')).toBe('true');
  expect(
    document.getElementById(requiredAttribute(full, 'aria-describedby'))
      ?.textContent
  ).toContain('Column 1, row 2: Diamond');
  fireEvent.click(full);
  expect(JSON.parse(requiredAttribute(board, 'data-cells'))).toEqual([
    1, 0, 0, 0, 2, 0, 0, 0, 1, 0, 0, 0,
  ]);
  fireEvent.click(view.getByRole('button', { name: 'Column 2, 0 discs' }));
  expect(readCells(board)[1]).toBe(1);
  fireEvent.click(view.getByRole('button', { name: 'Column 2, 1 discs' }));
  expect(readCells(board)[5]).toBe(2);
  view.unmount();
});
test('focus and pointer previews identify the landing cell; navigation wraps and read-only controls refuse actions', () => {
  const view = example();
  const board = view.getByRole('group', { name: 'Drop board' });
  const second = view.getByRole('button', { name: 'Column 2, 0 discs' });
  fireEvent.focus(second);
  expect(board.getAttribute('data-preview-cell')).toBe('1');
  fireEvent.keyDown(second, { key: 'End' });
  expect(document.activeElement).toBe(
    view.getByRole('button', { name: 'Column 4, 0 discs' })
  );
  fireEvent.keyDown(view.getByRole('button', { name: 'Column 4, 0 discs' }), {
    key: 'ArrowRight',
  });
  expect(document.activeElement).toBe(
    view.getByRole('button', { name: 'Column 1, 3 discs, full' })
  );
  fireEvent.pointerEnter(second);
  expect(board.getAttribute('data-preview-cell')).toBe('1');
  view.setInteractive(false);
  flush();
  expect(second.getAttribute('aria-disabled')).toBe('true');
  expect(board.getAttribute('data-preview-cell')).toBe('-1');
  fireEvent.click(second);
  expect(readCells(board)[1]).toBe(0);
  view.unmount();
});

test("a column control's own text says nothing its name leaves out", () => {
  // regression: disc-drop-board-label-not-in-name
  const view = example();
  const board = view.getByRole('group', { name: 'Drop board' });
  expect(
    auditTree(board)
      .map(formatFailure)
      .filter((failure) => failure.startsWith('2ee8b8'))
  ).toEqual([]);
  view.unmount();
});

// regression: connect-four-columns-say-nothing
test('the board says what to do and marks where the disc would land', () => {
  const view = example();
  const board = view.getByRole('group', { name: 'Drop board' });
  const prompt = document.getElementById(
    requiredAttribute(board, 'aria-describedby')
  );
  expect(prompt?.textContent).toBe('Choose a column');
  const marker = (column: HTMLElement) =>
    column.querySelector('[data-disc][aria-hidden="true"]');
  const second = view.getByRole('button', { name: 'Column 2, 0 discs' });
  expect(board.querySelector('svg')).toBeNull();
  expect(marker(second)).toHaveAttribute('data-disc', '0');
  fireEvent.focus(second);
  expect(marker(second)).toHaveAttribute('data-disc', '1');
  const landing = board.querySelector('[data-cell="1"]');
  expect(landing).toHaveAttribute('data-preview-disc', '1');
  // regression: connect-four-preview-looks-placed
  expect(landing?.textContent).toBe('');
  expect(board.querySelector('[data-cell="0"]')?.textContent).toBe('●');
  view.setInteractive(false);
  flush();
  expect(board.hasAttribute('aria-describedby')).toBe(false);
  expect(board.querySelector('[data-testid$="-prompt"]')).not.toBeNull();
  view.unmount();
});

// regression: connect-four-target-column-faint
test('the column pointed at is tinted, and only its landing cell holds the disc', () => {
  const view = example();
  const board = view.getByRole('group', { name: 'Drop board' });
  const second = view.getByRole('button', { name: 'Column 2, 0 discs' });
  const third = view.getByRole('button', { name: 'Column 3, 0 discs' });
  const previews = () => board.querySelectorAll('[data-preview="true"]');
  expect(second).toHaveAttribute('data-previewed', 'false');
  expect(previews()).toHaveLength(0);
  fireEvent.pointerEnter(second);
  expect(second).toHaveAttribute('data-previewed', 'true');
  expect(previews()).toHaveLength(1);
  expect(second.contains(previews()[0] ?? null)).toBe(true);
  expect(second.querySelector('[aria-hidden="true"] [data-disc]')).toBeNull();
  expect(third).toHaveAttribute('data-previewed', 'false');
  fireEvent.pointerLeave(second);
  expect(second).toHaveAttribute('data-previewed', 'false');
  expect(previews()).toHaveLength(0);
  view.unmount();
});

function bareBoard(options: {
  readonly prompt?: string | undefined;
  readonly preview?: boolean | undefined;
  readonly winning?: readonly number[] | undefined;
  readonly previewPrompt?: ((column: number) => string) | undefined;
}) {
  const board = (): JSX.Element => (
    <DiscDropBoard
      cells={[1, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0]}
      columns={4}
      rows={3}
      active={1}
      winning={options.winning ?? []}
      interactive={options.prompt !== undefined && options.prompt !== ''}
      label="Drop board"
      prompt={options.prompt}
      previewPrompt={options.previewPrompt}
      testId="bare-board"
      columnTestId={(column) => `bare-column-${column + 1}`}
      cellLabel={(column, row) => `Column ${column + 1}, row ${row + 1}`}
      columnLabel={(column) => `Column ${column + 1}`}
      onDrop={() => undefined}
    />
  );
  return render(() => (
    <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
      <Show when={options.preview === true} fallback={board()}>
        <GameBoardStage preview previewLabel="Board preview">
          {board()}
        </GameBoardStage>
      </Show>
    </ThemeProvider>
  ));
}

function columnNumbers(root: ParentNode): readonly string[] {
  return [...root.querySelectorAll('button[data-column]')].map(
    (column) =>
      column.querySelector('[data-disc][aria-hidden="true"]')?.textContent ?? ''
  );
}

// regression: connect-four-columns-unnumbered
test('every column is headed by its number, as the record writes its moves', () => {
  const view = bareBoard({ prompt: 'Choose a column' });
  expect(columnNumbers(view.container)).toEqual(['1', '2', '3', '4']);
  view.unmount();
});

// regression: setup-preview-reserves-turn-rows
test('a board nobody is to move on, or a setup preview, reserves no turn rows', () => {
  const over = bareBoard({});
  expect(over.queryByTestId('bare-board-prompt')).toBeNull();
  expect(columnNumbers(over.container)).toEqual(['1', '2', '3', '4']);
  expect(
    over
      .getByTestId('bare-column-1')
      .querySelectorAll(':scope > [aria-hidden="true"] > span')
  ).toHaveLength(1);
  over.unmount();
  const waiting = bareBoard({ prompt: '' });
  expect(waiting.getByTestId('bare-board-prompt').textContent).toBe('\u00a0');
  waiting.unmount();
  const preview = bareBoard({ prompt: '', preview: true });
  expect(preview.queryByTestId('bare-board-prompt')).toBeNull();
  expect(
    preview.container.querySelector(
      'button[data-column] > [aria-hidden="true"]'
    )
  ).toBeNull();
  expect(preview.getByText('Board preview')).toBeTruthy();
  preview.unmount();
});

test('once four connect, the board says it is won and marks the winning discs', () => {
  const playing = bareBoard({ prompt: 'Choose a column' });
  expect(playing.getByTestId('bare-board')).toHaveAttribute(
    'data-won',
    'false'
  );
  playing.unmount();
  const won = bareBoard({ winning: [0, 4] });
  expect(won.getByTestId('bare-board')).toHaveAttribute('data-won', 'true');
  expect(won.getByTestId('bare-board-cell-0')).toHaveAttribute(
    'data-winning',
    'true'
  );
  expect(won.getByTestId('bare-board-cell-1')).toHaveAttribute(
    'data-winning',
    'false'
  );
  won.unmount();
});

test('while a column would take the disc, the prompt names it', () => {
  const view = bareBoard({
    prompt: 'Choose a column',
    previewPrompt: (column) => `Drop in column ${column + 1}`,
  });
  const prompt = view.getByTestId('bare-board-prompt');
  const second = view.getByRole('button', { name: 'Column 2' });
  expect(prompt.textContent).toBe('Choose a column');
  fireEvent.pointerEnter(second);
  expect(prompt.textContent).toBe('Drop in column 2');
  fireEvent.pointerLeave(second);
  expect(prompt.textContent).toBe('Choose a column');
  view.unmount();
});

function boardRule(selector: string): string {
  const css = readFileSync(
    join(
      import.meta.dirname,
      '../../game-board-ui-client-ts/src/disc-drop-board/disc-drop-board.module.css'
    ),
    'utf8'
  );
  const start = css.indexOf(selector);
  if (start < 0) throw new Error(`no rule ${selector}`);
  const open = css.indexOf('{', start);
  return css.slice(open + 1, css.indexOf('}', open));
}

// regression: connect-four-preview-reads-as-placed-disc
test('the landing preview is an empty dashed outline and the drop slot a hollow ring', () => {
  const landing = boardRule('.cell[data-preview-disc="1"] .disc,');
  expect(landing).toMatch(/border:\s*4px dashed var\(--disc-preview\);/);
  expect(landing).not.toMatch(/background/);
  expect(
    readFileSync(
      join(
        import.meta.dirname,
        '../../game-board-ui-client-ts/src/disc-drop-board/disc-drop-board.module.css'
      ),
      'utf8'
    )
  ).not.toMatch(/\[data-preview-disc="1"\] \.disc::before/);
  const ring = boardRule('.drop[data-disc="1"] .number');
  expect(ring).toMatch(/border-color:\s*var\(--ui-color-destructive\);/);
  expect(ring).not.toMatch(/background/);
  expect(landing).not.toContain('animation:');
});

// regression: connect-four-preview-weak
test('the landing preview reads against the board yet stays an outline', () => {
  const landing = boardRule('.cell[data-preview-disc="1"] .disc,');
  expect(landing).toContain('border: 4px dashed var(--disc-preview)');
  expect(landing).toMatch(
    /box-shadow:\s*0 0 0 var\(--ui-ring-edge\) var\(--disc-hole\),\s*inset 0 0 0 var\(--ui-ring-edge\) var\(--ui-color-text-secondary\);/
  );
  expect(landing).not.toMatch(/background/);
  expect(landing).not.toMatch(/opacity:|animation:/);
});

// regression: connect-four-prompt-low-contrast
test("the prompt under the columns is readable in the board's ink", () => {
  const css = readFileSync(
    join(
      import.meta.dirname,
      '../../game-board-ui-client-ts/src/disc-drop-board/disc-drop-board.module.css'
    ),
    'utf8'
  );
  const start = css.indexOf('.prompt {');
  const prompt = css.slice(start, css.indexOf('}', start));
  expect(prompt).toMatch(/color:\s*var\(--ui-color-text\);/);
  for (const scheme of ['dark', 'light'] as const) {
    const ink = parseColor(COLOR_PALETTES[scheme].gameConnectFourInk);
    const board = parseColor(COLOR_PALETTES[scheme].gameConnectFourSurface);
    if (!ink || !board)
      throw new Error(`Invalid Connect Four colors: ${scheme}`);
    expect(contrastRatio(ink, board)).toBeGreaterThanOrEqual(7);
  }
});

test('portrait phones keep the Connect Four board fitted to its stage room instead of cutting it off', () => {
  const boardCss = readFileSync(
    join(
      import.meta.dirname,
      '../../game-board-ui-client-ts/src/disc-drop-board/disc-drop-board.module.css'
    ),
    'utf8'
  );
  expect(boardCss).not.toMatch(
    /\[data-game-board-content\]:has\(\.board\)\s*\{\s*max-width:\s*none;/
  );

  const stageCss = readFileSync(
    join(
      import.meta.dirname,
      '../../game-ui-client-ts/src/game-session-layout/game-session-layout.module.css'
    ),
    'utf8'
  );
  expect(stageCss).toMatch(/@media\s*\(max-height:\s*760px\)/);
  expect(stageCss).toMatch(
    /@media\s*\(max-height:\s*760px\)\s*\{[\s\S]*?\[data-seat-count="2"\]\s*>\s*\[data-game-players\]\s*\{[\s\S]*?grid-template-columns:\s*repeat\(2,/
  );
});
