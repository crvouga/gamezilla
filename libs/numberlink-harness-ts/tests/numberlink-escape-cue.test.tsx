import { expect, test } from 'bun:test';
import { initialNumberlinkDefinition } from '@libs/numberlink-client-ts/numberlink-editor-actions';
import { NumberlinkPlayer } from '@libs/numberlink-client-ts/numberlink-player';
import {
  type UiCue,
  UiCueProvider,
} from '@pkgs/ui-root-client-ts/theme-context';
import { fireEvent } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { renderNumberlink } from './numberlink-client-fixture';

function player(listen: boolean) {
  const heard: UiCue[] = [];
  const actions: string[] = [];
  const board = () => (
    <NumberlinkPlayer
      definition={initialNumberlinkDefinition()}
      state={'{"paths":[]}'}
      disabled={false}
      onAction={(action) => actions.push(action)}
    />
  );
  const view = renderNumberlink(() =>
    listen ? (
      <UiCueProvider value={(cue) => heard.push(cue)}>{board()}</UiCueProvider>
    ) : (
      board()
    )
  );
  const cell = (index: number) =>
    view.getByTestId(`numberlink-board-cell-${index}`);
  const escape = (index: number) => {
    fireEvent.keyDown(cell(index), { key: 'Escape' });
    flush();
  };
  return { cell, escape, heard, actions, view };
}

test('Escape on a trace that was begun puts it back with cancel, once', () => {
  const { cell, escape, heard, actions, view } = player(true);
  try {
    cell(0).focus();
    fireEvent.click(cell(0), { detail: 0 });
    flush();
    escape(1);
    escape(1);
    expect(actions).toEqual([]);
    expect(heard).toEqual(['cancel']);
  } finally {
    view.unmount();
  }
});

test('Escape with no trace begun changes nothing and sounds nothing', () => {
  const { escape, heard, view } = player(true);
  try {
    escape(0);
    expect(heard).toEqual([]);
  } finally {
    view.unmount();
  }
});

test('without a sound theme Escape still puts the trace back', () => {
  const { cell, escape, heard, actions, view } = player(false);
  try {
    cell(0).focus();
    fireEvent.click(cell(0), { detail: 0 });
    flush();
    escape(1);
    expect(actions).toEqual([]);
    expect(heard).toEqual([]);
  } finally {
    view.unmount();
  }
});

test('attempting to enter a different endpoint cues rejection without committing', () => {
  const { cell, heard, actions, view } = player(true);
  try {
    cell(0).focus();
    fireEvent.click(cell(0), { detail: 0 });
    fireEvent.keyDown(cell(0), { key: 'ArrowDown' });
    flush();
    expect(heard).toEqual(['drop-rejected']);
    expect(actions).toEqual([]);
  } finally {
    view.unmount();
  }
});
