import { expect, test } from 'bun:test';
import { join } from 'node:path';

test('a surface keeps its scrollbar gutter on both edges so its content stays centred', async () => {
  const css = await Bun.file(
    join(import.meta.dir, '..', 'src/hosts.css')
  ).text();
  const rule = /\.surfaceScrollShell \.scroll \{([^}]*)\}/.exec(css);
  expect(rule?.[1]).toMatch(/scrollbar-gutter:\s*stable both-edges;/);
});
