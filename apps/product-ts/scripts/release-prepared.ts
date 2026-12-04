#!/usr/bin/env bun
// @io-wall-ok filesystem process environment
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { releaseOutputLines } from '@libs/infra-server-ts/release-outputs';
import { uploadedRelease } from '@libs/infra-server-ts/worker-deploy';

const lines = releaseOutputLines(
  uploadedRelease(join(import.meta.dirname, '..'))
);
process.stdout.write(`${lines.join('\n')}\n`);
const output = process.env['GITHUB_OUTPUT'];
if (output) appendFileSync(output, `${lines.join('\n')}\n`);
