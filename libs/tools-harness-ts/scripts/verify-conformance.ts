#!/usr/bin/env bun
// @io-wall-ok process

import { closureProblems } from '@pkgs/conformance-shared-ts/closure';

import { readConformanceWorld } from '../conformance/world';

const {
  world,
  manifest,
  specs,
  problems: readProblems,
} = readConformanceWorld();
const problems = [
  ...readProblems,
  ...(world === null ? [] : closureProblems(world)),
];

if (problems.length > 0 || manifest === null) {
  console.error('conformance verification failed — the world is not closed:');
  for (const problem of problems) console.error(`  ${problem}`);
  process.exit(1);
}

const count = (n: number, noun: string): string => `${String(n)} ${noun}`;
process.stdout.write(
  `ok: conformance world is closed (${[
    count(manifest.product.contexts.length, 'contexts'),
    count(manifest.product.capabilities.length, 'capabilities'),
    count(specs.length, 'specs'),
    count(manifest.environments.length, 'environments'),
    count(manifest.product['public contracts'].length, 'public contracts'),
    count(manifest['release gates'].length, 'release gates'),
    count(
      manifest['production readiness'].require.length,
      'readiness requirements'
    ),
  ].join(', ')})\n`
);
