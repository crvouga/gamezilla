import { describe, expect, test } from 'bun:test';
import { returnedToSpace } from '@libs/spaces-harness-ts/space-ui';
import { Handles } from '@libs/test-ids-shared-ts/handles';

function pageShowing(shown: readonly string[]) {
  return {
    get: (handle: string) => ({
      isVisible: () => Promise.resolve(shown.includes(handle)),
    }),
  };
}

describe('a person returning to their own space', () => {
  // regression: space-return-waits-for-unreachable-space-bar
  test('is back once the space says it cannot be reached', async () => {
    expect(await returnedToSpace(pageShowing([Handles.spaceUnreachable]))).toBe(
      true
    );
  });

  test('is back once the open space is shown', async () => {
    expect(
      await returnedToSpace(
        pageShowing([Handles.spaceActive, Handles.spaceClose])
      )
    ).toBe(true);
  });

  test('is not back while the space is still loading', async () => {
    expect(
      await returnedToSpace(
        pageShowing([
          Handles.spaceActive,
          Handles.spaceClose,
          Handles.spaceLoading,
        ])
      )
    ).toBe(false);
  });
});
