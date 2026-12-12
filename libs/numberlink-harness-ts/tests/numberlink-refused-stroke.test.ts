import { expect, test } from 'bun:test';
import { createNumberlinkDrawing } from '@libs/numberlink-client-ts/create-numberlink-drawing';
import { FIVE_BY_FIVE } from '@libs/numberlink-client-ts/numberlink-player.example';
import { applyNumberlinkAction } from '@libs/numberlink-shared-ts/numberlink-state';
import type {
  NumberlinkAction,
  NumberlinkState,
} from '@libs/numberlink-shared-ts/numberlink-types';
import { createRoot, createSignal, flush } from 'solid-js';
import { numberedCells, numberlinkFixture } from '../src/numberlink-fixtures';
import { playerFixture } from './numberlink-client-fixture';

test('finish at end saves a matching endpoint reached while interpolating past it', () => {
  const actions: NumberlinkAction[] = [];
  const { drawing, dispose } = createRoot((dispose) => ({
    dispose,
    drawing: createNumberlinkDrawing({
      definition: () => FIVE_BY_FIVE,
      state: () => ({ paths: [] }),
      disabled: () => false,
      finishAtEnd: () => true,
      onAction: (action) => actions.push(action),
    }),
  }));

  try {
    flush();
    drawing.begin(0); // A1
    for (const { x, y } of numberedCells('B1 B2 B3 B4 C4 D4 E4'))
      drawing.extend(y * FIVE_BY_FIVE.width + x);
    expect(actions).toEqual([]);

    drawing.extend(14); // E3, reached by interpolating from B3 through D3.
    const saved = {
      pairId: 'pair-1',
      cells: numberedCells('A1 B1 B2 B3 C3 D3'),
    };
    expect(actions).toEqual([saved]);
    drawing.finish();
    expect(actions).toEqual([saved]);
  } finally {
    dispose();
  }
});

test('a refused Long crossing stroke cuts only after backing out and releasing', () => {
  const definition = numberlinkFixture('Long crossing');
  const initial = {
    paths: [{ pairId: 'first', cells: numberedCells('A2 B2 C2 D2 E2') }],
  };
  const [state, setState] = createSignal<NumberlinkState>(initial);
  const actions: NumberlinkAction[] = [];
  const { drawing, dispose } = createRoot((dispose) => ({
    dispose,
    drawing: createNumberlinkDrawing({
      definition: () => definition,
      state,
      disabled: () => false,
      finishAtEnd: () => false,
      onAction: (action) => {
        actions.push(action);
        const next = applyNumberlinkAction(definition, state(), action);
        if (!next.valid) throw new Error('Drawing emitted an invalid action');
        setState(next.value);
      },
    }),
  }));
  const moveThrough = (route: string) => {
    for (const { x, y } of numberedCells(route))
      drawing.extend(y * definition.width + x);
  };
  const drawToBlockedCell = () => {
    drawing.begin(2); // C1
    moveThrough('C2 B2 A2');
  };

  try {
    flush();
    drawToBlockedCell();
    drawing.finish();
    flush();
    expect(actions).toEqual([]);
    expect(state()).toEqual(initial);

    drawToBlockedCell();
    moveThrough('B2');
    drawing.finish();
    flush();
    const prefix = { pairId: 'second', cells: numberedCells('C1 C2 B2') };
    expect(actions).toEqual([prefix]);
    expect(state()).toEqual({ paths: [prefix] });
  } finally {
    dispose();
  }
});

test('releasing on a diagonal after a refused cell leaves the saved pipe intact', () => {
  const f = playerFixture();
  const saved = {
    paths: [{ pairId: 'pair-2', cells: numberedCells('A2 B2 C2') }],
  };
  try {
    f.setState(JSON.stringify(saved));
    f.pointer('pointerdown', 0); // A1
    for (const cell of [1, 4, 3]) f.pointer('pointermove', cell); // B1 B2 A2
    f.pointer('pointerup', 6); // A3
    expect(f.actions).toEqual([]);
    expect(JSON.parse(f.state())).toEqual(saved);
  } finally {
    f.view.unmount();
  }
});
