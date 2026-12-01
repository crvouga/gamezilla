import { expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { commentLocations } from './config-comments';

test('only comments outside TOML, Rego and Grit literals are rejected', () => {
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
      '.gitignore': ['dist', '# remove'],
    };
    for (const [path, lines] of Object.entries(files))
      writeFileSync(join(cwd, path), lines.join('\n'));
    const found = commentLocations(
      Object.keys(files).map((path) => join(cwd, path))
    ).map(({ path, line }) => `${path.slice(cwd.length + 1)}:${String(line)}`);
    expect(found).toEqual([
      'settings.toml:4',
      'settings.toml:7',
      'policy.rego:3',
      'rule.grit:2',
      '.gitignore:2',
    ]);
  } finally {
    removeTree(cwd, { whenLocked: 'leave' });
  }
});
