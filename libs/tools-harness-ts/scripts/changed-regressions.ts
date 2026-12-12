// @io-wall-ok filesystem
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { validateRegister } from '../goal/goal-manifest';
import { KNOWN_BUGS_DIR, readKnownBugs } from '../goal/known-bugs';

export function changedRegressionErrors(
  root: string,
  paths: readonly string[]
): readonly string[] {
  const changed = new Set(paths);
  const fixtures = paths.some((path) => path.endsWith('.itf.json'));
  const knownBugs = readKnownBugs(root).filter(
    (bug) =>
      changed.has(bug.regressionTest) ||
      changed.has(`${KNOWN_BUGS_DIR}/${bug.id}.json`) ||
      (fixtures && bug.regressionTest.endsWith('.binding.ts'))
  );
  return validateRegister({
    knownBugs,
    read(path) {
      try {
        return readFileSync(join(root, path), 'utf8');
      } catch {
        return null;
      }
    },
  });
}
