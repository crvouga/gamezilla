import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DRIFT_STOP_SIGNALS } from '@libs/infra-shared-ts/drift-process-policy';

const SCRIPT = join(import.meta.dirname, '../scripts/drift-verify.ts');

test('declared-environment drift interrupts before force-killing the process group', () => {
  const text = readFileSync(SCRIPT, 'utf8');
  const processGroupSignals = [
    ...text.matchAll(
      /signalProcessGroup\(child\.pid, DRIFT_STOP_SIGNALS\[([01])\]\)/g
    ),
  ].map((match) => DRIFT_STOP_SIGNALS[Number(match[1])]);
  expect(processGroupSignals).toEqual(['SIGINT', 'SIGKILL']);
  expect(text).toMatch(
    /process\.kill\(-present\(pid, 'drift process id'\), signal\)/
  );
  expect(text).not.toMatch(/process\.kill\([^)]*['"]SIGKILL['"]\s*\)/);
});
