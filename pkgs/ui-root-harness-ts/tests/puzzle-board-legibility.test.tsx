import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PathGridBoard } from '@pkgs/game-board-ui-client-ts/path-grid-board';
import { TileBoard } from '@pkgs/game-board-ui-client-ts/tile-board';
import { COLOR_PALETTES } from '@pkgs/ui-root-shared-ts/color-palette';
import type { ColorScheme } from '@pkgs/ui-root-shared-ts/colors-types';
import { contrastRatio, parseColor } from '@pkgs/ui-root-shared-ts/contrast';
import { renderTokensCss } from '@pkgs/ui-root-shared-ts/css-vars';
import { renderUi } from './render';

const UI_SOURCE_ROOTS = [
  'ui-root-client-ts',
  'game-ui-client-ts',
  'game-board-ui-client-ts',
  'space-ui-client-ts',
].map((name) => join(import.meta.dirname, '../../' + name + '/src'));
const uiPath = (file: string): string =>
  UI_SOURCE_ROOTS.map((dir) => join(dir, file)).find((path) =>
    existsSync(path)
  ) ?? join(UI_SOURCE_ROOTS[0] ?? '', file);

function rule(file: string, selector: string): string {
  const css = readFileSync(uiPath(file), 'utf8');
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`no rule ${selector}`);
  const open = css.indexOf('{', start);
  return css.slice(open + 1, css.indexOf('}', open));
}

function declared(body: string, property: string): string {
  const match = new RegExp(`(?:^|[;\\s])${property}:\\s*([^;]+);`).exec(body);
  if (match?.[1] === undefined) throw new Error(`no ${property}`);
  return match[1].trim();
}

function tokenHex(scheme: ColorScheme, name: string): string {
  const value: unknown = Reflect.get(COLOR_PALETTES[scheme], name);
  return typeof value === 'string' ? value.slice(0, 7) : '';
}

function sokoban(scheme: ColorScheme, name: string): string {
  const value = tokenHex(scheme, name);
  if (value === '') throw new Error(name);
  return value;
}

function contrast(a: string, b: string): number {
  const front = parseColor(a);
  const back = parseColor(b);
  if (front === null || back === null) throw new Error(`${a} ${b}`);
  return contrastRatio(front, back);
}

function boardColor(scheme: ColorScheme, variable: string): string {
  const css = readFileSync(uiPath('tile-board/tile-board.module.css'), 'utf8');
  const token = declared(css, variable.replace(/^var\((.+)\)$/, '$1'));
  const name = /--ui-color-game-(sokoban-[a-z-]+)/.exec(token)?.[1];
  if (name === undefined) throw new Error(token);
  const camel = name.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
  return sokoban(scheme, `game${camel[0]?.toUpperCase()}${camel.slice(1)}`);
}

function registerPuzzle16Part1(): void {
  // regression: sokoban-pieces-tiny-walls-dominate
  test('walls part from the floor, and pieces fill most of a tile', () => {
    const view = renderUi(() => (
      <TileBoard
        label="Board"
        testId="board"
        columns={2}
        rows={1}
        tiles={[
          { terrain: 'open', marked: false, label: 'A1: floor' },
          { terrain: 'solid', marked: false, label: 'B1: wall' },
        ]}
        pieces={[
          { id: 'walker', column: 0, row: 0, glyph: '☻', tone: 'actor' },
        ]}
      />
    ));
    const piece = view.container.querySelector('[data-piece="walker"]');
    expect(piece?.children).toHaveLength(1);
    expect(piece?.textContent).toBe('☻');
    const css = 'tile-board/tile-board.module.css';
    const token = rule(css, '.token');
    expect(Number.parseFloat(declared(token, 'width'))).toBeGreaterThanOrEqual(
      60
    );
    expect(
      declared(rule(css, '.tile[data-terrain="open"]'), 'background')
    ).toContain('var(--tile-board-floor)');
    expect(
      declared(rule(css, '.tile[data-terrain="solid"]'), 'background')
    ).toBe('var(--ui-finish-piece) var(--tile-board-wall)');
    for (const scheme of ['dark', 'light'] as const) {
      const floor = boardColor(scheme, 'var(--tile-board-floor)');
      for (const part of [
        'var(--tile-board-wall)',
        'var(--tile-board-actor)',
        'var(--tile-board-object)',
        'var(--tile-board-settled)',
      ])
        expect(
          contrast(boardColor(scheme, part), floor)
        ).toBeGreaterThanOrEqual(3);
    }
  });
}

function registerPuzzle16Part2(): void {
  test("the builder's board draws its pieces as the player does", () => {
    const css = 'cell-grid-board/cell-grid-board.module.css';
    const glyph = rule(
      css,
      '.board[data-board-theme="sokoban"] .cell[data-identity] .glyph'
    );
    expect(Number.parseFloat(declared(glyph, 'width'))).toBeGreaterThanOrEqual(
      60
    );
    expect(
      declared(
        rule(
          css,
          '.board[data-board-theme="sokoban"] .cell[data-tone="occupied"]'
        ),
        'background'
      )
    ).toBe('var(--ui-color-game-sokoban-wall)');
  });
}

