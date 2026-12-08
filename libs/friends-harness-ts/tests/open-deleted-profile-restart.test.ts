import { expect, test } from 'bun:test';
import { openDeletedProfile } from '@libs/friends-harness-ts/deleted-device';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { Handles } from '@libs/test-ids-shared-ts/handles';

const MAX_SHELL_STEPS = 200;

function isObject(value: unknown): value is object {
  return typeof value === 'object' && value !== null;
}

function isProductHarness(candidate: unknown): candidate is ProductHarness {
  return (
    isObject(candidate) &&
    'actors' in candidate &&
    candidate.actors instanceof Map &&
    'session' in candidate &&
    isObject(candidate.session)
  );
}

type ReloadProbe = {
  now: number;
  openedAt: number | null;
  seenTimeoutMs: number | undefined;
  shellVisibleAtCheck: boolean;
};

function reloadingUi(probe: ReloadProbe) {
  const isShellReady = () =>
    probe.openedAt !== null && probe.now - probe.openedAt >= 6_000;
  return {
    get: (handle: string) => ({
      isVisible: () =>
        Promise.resolve(
          handle === Handles.statusCurrentUser ? isShellReady() : false
        ),
      wait: (
        _state: string,
        options?: { readonly visibleOr?: readonly string[] }
      ) => {
        const targets = [handle, ...(options?.visibleOr ?? [])];
        if (targets.includes(Handles.statusCurrentUser)) {
          for (
            let step = 0;
            step < MAX_SHELL_STEPS && !isShellReady();
            step += 1
          ) {
            probe.now += 100;
          }
        }
        return Promise.resolve();
      },
      expect: {
        visible: (options?: { readonly timeoutMs?: number }) => {
          probe.seenTimeoutMs = options?.timeoutMs;
          probe.shellVisibleAtCheck = isShellReady();
          if (!probe.shellVisibleAtCheck) {
            return Promise.reject(
              new Error('Timed out after 5000ms waiting for visible')
            );
          }
          return Promise.resolve();
        },
      },
    }),
  };
}

function reloadingDeletedProfileHarness() {
  const probe: ReloadProbe = {
    now: 0,
    openedAt: null,
    seenTimeoutMs: undefined,
    shellVisibleAtCheck: false,
  };
  const ui = reloadingUi(probe);
  const candidate: unknown = {
    actors: new Map([
      [
        'bob',
        {
          id: 'bob',
          ui,
          openLink: () => {
            probe.openedAt = probe.now;
            return Promise.resolve();
          },
        },
      ],
    ]),
    harness: {},
    probes: { snapshot: null },
    runtime: {},
    session: {
      ports: { ui: { kind: 'bun-webview' } },
      scheduler: {
        virtual: true,
        clock: { now: () => probe.now },
        starvedAdvances: () => 0,
      },
      advanceTime: (ms: number) => {
        probe.now += ms;
        return Promise.resolve();
      },
      waitForIdle: () => Promise.resolve(),
    },
  };
  if (!isProductHarness(candidate))
    throw new Error('fake harness missing required fields');
  return { s: candidate, probe };
}

test('openDeletedProfile waits for browser restart before checking the deleted-profile notice', async () => {
  const { s, probe } = reloadingDeletedProfileHarness();
  await Promise.resolve(openDeletedProfile.act(s, 'bob', 'account-deleted-1'));
  expect(probe.shellVisibleAtCheck).toBe(true);
  expect(probe.seenTimeoutMs).toBeGreaterThanOrEqual(15_000);
});
