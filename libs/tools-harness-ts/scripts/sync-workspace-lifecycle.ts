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

function commandArrays(commands: Record<Hook, string>): Record<Hook, string[]> {
  return {
    setup: [commands.setup],
    teardown: [commands.teardown],
    run: [commands.run],
  };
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
    name: 'Emdash',
    docs: 'https://emdash.com/docs/project-config',
    configPath: '.emdash.json',
    render: (commands) => ({
      scripts: { teardown: commands.teardown, run: commands.run },
    }),
  },
  {
    name: 'cmux',
    docs: 'https://cmux.com/docs/custom-commands',
    configPath: '.cmux/cmux.json',
    render: (commands) => ({
      commands: HOOKS.map((hook) => ({
        name:
          hook === 'setup'
            ? 'Set up project'
            : hook === 'run'
              ? 'Run project'
              : 'Stop project',
        command: `cd "$(git rev-parse --show-toplevel)" && ${commands[hook]}`,
      })),
    }),
  },
  {
    name: 'Conductor',
    docs: 'https://www.conductor.build/docs/reference/scripts',
    configPath: '.conductor/settings.toml',
    render: (commands) =>
      [
        '"$schema" = "https://conductor.build/schemas/settings.repo.schema.json"',
        '',
        '[scripts]',
        `setup = ${JSON.stringify(commands.setup)}`,
        `run = ${JSON.stringify(commands.run)}`,
        `archive = ${JSON.stringify(commands.teardown)}`,
        'run_mode = "nonconcurrent"',
        '',
      ].join('\n'),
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
  {
    name: 'Superset',
    docs: 'https://docs.superset.sh/setup-teardown-scripts',
    configPath: '.superset/config.json',
    render: commandArrays,
  },
  {
    name: 'super.engineering',
    docs: 'https://super.engineering/docs/project-config-and-scripts/',
    configPath: '.super.engineering/config.json',
    render: commandArrays,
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