describe('Sokoban board', () => {
  registerPuzzle16Part1();
  registerPuzzle16Part2();
});

describe('Sokoban walls', () => {
  // regression: sokoban-wall-grout-strips
  // regression: sokoban-wall-bricks-off-grid
  const walls = [
    ['tile-board/tile-board.module.css', '.tile[data-terrain="solid"]'],
    [
      'cell-grid-board/cell-grid-board.module.css',
      '.board[data-board-theme="sokoban"] .cell[data-tone="occupied"]',
    ],
  ] as const;
  test.each(walls)(
    '%s draws each wall as one block, its joints on the grid',
    (file, selector) => {
      const wall = rule(file, selector);
      expect(wall).not.toContain('box-shadow');
      expect(wall).not.toContain('background-image');
      expect(wall).not.toContain('background-position');
      expect(wall).not.toContain('linear-gradient');
      expect(wall).not.toContain('repeating-');
      if (file.startsWith('tile-board/')) {
        const finish = declared(
          readFileSync(uiPath('tokens.css'), 'utf8'),
          '--ui-finish-piece'
        );
        expect(finish.match(/radial-gradient/g)).toHaveLength(3);
        expect(finish).not.toContain('linear-gradient');
        expect(finish).not.toContain('repeating-');
      }
      expect(wall).not.toMatch(/border-(?:top|right|bottom|left|block|inline)/);
      expect(declared(wall, 'border')).toMatch(
        /^max\(1px, calc\(2cqw \/ var\(--[a-z-]+-columns\)\)\) solid\s+var\(--[a-z-]+\)$/
      );
      expect(declared(wall, 'border')).not.toContain('transparent');
    }
  );
});

function begun(): HTMLElement {
  const view = renderUi(() => (
    <PathGridBoard
      columns={5}
      rows={5}
      label="Numberlink board"
      testId="path"
      endpoints={[
        { cell: 10, label: '4', tone: 'green', connected: false },
        { cell: 16, label: '4', tone: 'green', connected: false },
      ]}
      lines={[{ id: 'four', tone: 'green', cells: [10, 11], connected: false }]}
      cellLabel={(index) => `Square ${index}`}
    />
  ));
  return view.getByRole('group', { name: 'Numberlink board' });
}

function registerPuzzle18Part1(): void {
  // regression: numberlink-path-seams
  test('paths paint over the grid lines, endpoints over the paths', () => {
    const css = 'path-grid-board/path-grid-board.module.css';
    const lines = Number(declared(rule(css, '.lines'), 'z-index'));
    const endpoint = Number(declared(rule(css, '.endpoint'), 'z-index'));
    expect(lines).toBeGreaterThan(0);
    expect(endpoint).toBeGreaterThan(lines);
    expect(declared(rule(css, '.endpoint'), 'position')).toBe('relative');
  });

  // regression: numberlink-open-path-capsules
  test('a path still open is one continuous stroke between its squares', () => {
    const cable = rule('path-grid-board/path-grid-board.module.css', '.line');
    expect(declared(cable, 'stroke-dasharray')).toBe('none');
    const board = begun();
    const lines = board.querySelectorAll('[data-path="four"]');
    expect(lines.length).toBe(1);
    expect(lines[0]?.getAttribute('points')).toBe('50,250 150,250');
    expect(
      declared(
        rule('path-grid-board/path-grid-board.module.css', '.line'),
        'stroke-linecap'
      )
    ).toBe('round');
  });

  // regression: numberlink-light-board-cream
  test('paths use the Numberlink board canvas', () => {
    expect(readFileSync(uiPath('path-grid-board/index.tsx'), 'utf8')).toContain(
      'data-game-surface="numberlink"'
    );
    const numberlinkSurface =
      renderTokensCss()
        .split('[data-game-surface="numberlink"] {')[1]
        ?.split('}')[0] ?? '';
    expect(declared(numberlinkSurface, '--ui-color-background')).toBe(
      'var(--ui-color-game-numberlink-canvas)'
    );
  });
}

describe('path board', () => {
  registerPuzzle18Part1();
});

describe('panels', () => {
  // regression: panel-focus-ring-square-corners
  test("a panel's end rows round their corners with the card", () => {
    const first = rule('hosts.css', '  .panelItem:first-child > .clickable');
    const last = rule('hosts.css', '  .panelItem:last-child > .clickable');
    const inner =
      /^calc\(\s*var\(--ui-radius-card\)\s*-\s*var\(--ui-space-hairline\)\s*\)$/;
    expect(declared(first, 'border-start-start-radius')).toMatch(inner);
    expect(declared(last, 'border-end-end-radius')).toMatch(inner);
  });
});
