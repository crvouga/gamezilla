import { describe, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { jsonField } from './json-fields';
import {
  HOOKS,
  hookCommand,
  ORCHESTRATORS,
  renderConfigs,
} from './sync-workspace-lifecycle';

type RenderedFile = { readonly path: string; readonly content: string };

/** True when no script in the T3 config runs on worktree create or settle, or has a preview URL. */
function hasNoExtraHookFlags(config: unknown): boolean {
  const scripts = jsonField(config, 'scripts');
  return (
    Array.isArray(scripts) &&
    scripts.every(
      (script) =>
        !jsonField(script, 'runOnWorktreeCreate') &&
        !jsonField(script, 'runOnSettle') &&
        jsonField(script, 'previewUrl') === undefined
    )
  );
}

function expectVscodeTasks(content: string): void {
  expect(JSON.parse(content)).toMatchObject({
    tasks: HOOKS.map((hook) => ({ args: [hookCommand(hook)] })),
  });
}

function expectTomlScripts(content: string): void {
  expect(Bun.TOML.parse(content)).toMatchObject({
    scripts: {
      run: hookCommand('run'),
      archive: hookCommand('teardown'),
      run_mode: 'nonconcurrent',
    },
  });
}

function expectEmdashScripts(content: string): void {
  expect(jsonField(JSON.parse(content), 'scripts')).toEqual({
    run: hookCommand('run'),
    teardown: hookCommand('teardown'),
  });
}

function expectCmuxCommands(content: string): void {
  expect(JSON.parse(content)).toMatchObject({
    commands: HOOKS.map((hook) => ({
      command: `cd "$(git rev-parse --show-toplevel)" && ${hookCommand(hook)}`,
    })),
  });
}

function expectRecordHooks(content: string): void {
  const config = JSON.parse(content);
  for (const hook of HOOKS)
    expect(jsonField(config, hook)).toEqual([hookCommand(hook)]);
}

/** Checks one rendered orchestrator config wires every hook to the shared script. */
function expectHooksWired(file: RenderedFile): void {
  if (file.path === 't3.json') return;
  if (file.path === '.vscode/tasks.json')
    return expectVscodeTasks(file.content);
  if (file.path.endsWith('.toml')) return expectTomlScripts(file.content);
  if (file.path === '.emdash.json') return expectEmdashScripts(file.content);
  if (file.path === '.cmux/cmux.json') return expectCmuxCommands(file.content);
  expectRecordHooks(file.content);
}

describe('renderConfigs', () => {
  const files = renderConfigs();

  test('emits one config per orchestrator', () => {
    expect(files.map((file) => file.path)).toEqual(
      ORCHESTRATORS.map((orchestrator) => orchestrator.configPath)
    );
  });

  // regression: workspace-actions-minimal
  test('T3 exposes only the Localhost action', () => {
    const file = files.find((entry) => entry.path === 't3.json');
    expect(file).toBeDefined();
    const config: unknown = JSON.parse(present(file, 'file').content);
    expect(config).toMatchObject({
      defaultThreadEnvMode: 'worktree',
      scripts: [{ name: 'Localhost', command: hookCommand('run') }],
    });
    expect(hasNoExtraHookFlags(config)).toBe(true);
  });

  test('every orchestrator runs the same script for every hook', () => {
    for (const file of files) expectHooksWired(file);
  });
});
