#!/usr/bin/env bun
// @io-wall-ok filesystem environment
import { appendFileSync } from 'node:fs';
import { dataOutputLines } from '@libs/infra-server-ts/release-outputs';

const lines = dataOutputLines('applied');
console.log(lines.join('\n'));
const output = process.env['GITHUB_OUTPUT'];
if (output) appendFileSync(output, `${lines.join('\n')}\n`);
