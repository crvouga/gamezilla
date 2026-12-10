import { expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { configCommentViolations } from './config-comments';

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
      'cli.py': [
        '#!/usr/bin/env python3',
        'print("# literal") # remove',
        "text = '''",
        '# inside',
        "'''",
      ],
    };
    for (const [path, lines] of Object.entries(files))
      writeFileSync(join(cwd, path), lines.join('\n'));
    expect(
      configCommentViolations(Object.keys(files), cwd).map(
        ({ path, line }) => `${path}:${line}`
      )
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

test('generated markers and specs directory are skipped while .agents is flagged', () => {
  const cache = join(import.meta.dirname, '../.cache');
  mkdirSync(cache, { recursive: true });
  const cwd = mkdtempSync(join(cache, 'config-comments-'));
  try {
    mkdirSync(join(cwd, '.codex'));
    mkdirSync(join(cwd, '.agents'));
    mkdirSync(join(cwd, 'specs'));
    writeFileSync(join(cwd, '.codex/config.toml'), '# END serena\n# stray\n');
    writeFileSync(join(cwd, '.agents/skip.toml'), '# flagged\n');
    writeFileSync(join(cwd, 'specs/ignored.toml'), '# ignored specs\n');
    writeFileSync(join(cwd, '.gitignore'), 'dist\n# remove\n');
    expect(
      configCommentViolations(
        [
          '.codex/config.toml',
          '.agents/skip.toml',
          'specs/ignored.toml',
          '.gitignore',
        ],
        cwd
      )
    ).toEqual([
      { path: '.codex/config.toml', line: 2 },
      { path: '.agents/skip.toml', line: 1 },
      { path: '.gitignore', line: 2 },
    ]);
  } finally {
    removeTree(cwd, { whenLocked: 'leave' });
  }
});
