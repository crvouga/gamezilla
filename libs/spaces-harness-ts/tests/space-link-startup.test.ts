import { expect, test } from 'bun:test';
import { joinSpaceFromLink } from '@libs/spaces-harness-ts/space-link';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { fakeProductHarness } from './fake-product-harness';

const WAIT_POLL_LIMIT = 1_000_000;

function advanceUntilOneVisible(
  wanted: readonly string[],
  visible: (handle: string) => boolean,
  advance: () => void
): Promise<void> {
  for (let poll = 0; poll < WAIT_POLL_LIMIT && !wanted.some(visible); poll += 1)
    advance();
  if (!wanted.some(visible))
    return Promise.reject(
      new Error(`no one of ${wanted.join(', ')} ever appeared`)
    );
  return Promise.resolve();
}

function reloadingBrowser(bootMs: number, openingMs: number) {
  let now = 0;
  let openedAt: number | null = null;
  let joined = false;
  const screen = (): readonly string[] => {
    if (openedAt === null) return [Handles.statusCurrentUser];
    const since = now - openedAt;
    if (since < bootMs) return [];
    if (joined) return [Handles.statusCurrentUser, Handles.spaceActive];
    if (since < bootMs + openingMs)
      return [Handles.statusCurrentUser, Handles.spaceJoinOpening];
    return [Handles.statusCurrentUser, Handles.spaceJoin];
  };
  const visible = (handle: string) => screen().includes(handle);
  const ui = {
    get: (handle: string) => ({
      isVisible: () => Promise.resolve(visible(handle)),
      expect: { hidden: () => Promise.resolve() },
      wait: (_state: string, options: { visibleOr?: readonly string[] }) =>
        advanceUntilOneVisible(
          [handle, ...(options.visibleOr ?? [])],
          visible,
          () => {
            now += 100;
          }
        ),
      tap: () => {
        joined = true;
        return Promise.resolve();
      },
    }),
  };
  const device = {
    ui,
    openLink: () => {
      openedAt = now;
      return Promise.resolve();
    },
  };
  return fakeProductHarness({
    actors: new Map([['bob', device]]),
    session: {
      ports: { ui: { kind: 'bun-webview' } },
      scheduler: {
        virtual: true,
        clock: { now: () => now },
        starvedAdvances: () => 0,
      },
      advanceTime: (ms: number) => {
        now += ms;
      },
      waitForIdle: () => Promise.resolve(),
    },
  });
}

// regression: space-link-startup-counted-as-opening
test('Bob’s app restarting for the link does not use up the wait for its invitation', async () => {
  const s = reloadingBrowser(6000, 8000);
  expect(await joinSpaceFromLink(s, 'bob', '/space/alice', 'enter')).toEqual({
    opened: Handles.spaceJoin,
    afterJoin: Handles.spaceActive,
  });
});

test('an invitation still opening after the wait names the app startup it waited out', async () => {
  const s = reloadingBrowser(6000, 20_000);
  await expect(
    joinSpaceFromLink(s, 'bob', '/space/alice', 'enter')
  ).rejects.toThrow(
    /bob opening the link \(last saw space-join-opening; .*app startup 6\d{3}ms\)/
  );
});
