#!/usr/bin/env bun
// @io-wall-ok filesystem process
import {
  accessSync,
  constants,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';

const ROOT = join(import.meta.dirname, '../../..');
const SOURCE_DIR = 'libs/tools-harness-ts/workspace';
const SYNC_COMMAND = 'bun run workspace:sync';

export const HOOKS = ['setup', 'teardown', 'run'] as const;
export type Hook = (typeof HOOKS)[number];

export function hookCommand(hook: Hook): string {
  return `./${SOURCE_DIR}/${hook === 'setup' ? 'prepare' : hook}.sh`;
}

export interface Orchestrator {
  name: string;
  docs: string;
  configPath: string;
  render: (commands: Record<Hook, string>) => unknown;
}

export const ORCHESTRATORS: Orchestrator[] = [
  {
    name: 'T3 Code',
    docs: 'https://github.com/pingdotgg/t3code/blob/main/packages/contracts/src/t3ProjectFile.ts',
    configPath: 't3.json',
    render: (commands) => ({
      $schema: 'https://t3.codes/schema/t3.json',
      defaultThreadEnvMode: 'worktree',
      scripts: [{ name: 'Localhost', command: commands.run, icon: 'play' }],
    }),
  },
  {
    name: 'VS Code',
    docs: 'https://code.visualstudio.com/docs/debugtest/tasks',
    configPath: '.vscode/tasks.json',
    render: (commands) => ({
      version: '2.0.0',
      tasks: HOOKS.map((hook) => ({
        label: `Workspace: ${hook}`,
        type: 'process',
        command: 'bash',
        args: [commands[hook]],
        options: { cwd: '${workspaceFolder}' },
        problemMatcher: [],
      })),
    }),
  },
];

interface GeneratedFile {
  path: string;
  content: string;
}

function renderConfig(config: unknown): string {
  return typeof config === 'string'
    ? config
    : `${JSON.stringify(config, null, 2).replace(/\[\n +("[^\n]+")\n +\]/g, '[$1]')}\n`;
}

export function renderConfigs(
  orchestrators: Orchestrator[] = ORCHESTRATORS
): GeneratedFile[] {
  const commands: Record<Hook, string> = {
    setup: hookCommand('setup'),
    teardown: hookCommand('teardown'),
    run: hookCommand('run'),
  };
  return orchestrators.map((orchestrator) => ({
    path: orchestrator.configPath,
    content: renderConfig(orchestrator.render(commands)),
  }));
}

function verifyHookScripts(errors: string[]): void {
  for (const command of [
    ...HOOKS.map(hookCommand),
    `./${SOURCE_DIR}/bootstrap.sh`,
  ]) {
    const path = command.slice('./'.length);
    try {
      accessSync(join(ROOT, path), constants.X_OK);
    } catch {
      errors.push(`${path}: missing or not executable`);
    }
  }
}

export function syncWorkspaceLifecycle(verify: boolean): {
  errors: string[];
  drift: string[];
} {
  const errors: string[] = [];
  const drift: string[] = [];
  verifyHookScripts(errors);
  for (const file of renderConfigs()) {
    const abs = join(ROOT, file.path);
    const current = existsSync(abs) ? readFileSync(abs, 'utf8') : undefined;
    if (current === file.content) continue;
    drift.push(
      `${file.path} is ${current === undefined ? 'missing' : 'out of date'}`
    );
    if (verify) continue;
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, file.content);
  }
  return { errors, drift };
}

if (import.meta.main) {
  const verify = process.argv.includes('--check');
  const { errors, drift } = syncWorkspaceLifecycle(verify);
  if (errors.length > 0 || (verify && drift.length > 0)) {
    console.error('workspace-lifecycle gate failed:');
    for (const line of [...errors, ...drift]) console.error(`  ${line}`);
    if (verify && drift.length > 0) console.error(`  fix: ${SYNC_COMMAND}`);
    process.exit(1);
  }
  for (const line of drift) process.stdout.write(`synced: ${line}\n`);
  process.stdout.write(`ok: orchestrator configs in sync with ${SOURCE_DIR}\n`);
}
