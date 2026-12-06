#!/usr/bin/env bun

// @io-wall-ok filesystem process
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { ALLOWED_MARKDOWN_BYTES, agentTextErrors } from './agent-text';
import { syncAgentMcp } from './sync-agent-mcp';

const ROOT = join(import.meta.dirname, '../../..');

export function trackedPaths(root = ROOT): readonly string[] | undefined {
  const listed = spawnSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
  );
  if (listed.status !== 0) return undefined;
  return listed.stdout
    .split('\0')
    .filter((path) => path.length > 0 && existsSync(join(root, path)));
}

function allowedMarkdownSizes(root: string): ReadonlyMap<string, number> {
  const sizes = new Map<string, number>();
  for (const path of Object.keys(ALLOWED_MARKDOWN_BYTES)) {
    const full = join(root, path);
    if (existsSync(full)) sizes.set(path, statSync(full).size);
  }
  return sizes;
}

export function syncAgentCommands(
  _verify: boolean,
  paths = trackedPaths(ROOT)
): {
  errors: readonly string[];
  drift: readonly string[];
} {
  if (paths === undefined) {
    return { errors: ['git ls-files failed'], drift: [] };
  }
  const lockPath = join(ROOT, 'skills-lock.json');
  return {
    errors: agentTextErrors(
      paths,
      existsSync(lockPath) ? readFileSync(lockPath, 'utf8') : '',
      allowedMarkdownSizes(ROOT)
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
    errors.length > 0 || drift.length > 0 || (verify && mcpDrift.length > 0);
  if (failed) {
    console.error('unstructured-text gate failed:');
    for (const line of reported) console.error(`  ${line}`);
    process.exit(1);
  }
  for (const line of mcpDrift) process.stdout.write(`synced: ${line}\n`);
  process.stdout.write(
    'ok: no forbidden unstructured text; MCP servers in every harness\n'
  );
}
