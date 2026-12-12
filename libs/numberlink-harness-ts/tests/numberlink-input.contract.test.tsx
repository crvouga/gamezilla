import { expect, test } from 'bun:test';
import { decodeNumberlinkDefinition } from '@libs/numberlink-shared-ts/numberlink-definition';
import { numberlinkPuzzleContent } from '@libs/numberlink-shared-ts/numberlink-puzzle-content';
import { fireEvent, within } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';
import {
  editorFixture,
  playerFixture,
  stubBoardGeometry,
} from './numberlink-client-fixture';

test('pointer samples preview without persisting and commit one rule-checked opaque action', () => {
  const f = playerFixture();
  f.pointer('pointerdown', 0);
  f.pointer('pointermove', 1);
  expect(f.actions).toEqual([]);
  expect(
    f.board.querySelector('[data-path="pair-1"]')?.getAttribute('points')
  ).toBe('50,50 150,50');
  f.pointer('pointerup', 2);
  expect(f.actions.map((action) => JSON.parse(action))).toEqual([
    {
      pairId: 'pair-1',
      cells: [
        { x: 0, y: 0 },
        { x: 1, y: 0 },
        { x: 2, y: 0 },
      ],
    },
  ]);
  expect(
    f.board
      .querySelector('[data-path="pair-1"]')
      ?.getAttribute('data-connected')
  ).toBe('true');
  f.view.unmount();
});

test('keyboard arrows build a provisional path; activation commits and Delete emits removal', () => {
  const f = playerFixture();
  const first = f.view.getByRole('button', {
    name: 'A1: endpoint 1, unfinished',
  });
  first.focus();
  fireEvent.click(first);
  fireEvent.keyDown(first, { key: 'ArrowRight' });
  const middle = f.view.getByRole('button', { name: 'B1: path 1, unfinished' });
  expect(document.activeElement).toBe(middle);
  fireEvent.keyDown(middle, { key: 'ArrowRight' });
  const end = f.view.getByRole('button', { name: 'C1: endpoint 1, connected' });
  expect(f.actions.length).toBe(0);
  fireEvent.click(end);
  expect(f.actions.length).toBe(1);
  expect(document.activeElement).toBe(end);
  fireEvent.keyDown(end, { key: 'Delete' });
  expect(JSON.parse(f.actions[1] ?? 'null')).toEqual({
    pairId: 'pair-1',
    cells: [],
  });
  f.view.unmount();
});

test('cancelled, blocked and disabled pointer traces never overwrite saved progress', () => {
  const f = playerFixture();
  const original = f.state();
  f.pointer('pointerdown', 0);
  f.pointer('pointermove', 1);
  f.pointer('pointercancel', 1);
  f.pointer('pointerup', 2);
  expect(f.state()).toBe(original);
  f.pointer('pointerdown', 3);
  f.pointer('pointerup', 0);
  expect(f.view.queryByRole('alert')).toBeNull();
  expect(f.state()).toBe(original);
  f.pointer('pointerdown', 0);
  f.pointer('pointermove', 1);
  f.setDisabled(true);
  f.pointer('pointerup', 2);
  expect(f.actions).toEqual([]);
  f.view.unmount();
});

test('incoming state invalidates a provisional action and full coverage comes from the shared rules', () => {
  const f = playerFixture();
  for (const start of [0, 3, 6]) {
    f.pointer('pointerdown', start);
    f.pointer('pointerup', start + 2);
  }
  expect(numberlinkPuzzleContent.rules.complete(f.definition, f.state())).toBe(
    true
  );
  const before = f.actions.length;
  const first = f.view.getByRole('button', {
    name: 'A1: endpoint 1, connected',
  });
  fireEvent.click(first);
  f.setState('{"paths":[]}');
  fireEvent.keyDown(first, { key: 'ArrowRight' });
  expect(f.actions.length).toBe(before);
  expect(f.board.querySelector('polyline')).toBeNull();
  f.view.unmount();
});

