import { expect, test } from 'bun:test';
import { joinSpaceFromLink } from '@libs/spaces-harness-ts/space-link';
import { Handles } from '@libs/test-ids-shared-ts/handles';

/**
 * Bob's browser tab reloads the app when he opens a link: for `bootMs` no
 * shell is painted, then the invitation opens for `openingMs` before Join.
 */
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
      wait: (_state: string, options: { visibleOr?: readonly string[] }) => {
        const wanted = [handle, ...(options.visibleOr ?? [])];
        while (!wanted.some(visible)) now += 100;
        return Promise.resolve();
      },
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
  return {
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
  } as never;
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
