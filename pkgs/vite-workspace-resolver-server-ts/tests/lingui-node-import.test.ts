import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

// regression: lingui-stack-trace-node-import
test('Node can import the public Lingui plugin used by the production Vite build', () => {
  const result = spawnSync(
    'node',
    [
      '--input-type=module',
      '-e',
      "const plugin = await import('@pkgs/vite-workspace-resolver-server-ts/lingui-macro'); if (typeof plugin.linguiMacro !== 'function') process.exit(1);",
    ],
    { cwd: resolve(import.meta.dirname, '..'), encoding: 'utf8' }
  );
  expect(result.status, result.stderr).toBe(0);
});
