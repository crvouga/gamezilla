#!/usr/bin/env bun
// @io-wall-ok filesystem process
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readlinkSync,
  symlinkSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';

const ROOT = join(import.meta.dirname, '../../..');

export const SKILL_DIR = '.agents/skills/graphify';

export const CLAUDE_SKILL_LINK = '.claude/skills/graphify';

export function graphifyInstallCommand(graphify: string): readonly string[] {
  return [graphify, 'install', '--project', '--platform', 'agents'];
}

export function claudeSkillTarget(): string {
  const depth = dirname(CLAUDE_SKILL_LINK).split('/').length;
  return `${'../'.repeat(depth)}${SKILL_DIR}`;
}

function resolveGraphify(): string | undefined {
  const onPath = Bun.which('graphify');
  if (onPath !== null) return onPath;
  const viaMise = Bun.spawnSync(['mise', 'which', 'graphify'], {
    cwd: ROOT,
    stderr: 'ignore',
  });
  return viaMise.exitCode === 0 ? viaMise.stdout.toString().trim() : undefined;
}

function linkClaudeSkill(): void {
  const link = join(ROOT, CLAUDE_SKILL_LINK);
  const target = claudeSkillTarget();
  if (existsSync(link) || isSymlink(link)) {
    if (isSymlink(link) && slashPath(readlinkSync(link)) === target) return;
    removeTree(link);
  }
  mkdirSync(dirname(link), { recursive: true });
  symlinkSync(target, link);
}

function isSymlink(path: string): boolean {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
}

if (import.meta.main) {
  const graphify = resolveGraphify();
  if (graphify === undefined) {
    process.stdout.write(
      'graphify:install: graphify not installed; run `mise install`\n'
    );
  } else {
    const result = Bun.spawnSync([...graphifyInstallCommand(graphify)], {
      cwd: ROOT,
      stdio: ['inherit', 'inherit', 'inherit'],
    });
    if (result.exitCode !== 0) {
      console.error('graphify:install: ERROR: `graphify install` failed');
      process.exit(result.exitCode ?? 1);
    }
    linkClaudeSkill();
  }
}
