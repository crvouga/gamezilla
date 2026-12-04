// @io-wall-ok filesystem environment process
// @api-wall-ok
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { claimReleaseData } from '@libs/runtime-server-ts/migrate';
import { parseSequence } from '@libs/runtime-server-ts/release-order';

const cacheDir = join(import.meta.dirname, '../.cache');
const sequence = parseSequence(process.env['GITHUB_RUN_NUMBER']);
const outcome = await claimReleaseData(sequence);
mkdirSync(cacheDir, { recursive: true });
writeFileSync(
  join(cacheDir, 'release-data.json'),
  JSON.stringify({ sequence, outcome })
);
process.stdout.write(`release data sequence ${String(sequence)}: ${outcome}\n`);
