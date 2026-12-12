import { expect, test } from 'bun:test';
import { fireEvent } from '@solidjs/testing-library';
import { editorFixture } from './numberlink-client-fixture';

// regression: numberlink-editor-endpoint-selection-invisible
test('the editor identifies the selected endpoint and updates its location after placement', () => {
  const f = editorFixture();
  try {
    // regression: numberlink-editor-repeated-placement-guidance
    expect(f.view.getAllByText(/empty cell/i)).toHaveLength(1);
    expect(
      f.view.getByTestId('numberlink-placement-target').textContent
    ).toContain('empty cell');
    const selected = () =>
      f.view
        .getByTestId('numberlink-board')
        .querySelector('[aria-current="true"]');
    expect(selected()?.getAttribute('data-cell')).toBe('0');
    expect(
      f.view.getByTestId('numberlink-placement-target').textContent
    ).toContain('A1');
    fireEvent.click(f.view.getByTestId('numberlink-board-cell-2'));
    expect(selected()?.getAttribute('data-cell')).toBe('2');
    expect(
      f.view.getByTestId('numberlink-placement-target').textContent
    ).toContain('C1');
    fireEvent.click(f.view.getByRole('button', { name: 'B1: empty' }));
    expect(f.board().pairs[0]?.endpoints[1]).toEqual({ x: 1, y: 0 });
    expect(selected()?.getAttribute('data-cell')).toBe('0');
    expect(
      f.view.getByTestId('numberlink-placement-target').textContent
    ).toContain('A1');
  } finally {
    f.view.unmount();
  }
});

test('builder saves paired features atomically and can erase them after a draft reload', () => {
  const f = editorFixture();
  const click = (index: number) =>
    fireEvent.click(f.view.getByTestId(`numberlink-board-cell-${index}`));
  const tool = (name: string) => {
    fireEvent.click(f.view.getByRole('button', { name: 'Board tool' }));
    fireEvent.click(f.view.getAllByText(name).at(-1) ?? f.view.getByText(name));
  };
  try {
    fireEvent.click(f.view.getByRole('radio', { name: 'Hexagons' }));
    expect(f.board().hex).toBe(true);
    tool('Portal pair');
    click(1);
    expect(f.board().portals).toBeUndefined();
    click(7);
    expect(f.board().portals).toHaveLength(1);
    tool('Bridge');
    click(4);
    expect(f.board().bridges).toEqual([{ x: 1, y: 1 }]);
    tool('Wall');
    click(0);
    click(3);
    expect(f.board().walls).toHaveLength(1);
    const saved = f.definition();
    f.setDefinition('bad draft');
    f.setDefinition(saved);
    expect(
      f.view.getByTestId('numberlink-board').querySelectorAll('[data-portal]')
    ).toHaveLength(2);
    tool('Erase features');
    click(7);
    expect(f.board().portals).toHaveLength(0);
    tool('Cutout');
    click(1);
    expect(f.board().holes).toEqual([{ x: 1, y: 0 }]);
  } finally {
    f.view.unmount();
  }
});

test('zoomed editor taps place once while panning and Escape leave the draft alone', () => {
  const f = editorFixture();
  const root = f.view.getByTestId('numberlink-board');
  const tile = f.view.getByTestId('numberlink-board-cell-1');
  root.getBoundingClientRect = () => new DOMRect(0, 0, 240, 240);
  const send = (type: string, x: number) =>
    fireEvent(
      tile,
      new PointerEvent(type, {
        pointerId: 5,
        isPrimary: true,
        button: 0,
        bubbles: true,
        clientX: x,
        clientY: 50,
      })
    );
  try {
    fireEvent.keyDown(tile, { key: '+' });
    send('pointerdown', 120);
    send('pointermove', 75);
    send('pointerup', 120);
    expect(f.changes).toHaveLength(0);
    send('pointerdown', 120);
    fireEvent.keyDown(tile, { key: 'Escape' });
    send('pointerup', 120);
    expect(f.changes).toHaveLength(0);
    send('pointerdown', 120);
    send('pointerup', 122);
    expect(f.changes).toHaveLength(1);
    expect(f.board().pairs[0]?.endpoints[0]).toEqual({ x: 1, y: 0 });
  } finally {
    f.view.unmount();
  }
});
