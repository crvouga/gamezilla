import { expect, test } from 'bun:test';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { joinRetryOffered } from '@libs/spaces-harness-ts/spaces-ui-reads';
import { Handles } from '@libs/test-ids-shared-ts/handles';

function joinControl(visible: boolean, disabled: boolean): ProductHarness {
  return {
    actors: new Map([
      [
        'bob',
        {
          ui: {
            get: (handle: string) => ({
              text: async () =>
                handle === Handles.spaceJoin ? 'Reconnect and join' : null,
              isVisible: async () => handle === Handles.spaceJoin && visible,
              attribute: async (name: string) =>
                name === 'disabled' && disabled ? '' : null,
            }),
          },
        },
      ],
    ]),
  } as unknown as ProductHarness;
}

// regression: join-retry-read-coupled-to-error-copy
test('a visible enabled reconnect-and-join control offers another attempt', async () => {
  expect(await joinRetryOffered(joinControl(true, false), 'bob')).toBe(true);
});

test('a hidden join control offers no attempt', async () => {
  expect(await joinRetryOffered(joinControl(false, false), 'bob')).toBe(false);
});

test('a disabled join control offers no attempt', async () => {
  expect(await joinRetryOffered(joinControl(true, true), 'bob')).toBe(false);
});
