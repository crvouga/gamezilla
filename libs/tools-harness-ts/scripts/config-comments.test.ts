import { expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';

test('only comments outside TOML, Rego, Grit and Python literals are rejected', () => {
  const cache = join(import.meta.dirname, '../.cache');
  mkdirSync(cache, { recursive: true });
  const cwd = mkdtempSync(join(cache, 'config-comments-'));
  try {
    const files = {
      'settings.toml': [
        'basic = "quoted \\"#\\""',
        "literal = '''",
        '# text',
        "''''' # remove",
        'multi = """# start',
        'escaped \\" and "" adjacent quotes',
        'end""""" # remove',
      ],
      'policy.rego': ['package p', 'a := `one', '# two` # remove'],
      'rule.grit': ['language js', '`"// literal"` /* remove */'],
      'cli.py': ['#!/usr/bin/env python3', 'print("# literal") # remove'],
    };
    for (const [path, lines] of Object.entries(files))
      writeFileSync(join(cwd, path), lines.join('\n'));
    const run = spawnSync(
      Bun.which('python3') ?? 'python',
      [join(import.meta.dirname, 'config-comments.py'), ...Object.keys(files)],
      { cwd, encoding: 'utf8' }
    );
    expect(run.status).toBe(1);
    expect(
      run.stderr
        .trim()
        .split('\n')
        .map((line) => line.split(': ').at(0))
    ).toEqual([
      'settings.toml:4',
      'settings.toml:7',
      'policy.rego:3',
      'rule.grit:2',
      'cli.py:2',
    ]);
  } finally {
    removeTree(cwd, { whenLocked: 'leave' });
  }
});