test('editor callbacks preserve endpoints on a refused resize and use injected pair identities', () => {
  const f = editorFixture();
  const initial = f.definition();
  fireEvent.click(f.view.getByRole('button', { name: 'Decrease Columns' }));
  expect(f.definition()).toBe(initial);
  expect(f.view.getByRole('alert').textContent).toContain('Move endpoints');
  fireEvent.click(f.view.getByRole('button', { name: 'Board tool' }));
  fireEvent.click(f.view.getByText('New pair'));
  fireEvent.click(f.view.getByTestId('numberlink-board-cell-1'));
  expect(f.definition()).toBe(initial);
  fireEvent.click(f.view.getByTestId('numberlink-board-cell-4'));
  expect(f.board().pairs.at(-1)?.id).toBe('new-pair-1');
  expect(f.board().pairs.at(-1)?.endpoints).toEqual([
    { x: 1, y: 0 },
    { x: 1, y: 1 },
  ]);
  fireEvent.input(f.view.getByRole('textbox', { name: 'Pair label' }), {
    target: { value: '7' },
  });
  expect(f.board().pairs.at(-1)?.label).toBe('7');
  f.view.unmount();
});

test('tapping a number selects its pair and moves only that end on the next tap', () => {
  const f = editorFixture();
  const initial = f.definition();
  fireEvent.click(
    f.view.getByRole('button', { name: 'A2: endpoint 2, unfinished' })
  );
  expect(f.definition()).toBe(initial);
  expect(
    f.view.getByTestId('numberlink-board-cell-3').getAttribute('aria-current')
  ).toBe('true');
  fireEvent.click(f.view.getByRole('button', { name: 'B1: empty' }));
  expect(f.board().pairs[1]?.endpoints[0]).toEqual({ x: 1, y: 0 });
  f.view.unmount();
});

test('endpoint removal keeps the confirmed identity when incoming content changes the selection', () => {
  // regression: numberlink-removal-follows-changed-selection
  const f = editorFixture();
  fireEvent.click(f.view.getByRole('button', { name: 'Board tool' }));
  fireEvent.click(f.view.getByText('Erase features'));
  fireEvent.click(f.view.getByTestId('numberlink-board-cell-0'));
  f.setDefinition(
    JSON.stringify({ ...f.board(), pairs: f.board().pairs.slice(1) })
  );
  fireEvent.click(
    within(f.view.getByRole('dialog')).getByRole('button', {
      name: 'Remove pair',
    })
  );
  expect(f.board().pairs.map((pair) => pair.id)).toEqual(['pair-2', 'pair-3']);
  f.view.unmount();
});

test('dragging an endpoint previews its target and only drops onto a free cell', () => {
  // regression: numberlink-refused-endpoint-changes-target
  const f = editorFixture();
  const root = f.view.getByTestId('numberlink-board');
  stubBoardGeometry(root, 240);
  const send = (type: string, cell: number, id = 1) =>
    fireEvent(
      root,
      new PointerEvent(type, {
        pointerId: id,
        isPrimary: id === 1,
        pointerType: 'touch',
        bubbles: true,
        button: 0,
        clientX: 40 + 80 * (cell % 3),
        clientY: 40 + 80 * Math.floor(cell / 3),
      })
    );
  try {
    send('pointerdown', 2);
    send('pointermove', 1);
    expect(
      f.view.getByTestId('numberlink-board-cell-1').getAttribute('aria-current')
    ).toBe('true');
    send('pointerdown', 4, 2);
    send('pointerup', 4, 2);
    send('pointerup', 1);
    expect(f.changes).toHaveLength(0);
    send('pointerdown', 2);
    send('pointerup', 0);
    expect(f.changes).toHaveLength(0);
    expect(
      f.view.getByTestId('numberlink-board-cell-2').getAttribute('aria-current')
    ).toBe('true');
    send('pointerdown', 2);
    send('pointerup', 1);
    expect(f.changes).toHaveLength(1);
    expect(f.board().pairs[0]?.endpoints).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
    ]);
  } finally {
    f.view.unmount();
  }
});

