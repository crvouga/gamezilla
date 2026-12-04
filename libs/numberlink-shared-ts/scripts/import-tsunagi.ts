// @io-wall-ok filesystem process

import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createGlobalHttpClient } from '@pkgs/http-client-shared-ts/global';
import { numberlinkCatalogPacks } from '../src/numberlink-catalog';
import { buildTsunagiCatalog } from '../src/tsunagi-catalog-build';
import { boardSymmetryKey } from '../src/tsunagi-import';
import { TSUNAGI_SIZES, tsunagiFileUrl } from '../src/tsunagi-sources';

const output = fileURLToPath(
  new URL('../src/numberlink-tsunagi-catalog.json', import.meta.url)
);
const http = createGlobalHttpClient();

async function download(file: (typeof TSUNAGI_SIZES)[number]): Promise<string> {
  const response = await http.fetch(tsunagiFileUrl(file));
  if (!response.ok)
    throw new Error(`${file.path}: download failed with ${response.status}`);
  const text = await response.text();
  const digest = createHash('sha256').update(text).digest('hex');
  if (digest !== file.sha256)
    throw new Error(
      `${file.path}: checksum ${digest} is not the pinned ${file.sha256}`
    );
  return text;
}

const texts = new Map<string, string>();
for (const file of TSUNAGI_SIZES) texts.set(file.path, await download(file));

const taken = new Set(
  numberlinkCatalogPacks.flatMap((pack) =>
    pack.puzzles.flatMap((puzzle) => {
      const key = boardSymmetryKey(puzzle.definition);
      return key === null ? [] : [key];
    })
  )
);
const built = `${JSON.stringify(buildTsunagiCatalog(texts, taken), null, 2)}\n`;

if (process.argv.includes('--check')) {
  const current = await readFile(output, 'utf8');
  if (current !== built)
    throw new Error(
      'numberlink-tsunagi-catalog.json is not what the pinned files build. Run `bun run import:tsunagi` and format the result.'
    );
  process.stdout.write(
    'numberlink-tsunagi-catalog.json matches the pinned Tsunagi files\n'
  );
} else {
  await writeFile(output, built);
  process.stdout.write(`wrote ${output}\n`);
}
