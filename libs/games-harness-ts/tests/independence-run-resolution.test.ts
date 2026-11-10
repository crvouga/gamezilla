import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { RESOLUTION_FLAGS } from './independence/run-flags';

const ROOT = join(import.meta.dir, '../../..');

// regression: independence-run-loses-workspace-aliases
test('an isolated run resolves the workspace imports of a package with its own src tsconfig', async () => {
  // The presence strip sits under `pkgs/collab-ui-client-ts/src/tsconfig.json`.
  const importer = join(
    ROOT,
    'pkgs/collab-ui-client-ts/src/presence-strip/index.tsx'
  );
  const child = Bun.spawn(
    [
      process.execPath,
      ...RESOLUTION_FLAGS,
      '-e',
      `console.log(Bun.resolveSync('@pkgs/ui-root-client-ts/avatar-group', ${JSON.stringify(importer)}))`,
    ],
    { cwd: join(import.meta.dir, '..'), stdout: 'pipe', stderr: 'pipe' }
  );
  const [code, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  expect(code, stderr).toBe(0);
  expect(stdout.trim()).toEndWith(
    'pkgs/ui-root-client-ts/src/avatar-group/index.tsx'
  );
});
