import { describe, expect, spyOn, test } from 'bun:test';
import { join } from 'node:path';
import { planOrNull } from './turbo-ci-plan';
import { projectTurboDryRun } from './turbo-dry-run-projection';

const ROOT = join(import.meta.dirname, '../../..');

function fixtureDryRun() {
  const dryRunJson = JSON.stringify({
    tasks: [
      {
        taskId: '@libs/tools-harness-ts#tc',
        hash: 'h1',
        command: 'bun run tc',
        directory: 'libs/tools-harness-ts',
        dependencies: [],
        inputs: { 'scripts/a.ts': '1' },
        cache: { status: 'MISS' },
      },
      {
        taskId: '@libs/tools-harness-ts#lint',
        hash: 'h2',
        command: 'bun run lint',
        directory: 'libs/tools-harness-ts',
        dependencies: [],
        inputs: { 'scripts/a.ts': '1' },
        cache: { status: 'MISS' },
      },
      {
        taskId: '@apps/product-ts#tc',
        hash: 'h3',
        command: 'bun run tc',
        directory: 'apps/product-ts',
        dependencies: [],
        inputs: { 'src/a.ts': '1' },
        cache: { status: 'MISS' },
      },
      {
        taskId: '@pkgs/ui-testing-bun-webview-server-ts#test',
        hash: 'h4',
        command: 'bun test',
        directory: 'pkgs/ui-testing-bun-webview-server-ts',
        dependencies: [],
        inputs: { 'src/v.ts': '1' },
        cache: { status: 'MISS' },
      },
    ],
    globalCacheInputs: { files: { 'tsconfig.base.json': 'h' } },
  });
  return {
    ...projectTurboDryRun([dryRunJson], ['tsconfig.base.json']),
    outputBytes: dryRunJson.length,
  };
}

describe('turbo-ci-plan honest PR planning', () => {
  test('never drops uncached PR tasks for compute budget and warns on structural deferrals', async () => {
    const writes: string[] = [];
    const spy = spyOn(process.stdout, 'write').mockImplementation((chunk) => {
      writes.push(String(chunk));
      return true;
    });
    try {
      const plan = await planOrNull({
        runArgs: ['run', 'verify:ci'],
        cache: 'local:rw',
        env: {},
        changes: [{ path: 'tsconfig.base.json', deleted: false }],
        root: ROOT,
        captureDryRun: fixtureDryRun,
      });
      expect(plan?.toExecute.map((t) => t.taskId)).toEqual([
        '@libs/tools-harness-ts#tc',
        '@libs/tools-harness-ts#lint',
        '@apps/product-ts#tc',
      ]);
      const output = writes.join('');
      expect(output).not.toContain('outside PR compute budget');
      expect(output).toContain('::warning::');
      expect(output).toContain('@pkgs/ui-testing-bun-webview-server-ts#test');
    } finally {
      spy.mockRestore();
    }
  });
});
