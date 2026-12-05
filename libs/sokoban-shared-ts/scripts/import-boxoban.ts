// @io-wall-ok filesystem process

import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createGlobalHttpClient } from '@pkgs/http-client-shared-ts/global';
import { buildBoxobanCatalog } from '../src/boxoban-catalog-build';
import { BOXOBAN_SETS, boxobanFileUrl } from '../src/boxoban-sources';
import { sokobanWarehousePacks } from '../src/sokoban-catalog';
import { sokobanStarterPack } from '../src/sokoban-starter-pack';

const output = fileURLToPath(
  new URL('../src/catalog/boxoban.json', import.meta.url)
);
const http = createGlobalHttpClient();

async function download(set: (typeof BOXOBAN_SETS)[number]): Promise<string> {
  const response = await http.fetch(boxobanFileUrl(set));
  if (!response.ok)
    throw new Error(`${set.path}: download failed with ${response.status}`);
  const text = await response.text();
  const digest = createHash('sha256').update(text).digest('hex');
  if (digest !== set.sha256)
    throw new Error(
      `${set.path}: checksum ${digest} is not the pinned ${set.sha256}`
    );
  return text;
}

const texts = new Map<string, string>();
for (const set of BOXOBAN_SETS) texts.set(set.path, await download(set));

const taken = new Set(
  [sokobanStarterPack, ...sokobanWarehousePacks].flatMap((pack) =>
    pack.puzzles.map((puzzle) => puzzle.definition)
  )
);
const built = `${JSON.stringify(buildBoxobanCatalog(texts, taken), null, 2)}\n`;

if (process.argv.includes('--check')) {
  const current = await readFile(output, 'utf8');
  if (current !== built)
    throw new Error(
      'catalog/boxoban.json is not what the pinned files build. Run `bun run import:boxoban` and format the result.'
    );
  process.stdout.write(
    'catalog/boxoban.json matches the pinned Boxoban files\n'
  );
} else {
  await writeFile(output, built);
  process.stdout.write(`wrote ${output}\n`);
}
