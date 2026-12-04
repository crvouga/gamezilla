import { expect, test } from 'bun:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { modelSourceKey } from '@pkgs/quint-server-ts/model-source';

// regression: quint-draw-cache-ignores-imported-model
test('draw identity includes imported models but excludes unrelated files and checkout paths', () => {
  const roots = [
    mkdtempSync(join(tmpdir(), 'quint-key-')),
    mkdtempSync(join(tmpdir(), 'quint-key-')),
  ];
  try {
    for (const root of roots) {
      writeFileSync(
        join(root, 'events.qnt'),
        'module events { val limit = 1 }'
      );
      writeFileSync(
        join(root, 'model.qnt'),
        'module model { import events.* from "./events" }'
      );
    }
    const path = join(present(roots[0], 'roots[0]'), 'model.qnt');
    const before = modelSourceKey(path);
    expect(
      modelSourceKey(join(present(roots[1], 'roots[1]'), 'model.qnt'))
    ).toBe(before);
    writeFileSync(
      join(present(roots[0], 'roots[0]'), 'unrelated.qnt'),
      'module unrelated {}'
    );
    expect(modelSourceKey(path)).toBe(before);
    writeFileSync(
      join(present(roots[0], 'roots[0]'), 'events.qnt'),
      'module events { val limit = 2 }'
    );
    expect(modelSourceKey(path)).not.toBe(before);
  } finally {
    for (const root of roots) removeTree(root, { whenLocked: 'leave' });
  }
});
