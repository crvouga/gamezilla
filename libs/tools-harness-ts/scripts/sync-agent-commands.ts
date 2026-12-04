#!/usr/bin/env bun

// @io-wall-ok filesystem process
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { agentTextErrors } from './agent-text';
import { syncAgentMcp } from './sync-agent-mcp';

const ROOT = join(import.meta.dirname, '../../..');

function trackedPaths(root: string): readonly string[] | undefined {
  const listed = spawnSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    { cwd: root, encoding: 'utf8' }
  );
  if (listed.status !== 0) return undefined;
  return listed.stdout.split('\0').filter((path) => path.length > 0);
}

export function syncAgentCommands(_verify: boolean): {
  errors: readonly string[];
  drift: readonly string[];
} {
  const paths = trackedPaths(ROOT);
  if (paths === undefined) {
    return { errors: ['git ls-files failed'], drift: [] };
  }
  const lockPath = join(ROOT, 'skills-lock.json');
  return {
    errors: agentTextErrors(
      paths,
      existsSync(lockPath) ? readFileSync(lockPath, 'utf8') : ''
    ),
    drift: [],
  };
}

if (import.meta.main) {
  const verify = process.argv.includes('--check');
  const { errors, drift } = syncAgentCommands(verify);
  const mcpDrift = syncAgentMcp(verify);
  const reported = [...errors, ...drift, ...mcpDrift];
  const failed =
    errors.length > 0 ||
    drift.length > 0 ||
    (verify && mcpDrift.length > 0);
  if (failed) {
    console.error('agent-commands gate failed:');
    for (const line of reported) console.error(`  ${line}`);
    process.exit(1);
  }
  for (const line of mcpDrift) console.log(`synced: ${line}`);
  console.log('ok: no agent instruction files; MCP servers in every harness');
}
