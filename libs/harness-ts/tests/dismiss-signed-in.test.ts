import { expect, test } from 'bun:test';
import { dismissSignedIn } from '@libs/harness-ts/auth-actions';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import type {
  Driver,
  DriverNode,
} from '@pkgs/ui-testing-root-shared-ts/driver';

// regression: sign-in-done-taps-closing-modal
test('Done dismisses sign-in once while the close control remains visible during its exit', async () => {
  const taps: string[] = [];
  const state: { phase: 'signed-in' | 'fading' | 'closed' } = {
    phase: 'signed-in',
  };
  const unused = (): never => {
    throw new Error('Unexpected gesture');
  };
  const ui: Driver = {
    kind: 'script',
    launch: unused,
    close: unused,
    key: unused,
    snapshotHtml: unused,
    get: (id): DriverNode => ({
      get: unused,
      attribute: unused,
      tapAt: unused,
      drag: unused,
      layout: unused,
      selectFile: unused,
      input: unused,
      clear: unused,
      key: unused,
      scroll: unused,
      wait: unused,
      isVisible: async () => state.phase !== 'closed',
      text: unused,
      tap: async () => {
        taps.push(id);
        if (id !== Handles.authSignedInDone)
          throw new Error('node auth-modal-close tap: the element is gone');
        state.phase = 'fading';
      },
      expect: {
        visible: unused,
        hidden: async () => {
          expect(id).toBe(Handles.authModalClose);
          expect(state.phase).toBe('fading');
          state.phase = 'closed';
        },
        text: unused,
      },
    }),
  };
  await dismissSignedIn(ui);
  expect(taps).toEqual([Handles.authSignedInDone]);
  expect(state.phase).toBe('closed');
});