test('a follower sees a provisional path, its cancellation, and the saved path independently', () => {
  const [preview, setPreview] = createSignal<string | null>(null);
  const driver = playerFixture(undefined, {
    action: null,
    show: (readAction) => setPreview(readAction?.() ?? null),
  });
  const follower = playerFixture(undefined, {
    get action() {
      return preview();
    },
    show: () => {},
  });
  const path = () => follower.board.querySelector('[data-path="pair-1"]');
  try {
    follower.setDisabled(true);
    driver.pointer('pointerdown', 0);
    driver.pointer('pointermove', 1);
    flush();
    expect(path()?.getAttribute('points')).toBe('50,50 150,50');
    expect(path()?.getAttribute('data-provisional')).toBe('true');
    expect(follower.actions).toEqual([]);
    driver.pointer('pointercancel', 1);
    flush();
    expect(path()).toBeNull();

    setPreview(JSON.stringify({ pairId: 'pair-1', cells: [{ x: 1, y: 0 }] }));
    flush();
    expect(path()).toBeNull();

    driver.pointer('pointerdown', 0);
    driver.pointer('pointerup', 2);
    follower.setState(driver.state());
    expect(path()?.getAttribute('data-provisional')).toBe('false');
    expect(path()?.getAttribute('data-connected')).toBe('true');
  } finally {
    driver.view.unmount();
    follower.view.unmount();
  }
});

test('editing an earlier path keeps both SVG cables mounted when their order changes', () => {
  const f = playerFixture();
  const path = (id: string) => f.board.querySelector(`[data-path="${id}"]`);
  try {
    f.pointer('pointerdown', 0);
    f.pointer('pointerup', 2);
    f.pointer('pointerdown', 3);
    f.pointer('pointerup', 5);
    const first = path('pair-1');
    const second = path('pair-2');
    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    f.pointer('pointerdown', 0);
    f.pointer('pointermove', 1);
    expect(path('pair-1')).toBe(first);
    expect(path('pair-2')).toBe(second);
    expect(path('pair-1')?.getAttribute('points')).toBe('50,50 150,50');
    expect(path('pair-2')?.getAttribute('points')).toBe(
      '50,150 150,150 250,150'
    );
  } finally {
    f.view.unmount();
  }
});

test('stepping through read-only snapshots cannot redraw or clear a pipe', () => {
  const f = playerFixture();
  try {
    const empty = f.state();
    f.pointer('pointerdown', 0);
    f.pointer('pointerup', 2);
    const joined = f.state();
    f.pointer('pointerdown', 0);
    f.pointer('pointermove', 1);
    f.setDisabled(true);
    f.setState(empty);
    f.pointer('pointerup', 2);
    for (const snapshot of [joined, empty, joined]) {
      f.setState(snapshot);
      const first = f.view.getByTestId('numberlink-board-cell-0');
      f.pointer('pointerdown', 0);
      f.pointer('pointerup', 0);
      fireEvent.click(first);
      for (const key of ['Enter', 'ArrowRight', 'Delete'])
        fireEvent.keyDown(first, { key });
      expect(f.state()).toBe(snapshot);
      expect(f.board.querySelector('[data-path="pair-1"]') !== null).toBe(
        snapshot === joined
      );
      expect(f.actions).toHaveLength(1);
    }
    f.setDisabled(false);
    f.pointer('pointerdown', 0);
    f.pointer('pointerup', 0);
    expect(f.actions).toHaveLength(2);
    expect(f.board.querySelector('[data-path="pair-1"]')).toBeNull();
  } finally {
    f.view.unmount();
  }
});

test('pair labels allow an empty draft and require distinct numbers for play', () => {
  const f = editorFixture();
  try {
    const input = f.view.getByRole('textbox', { name: 'Pair label' });
    expect(input.getAttribute('inputmode')).toBe('numeric');
    expect(input.getAttribute('maxlength')).toBe('3');
    const edit = (value: string) => {
      fireEvent.input(input, { target: { value } });
      return decodeNumberlinkDefinition(f.definition()).valid;
    };
    expect(edit('A')).toBe(false);
    expect(f.board().pairs[0]?.label).toBe('');
    expect(edit('2')).toBe(false);
    expect(edit('1x7')).toBe(true);
    expect(f.board().pairs[0]?.label).toBe('17');
    expect(edit('888')).toBe(true);
    for (const i of [0, 2])
      expect(
        f.view
          .getByTestId('numberlink-board-cell-' + i)
          .getAttribute('aria-label')
      ).toContain('endpoint 888');
  } finally {
    f.view.unmount();
  }
});
