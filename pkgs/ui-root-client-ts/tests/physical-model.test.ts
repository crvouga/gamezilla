import { describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import { SURFACE_ROLES } from '@pkgs/ui-root-shared-ts/shadows';

const PACKAGE = join(import.meta.dir, '..');

async function read(name: string): Promise<string> {
  return Bun.file(join(PACKAGE, name)).text();
}

describe('the physical model', () => {
  test('the README documents every surface role with its finishes and elevations', async () => {
    const readme = await read('README.md');
    for (const [name, role] of Object.entries(SURFACE_ROLES)) {
      const row = readme
        .split('\n')
        .find((line) => line.startsWith(`| \`${name}\` |`));
      expect(row, `README row for ${name}`).toBeDefined();
      for (const elevation of role.elevations) {
        expect(row).toContain(`\`${elevation}\``);
      }
    }
  });

  test('every solid tag is molded in a finish that keeps its label readable', async () => {
    const skin = await read('skin.css');
    const intents = [
      ...skin.matchAll(
        /\.badge\[data-intent="(\w+)"\]\[data-tone="solid"\] \{([^}]*)\}/g
      ),
    ];
    expect(intents.map((match) => match[1]).sort()).toEqual([
      'brand',
      'destructive',
      'info',
      'neutral',
      'reward',
      'success',
      'warning',
    ]);
    for (const [, intent, body] of intents) {
      expect(body, `${intent} badge`).toMatch(
        /background-image: var\(--ui-finish-(?:piece|action-[a-z]+)\);/
      );
      expect(body, `${intent} badge`).not.toMatch(/background:/);
    }
    expect(skin).toMatch(
      /\.badge\[data-tone="solid"\] \{\s*box-shadow: var\(--ui-elev-piece\);/
    );
  });

  test('no stylesheet outside the tokens draws an outline at a literal width', async () => {
    for (const name of ['skin.css', 'skin-keys.css', 'src/hosts.css']) {
      const css = await read(name);
      expect(css, name).not.toMatch(/box-shadow:[^;]*\b0 0 0 \d+px/);
    }
  });
});
