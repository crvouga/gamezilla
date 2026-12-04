#!/usr/bin/env bun
// @io-wall-ok filesystem process environment

import {
  copyFileSync,
  existsSync,
  lstatSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { isJsonRecord } from './json-fields';

const REPO_ROOT = join(import.meta.dirname, '../../..');

const HELD: Record<string, string> = {
  swift:
    'kept equal to the Swift the pinned Xcode ships ([vars] xcode_version, docs/POLYGLOT.md)',
};

export const AGENT_SKILLS: readonly string[] = ['ast-grep', 'ast-grep-outline'];

export function skillsUpdateCommand(
  skills: readonly string[]
): readonly string[] {
  return [
    'mise',
    'exec',
    '--',
    'bunx',
    'skills',
    'update',
    ...skills,
    '-p',
    '-y',
  ];
}

export function graphifyInstallCommand(): readonly string[] {
  return [
    'mise',
    'exec',
    '--',
    'bun',
    'run',
    'libs/tools-harness-ts/scripts/graphify-install.ts',
  ];
}

export const BREW_ENV: Readonly<Record<string, string>> = {
  NONINTERACTIVE: '1',
  HOMEBREW_NO_ASK: '1',
  HOMEBREW_NO_ENV_HINTS: '1',
};

export function brewUpgradeCommand(formula: string): readonly string[] {
  return ['brew', 'upgrade', '--yes', formula];
}

export function miseUpgradeCommand(
  tools: readonly string[]
): readonly string[] {
  return ['mise', 'upgrade', '--bump', '--yes', ...tools];
}

export function miseInstallCommand(): readonly string[] {
  return ['mise', 'install', '--yes'];
}

function line(text: string): void {
  process.stdout.write(`${text}\n`);
}

function run(
  cmd: readonly string[],
  extraEnv?: Readonly<Record<string, string>>
): void {
  line(`install-system: $ ${cmd.join(' ')}`);
  const result = Bun.spawnSync([...cmd], {
    cwd: REPO_ROOT,
    stdio: ['inherit', 'inherit', 'inherit'],
    ...(extraEnv === undefined ? {} : { env: { ...process.env, ...extraEnv } }),
  });
  if (result.exitCode !== 0) {
    console.error(`install-system: ERROR: \`${cmd.join(' ')}\` failed`);
    process.exit(result.exitCode ?? 1);
  }
}

function output(cmd: readonly string[]): string | undefined {
  const result = Bun.spawnSync([...cmd], { cwd: REPO_ROOT, stderr: 'pipe' });
  return result.exitCode === 0 ? result.stdout.toString().trim() : undefined;
}

function updateMise(): void {
  const viaBrew =
    output(['brew', '--prefix']) !== undefined &&
    output(['brew', 'list', '--formula', 'mise']) !== undefined;
  if (viaBrew) run(brewUpgradeCommand('mise'), BREW_ENV);
  else run(['mise', 'self-update', '--yes']);
}

function installedMiseTools(): string[] {
  const listed: unknown = JSON.parse(
    output(['mise', 'ls', '--local', '--json']) ?? '{}'
  );
  return Object.keys(isJsonRecord(listed) ? listed : {});
}

function bumpMiseTools(): void {
  const tools = installedMiseTools();
  for (const [tool, reason] of Object.entries(HELD)) {
    if (tools.includes(tool))
      line(`install-system: holding ${tool} — ${reason}`);
  }
  const bump = tools.filter((tool) => !(tool in HELD));
  if (bump.length > 0) run(miseUpgradeCommand(bump));
}

function syncInfisicalCopy(
  path: string,
  pinned: string,
  pinnedReal: string,
  pinnedVersion: string | undefined
): void {
  if (!existsSync(path) || !lstatSync(path).isFile()) return;
  if (realpathSync(path) === pinnedReal) return;
  if (output([path, '--version']) === pinnedVersion) return;
  copyFileSync(pinned, path);
  line(`install-system: ${path} → ${pinnedVersion ?? pinned}`);
}

function infisicalPathEntries(): string[] {
  return (output(['bash', '-c', 'which -a infisical']) ?? '').split('\n');
}

function updateInfisicalCli(): void {
  const pinned = output(['mise', 'which', 'infisical']);
  if (pinned === undefined) {
    console.error('install-system: ERROR: mise installed no infisical');
    process.exit(1);
  }
  const pinnedReal = realpathSync(pinned);
  const pinnedVersion = output([pinned, '--version']);
  const seen = new Set<string>();
  for (const path of infisicalPathEntries()) {
    if (path.length === 0 || seen.has(path)) continue;
    seen.add(path);
    syncInfisicalCopy(path, pinned, pinnedReal, pinnedVersion);
  }
  if (output(['brew', 'list', '--formula', 'infisical']) !== undefined)
    run(brewUpgradeCommand('infisical'), BREW_ENV);
}

function syncPackageManager(): void {
  const bun = output(['mise', 'current', 'bun']);
  if (bun === undefined) {
    console.error('install-system: ERROR: mise pins no bun');
    process.exit(1);
  }
  const path = join(REPO_ROOT, 'package.json');
  const text = readFileSync(path, 'utf8');
  const next = text.replace(
    /"packageManager": "bun@[^"]*"/,
    `"packageManager": "bun@${bun}"`
  );
  if (next !== text) {
    writeFileSync(path, next);
    line(`install-system: packageManager → bun@${bun}`);
  }
}

if (import.meta.main) {
  updateMise();
  bumpMiseTools();
  syncPackageManager();
  run(miseInstallCommand());
  updateInfisicalCli();
  run(['mise', 'exec', '--', 'bun', 'update', '--recursive']);
  run(['mise', 'exec', '--', 'bun', 'install']);
  run(graphifyInstallCommand());
  run(skillsUpdateCommand(AGENT_SKILLS));
  line(
    'install-system: done — commit mise.toml, package.json files, bun.lock and skills-lock.json'
  );
}
