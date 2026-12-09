import { expect, test } from 'bun:test';
import { joinSpaceFromLink } from '@libs/spaces-harness-ts/space-link';
import { showSpacesTab } from '@libs/spaces-harness-ts/space-ui';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { fakeProductHarness } from './fake-product-harness';

test('joining a space link already open on the device does not trigger a full openLink reload', async () => {
  const link = '/space/alice';
  let openLinkCalls = 0;
  let joined = false;

  const ui = {
    get: (handle: string) => ({
      isVisible: () => {
        if (handle === Handles.spaceJoin) return Promise.resolve(!joined);
        if (handle === Handles.spacesNeedConnection)
          return Promise.resolve(joined);
        return Promise.resolve(false);
      },
      tap: () => {
        if (handle === Handles.spaceJoin) joined = true;
        return Promise.resolve();
      },
    }),
  };

  const s = fakeProductHarness({
    actors: new Map([
      [
        'bob',
        {
          ui,
          currentPath: () => Promise.resolve(link),
          openLink: () => {
            openLinkCalls += 1;
            return Promise.reject(new Error('net::ERR_INTERNET_DISCONNECTED'));
          },
        },
      ],
    ]),
    session: {
      ports: { ui: { kind: 'bun-webview' } },
      scheduler: {
        virtual: true,
        clock: { now: () => 0 },
        starvedAdvances: () => 0,
      },
      advanceTime: () => Promise.resolve(),
      waitForIdle: () => Promise.resolve(),
    },
  });

  expect(await joinSpaceFromLink(s, 'bob', link, 'observe')).toEqual({
    opened: Handles.spaceJoin,
    afterJoin: Handles.spacesNeedConnection,
  });
  expect(openLinkCalls).toBe(0);
});

test('showSpacesTab dismisses the hosting limit modal before tapping the spaces tab', async () => {
  let modalOpen = true;
  const tapped: string[] = [];
  const dismissHandle = `${Handles.spacesHostingLimit}-dismiss`;

  const ui = {
    get: (handle: string) => ({
      isVisible: () => {
        if (handle === Handles.statusCurrentUser) return Promise.resolve(true);
        if (handle === dismissHandle) return Promise.resolve(modalOpen);
        if (handle === Handles.tabSpaces) return Promise.resolve(true);
        return Promise.resolve(false);
      },
      expect: {
        visible: () => Promise.resolve(),
      },
      wait: () => Promise.resolve(),
      tap: () => {
        if (handle === Handles.tabSpaces && modalOpen) {
          return Promise.reject(
            new Error('solid-dom: element is occluded by a modal scrim')
          );
        }
        tapped.push(handle);
        if (handle === dismissHandle) modalOpen = false;
        return Promise.resolve();
      },
    }),
  };

  const s = fakeProductHarness({
    actors: new Map([['alice', { ui }]]),
    session: {
      ports: { ui: { kind: 'solid-dom' } },
      scheduler: {
        virtual: true,
        clock: { now: () => 0 },
        starvedAdvances: () => 0,
      },
      advanceTime: () => Promise.resolve(),
      waitForIdle: () => Promise.resolve(),
    },
  });

  await showSpacesTab(s, 'alice');
  expect(tapped).toEqual([dismissHandle, Handles.tabSpaces]);
});
