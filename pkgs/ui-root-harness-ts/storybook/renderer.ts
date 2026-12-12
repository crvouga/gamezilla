// @io-wall-ok process
import { spawnSync } from 'node:child_process';
import {
  CHROME_FOR_TESTING_TOOL,
  chromeForTestingBinary,
} from '@pkgs/ui-testing-bun-webview-server-ts/chrome-for-testing';

const chromeDirectory = spawnSync('mise', ['where', CHROME_FOR_TESTING_TOOL], {
  encoding: 'utf8',
});
if (chromeDirectory.status !== 0)
  throw new Error(
    'Install the pinned renderer with mise install http:chrome-for-testing'
  );
export const executablePath = chromeForTestingBinary(
  chromeDirectory.stdout.trim()
);
