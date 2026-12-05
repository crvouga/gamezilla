import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { jsonField, jsonRecordField, requiredNumber } from './json-fields';
import { specPackages } from './spec-packages';

const REPO_ROOT = join(import.meta.dirname, '../../..');

// regression: split-model-phases-missing-gate
// regression: game-session-induction-task-exceeds-capacity
test('every split model gates all its phases through the selected parent task', () => {
  for (const pkg of specPackages()) {
    const manifest: unknown = JSON.parse(
      readFileSync(join(REPO_ROOT, pkg.dir, 'package.json'), 'utf8')
    );
    const phaseParts = jsonRecordField(manifest, 'phaseParts');
    if (phaseParts === undefined) continue;
    const config: unknown = JSON.parse(
      readFileSync(join(REPO_ROOT, pkg.dir, 'turbo.json'), 'utf8')
    );
    const tasks = jsonRecordField(config, 'tasks');
    for (const part of Object.keys(phaseParts)) {
      const count = requiredNumber(phaseParts, part);
      const parent = `verify:models:${part}`;
      const task = jsonRecordField(tasks, parent);
      expect(jsonField(task, 'dependsOn'), `${pkg.name}#${parent}`).toEqual(
        Array.from({ length: count }, (_, index) => `${parent}:${index}`)
      );
      expect(jsonField(task, 'cache')).toBe(false);
    }
  }
});
