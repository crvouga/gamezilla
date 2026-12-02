import { expect, test } from 'bun:test';
import { createHarnessAppBuilds } from '@libs/harness-ts/app-build';
import {
  launchWebviewActor,
  type WebviewBrowserStorage,
} from '@libs/harness-ts/launch-actor';
import { unwired, unwiredDriver } from './unwired-driver';

const savedGame = '/game-session/pong?seat=left#court';
const invitation = '/space/b20b88cb-801f-4eff-8c09-6e320313e673';

function reopenStorage(opened: string[]): WebviewBrowserStorage {
  return {
    reopenPath: savedGame,
    dataStore: { directory: '/devices/carol' },
    browser: {
      open: ({ initialUrl }) => {
        opened.push(initialUrl);
        return Promise.resolve({
          view: {
            documentControls: unwired,
            readyDocument: unwired,
            loadedUrl: unwired,
            navigate: unwired,
            resize: unwired,
            evaluate: () => Promise.resolve(null),
          },
          driver: unwiredDriver({ launch: () => Promise.resolve() }),
          close: () => Promise.resolve(),
        });
      },
    },
  };
}

// regression: browser-reopen-loads-game-twice
test.each([
  { initialPath: undefined, expected: savedGame },
  { initialPath: invitation, expected: invitation },
])(
  'the browser opens directly at $expected',
  async ({ initialPath, expected }) => {
    const opened: string[] = [];
    await launchWebviewActor({
      ui: { kind: 'bun-webview', webOrigin: 'http://localhost:34305' },
      id: 'carol',
      initialPath,
      harness: {
        appBuilds: createHarnessAppBuilds(),
        clientNamespace: unwired,
      },
      browserStorage: reopenStorage(opened),
    });
    expect(opened).toEqual([`http://localhost:34305${expected}`]);
  }
);
