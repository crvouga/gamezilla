import { expect, test } from 'bun:test';
import { createNumberlinkDrawing } from '@libs/numberlink-client-ts/create-numberlink-drawing';
import { applyNumberlinkAction } from '@libs/numberlink-shared-ts/numberlink-state';
import type {
  NumberlinkAction,
  NumberlinkState,
} from '@libs/numberlink-shared-ts/numberlink-types';
import { createRoot, createSignal, flush } from 'solid-js';
import { numberedCells, numberlinkFixture } from '../src/numberlink-fixtures';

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
