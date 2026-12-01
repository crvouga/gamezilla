import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { auditTree, formatFailure } from '@pkgs/a11y-shared-ts/audit';
import CellGridPaletteExample from '@pkgs/game-board-ui-client-ts/cell-grid-palette/cell-grid-palette.example';
import { fireEvent, screen } from '@solidjs/testing-library';
import { renderUi } from './render';

function tool(name: string): HTMLElement {
  return screen.getByRole('radio', { name });
}

test('the tools are one named group, each a swatch of its square over its name', () => {
  renderUi(() => <CellGridPaletteExample />, { width: 390, height: 844 });
  const group = screen.getByRole('radiogroup', { name: 'Tool' });
  const tools = group.querySelectorAll('[role="radio"]');
  expect(tools).toHaveLength(8);
  const crate = tool('Crate');
  const swatch = crate.querySelector('[aria-hidden="true"]');
  expect(swatch?.getAttribute('data-board-theme')).toBe('sokoban');
  const cell = swatch?.firstElementChild;
  expect(cell?.getAttribute('data-tone')).toBe('open');
  expect(cell?.getAttribute('data-identity')).toBe('one');
  expect(
    tool('Wall').querySelector('[data-tone]')?.getAttribute('data-tone')
  ).toBe('occupied');
  const failures = auditTree(document.body);
  expect(failures.map(formatFailure)).toEqual([]);
});

test('one tool is chosen at a time, and it is the one tab stop', () => {
  renderUi(() => <CellGridPaletteExample />, { width: 390, height: 844 });
  expect(tool('Wall').getAttribute('aria-checked')).toBe('true');
  expect(tool('Wall').tabIndex).toBe(0);
  expect(tool('Goal').tabIndex).toBe(-1);
  fireEvent.click(tool('Goal'));
  expect(tool('Goal').getAttribute('aria-checked')).toBe('true');
  expect(tool('Wall').getAttribute('aria-checked')).toBe('false');
  expect(tool('Goal').tabIndex).toBe(0);
  tool('Goal').focus();
  fireEvent.keyDown(tool('Goal'), { key: 'ArrowRight' });
  expect(tool('Outside').getAttribute('aria-checked')).toBe('true');
  expect(document.activeElement).toBe(tool('Outside'));
});

test('a disabled palette chooses nothing', () => {
  renderUi(() => <CellGridPaletteExample disabled />, {
    width: 390,
    height: 844,
  });
  fireEvent.click(tool('Crate'));
  expect(tool('Crate').getAttribute('aria-checked')).toBe('false');
  expect(
    screen
      .getByRole('radiogroup', { name: 'Tool' })
      .getAttribute('aria-disabled')
  ).toBe('true');
});

function paletteRule(selector: string): string {
  const css = readFileSync(
    join(
      import.meta.dirname,
      '../../game-board-ui-client-ts/src/cell-grid-palette/cell-grid-palette.module.css'
    ),
    'utf8'
  );
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`no rule ${selector}`);
  const open = css.indexOf('{', start);
  return css.slice(open + 1, css.indexOf('}', open));
}

// regression: sokoban-palette-phone-unlabelled-tools
test('every tool shows its name beside no other cue, at every width', () => {
  renderUi(() => <CellGridPaletteExample />, { width: 390, height: 844 });
  const group = screen.getByRole('radiogroup', { name: 'Tool' });
  const names = Array.from(
    group.querySelectorAll('[role="radio"]'),
    (radio) => {
      const name = radio.lastElementChild;
      expect(name?.getAttribute('aria-hidden')).toBeNull();
      return name?.textContent;
    }
  );
  expect(names).toEqual([
    'Wall',
    'Floor',
    'Goal',
    'Outside',
    'Worker',
    'Crate',
    'Lift crate',
    'Erase',
  ]);
  const name = paletteRule('.name');
  expect(name).not.toContain('clip-path');
  expect(name).not.toMatch(/position:\s*absolute/);
  expect(paletteRule('.track')).toContain('repeat(4, minmax(0, 1fr))');
});

// regression: sokoban-palette-ragged-baselines
test('wrapped tool labels retain top-aligned, consistently sized swatches', () => {
  expect(paletteRule('.tool')).toMatch(/justify-content:\s*flex-start/);
  const glyph = paletteRule(
    '.swatch[data-board-theme] [data-tone]:not([data-identity]) > .swatchGlyph'
  );
  expect(glyph).toMatch(/line-height:\s*1;/);
  expect(glyph).toMatch(/font-size:\s*var\(--ui-font-size-xs\)/);
});

// regression: sokoban-editor-phone-chrome-over-board
test("narrow, the group's name is for listeners only", () => {
  const css = readFileSync(
    join(
      import.meta.dirname,
      '../../game-board-ui-client-ts/src/cell-grid-palette/cell-grid-palette.module.css'
    ),
    'utf8'
  );
  const narrow = css.slice(
    css.indexOf('@container cell-grid-palette (max-width: 399px)')
  );
  expect(narrow).toMatch(/\.label \{[^}]*clip-path: inset\(50%\);/);
  renderUi(() => <CellGridPaletteExample />, { width: 390, height: 844 });
  expect(screen.getByRole('radiogroup', { name: 'Tool' })).toBeDefined();
});
