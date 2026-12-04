#!/usr/bin/env bun

// @io-wall-ok process environment

import { join } from 'node:path';
import { bootLocalhostStack } from './boot-stack';
import { removeManifest } from './manifest';
import { runSpecSuites } from './spec-suites';
import { parseStackOptions } from './stack-options';
import {
  announcePartition,
  planPartition,
  runStackShard,
} from './stack-shard-run';
import { stackSuiteArgs } from './stack-suite-args';

const REPO_ROOT = join(import.meta.dir, '../../..');

async function runStackTests(argv: readonly string[]): Promise<number> {
  const args = stackSuiteArgs(argv);
  const planned = args.suite.length > 0 ? null : planPartition(process.env);
  if (planned !== null) announcePartition(planned, process.env);
  if (planned?.runs.length === 0) return 0;

  const options = parseStackOptions([
    ...args.stack,
    '--frozen-web',
    '--test-hooks',
  ]);
  const stack = await bootLocalhostStack(options, false, 'isolated');
  process.stdout.write(`[stack] ${stack.manifestPath}\n`);

  try {
    const env = {
      ...process.env,
      HARNESS_MODE: 'stack',
      HARNESS_WITH_DOM: '0',
      LOCALHOST_STACK_MANIFEST: stack.manifestPath,
    };
    return planned === null
      ? await runSpecSuites(env, args.suite)
      : await runStackShard(env, planned);
  } finally {
    await stack.stop();
    removeManifest(REPO_ROOT, options.instanceId);
  }
}

process.exit(await runStackTests(process.argv.slice(2)));
