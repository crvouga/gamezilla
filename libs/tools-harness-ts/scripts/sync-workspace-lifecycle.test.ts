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

function expectHooksWired(file: RenderedFile): void {
  if (file.path === 't3.json') return;
  expect(file.path).toBe('.vscode/tasks.json');
  expectVscodeTasks(file.content);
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
