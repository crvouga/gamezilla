// @io-wall-ok process
import { execFile } from 'node:child_process';
import { basename, dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { renameReplacing } from '@pkgs/fs-server-ts/rename-replacing';

export async function archiveVerifySnapshot(root: string): Promise<string> {
  const container = dirname(root);
  const archive = join(container, 'diagnostics.tar.gz');
  const pending = join(container, 'diagnostics.pending.tar.gz');
  await promisify(execFile)(
    'tar',
    [
      '--use-compress-program=gzip -1',
      '-cf',
      basename(pending),
      '--exclude=node_modules',
      '--exclude=.git',
      '--exclude=.turbo/cache',
      '--exclude=.cache/secrets',
      '-C',
      basename(root),
      '.',
    ],
    { cwd: container }
  );
  renameReplacing(pending, archive);
  removeTree(root);
  removeTree(join(container, 'tmp'));
  return archive;
}
