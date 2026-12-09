import { expect, test } from 'bun:test';
import {
  NumberlinkPlayer,
  NumberlinkSupport,
} from '@libs/numberlink-client-ts/numberlink-player';
import {
  FIVE_BY_FIVE,
  PATH_1,
  PATH_3,
  PATH_4,
  SOLUTION,
} from '@libs/numberlink-client-ts/numberlink-player.example';
import { fireEvent } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';
import { renderNumberlink } from './numberlink-client-fixture';

// regression: numberlink-recovery-displaces-undo
test('three paths use one recovery trigger and remove the chosen path only', () => {
  const paths = [
    PATH_1,
    PATH_3,
    { pairId: 'pair-4', cells: PATH_4.cells.slice(0, 2) },
  ];
  const actions: string[] = [];
  const [state, setState] = createSignal(JSON.stringify({ paths }));
  const props = {
    definition: JSON.stringify(FIVE_BY_FIVE),
    get state() {
      return state();
    },
    disabled: false,
    onAction: (action: string) => actions.push(action),
  };
  const view = renderNumberlink(() => (
    <>
      <NumberlinkPlayer {...props} />
      <NumberlinkSupport {...props} />
    </>
  ));
  try {
    expect(view.queryByRole('button', { name: 'Remove path 1' })).toBeNull();
    fireEvent.click(view.getByRole('button', { name: 'Remove a path' }));
    fireEvent.click(view.getByRole('option', { name: 'Remove path 3' }));
    expect(actions.map((action) => JSON.parse(action))).toEqual([
      { pairId: 'pair-3', cells: [] },
    ]);
    setState('{"paths":[]}');
    flush();
    expect(
      view
        .getByRole('button', { name: 'Remove a path' })
        .hasAttribute('disabled')
    ).toBe(true);
  } finally {
    view.unmount();
  }
});

test('solving or disabling keeps the recovery control mounted and disabled so the board does not shift', () => {
  const [state, setState] = createSignal(JSON.stringify({ paths: [PATH_1] }));
  const [disabled, setDisabled] = createSignal(false);
  const props = {
    definition: JSON.stringify(FIVE_BY_FIVE),
    get state() {
      return state();
    },
    get disabled() {
      return disabled();
    },
    onAction: () => undefined,
  };
  const view = renderNumberlink(() => (
    <>
      <NumberlinkPlayer {...props} />
      <NumberlinkSupport {...props} />
    </>
  ));
  try {
    const trigger = () => view.getByTestId('numberlink-remove-path');
    expect(trigger().hasAttribute('disabled')).toBe(false);
    setState(JSON.stringify({ paths: SOLUTION }));
    flush();
    expect(trigger().hasAttribute('disabled')).toBe(true);
    setState(JSON.stringify({ paths: [PATH_1] }));
    setDisabled(true);
    flush();
    expect(trigger().hasAttribute('disabled')).toBe(true);
  } finally {
    view.unmount();
  }
});
