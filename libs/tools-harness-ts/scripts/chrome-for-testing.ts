// @io-wall-ok process
import { spawnSync } from 'node:child_process';
import {
  CHROME_FOR_TESTING_TOOL,
  chromeForTestingBinary,
} from '@pkgs/ui-testing-bun-webview-server-ts/chrome-for-testing';

function main(): void {
  const where = spawnSync('mise', ['where', CHROME_FOR_TESTING_TOOL], {
    encoding: 'utf8',
  });
  const installDir = where.stdout?.trim() ?? '';
  if (where.status !== 0 || installDir.length === 0)
    throw new Error(
      `${CHROME_FOR_TESTING_TOOL} is not installed: run \`mise install ${CHROME_FOR_TESTING_TOOL}\`.\n${where.stderr ?? ''}`
    );
  process.stdout.write(`${chromeForTestingBinary(installDir)}\n`);
}

if (import.meta.main) main();
