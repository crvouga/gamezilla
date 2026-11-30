// @io-wall-ok
/**
 * Rebuild `src/numberlink-tsunagi-catalog.json` from the pinned Tsunagi files.
 *
 *   bun run import:tsunagi            download, verify, write the catalog
 *   bun run import:tsunagi -- --check download, verify, fail if the catalog differs
 *
 * Every download is checked against the SHA-256 pinned in `tsunagi-sources.ts`
 * before it is read, so a changed upstream file stops the run instead of
 * changing the catalog.
 */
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
  console.log(
    'numberlink-tsunagi-catalog.json matches the pinned Tsunagi files'
  );
} else {
  await writeFile(output, built);
  console.log(`wrote ${output}`);
}
