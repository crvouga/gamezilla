import { legacyInfisicalStateArgs } from '@libs/infra-shared-ts/legacy-infisical-state';
import {
  initArgs,
  type Target,
  type TofuPaths,
} from '@libs/infra-shared-ts/tofu-command';
import { backupState } from './state-backup';
import { writeLine } from './stdout-line';
import { fail, spawnTool, type ToolResult, tofuInit } from './tofu-process';

function hasLegacyState(preview: ToolResult, stack: Target['stack']): boolean {
  if (preview.status !== 0) {
    if (preview.stderr.startsWith('\nError: No state file was found\n'))
      return false;
    fail(`${stack}: legacy state lookup failed: ${preview.stderr}`);
  }
  if (preview.stdout.trim() === 'Would have removed nothing.') return false;
  if (
    !preview.stdout.split('\n').some((line) => line.startsWith('Would remove '))
  )
    fail(`${stack}: unexpected legacy state preview output`);
  return true;
}

export async function prepareLegacyInfisicalState(input: {
  paths: TofuPaths;
  target: Target;
  env: Record<string, string>;
  apply: boolean;
  local: boolean;
}): Promise<boolean> {
  const { paths, target, env } = input;
  const previewArgs = legacyInfisicalStateArgs(paths, target, 'preview');
  const removeArgs = legacyInfisicalStateArgs(paths, target, 'apply');
  if (previewArgs === null || removeArgs === null) return true;
  if ((await tofuInit(initArgs(paths, target), env)) !== 0)
    fail(`${target.stack}: tofu init failed`);
  const preview = spawnTool('tofu', previewArgs, { env, capture: true });
  if (!hasLegacyState(preview, target.stack)) return true;
  if (!input.apply) return false;
  if (!input.local) await backupState({ target, env });
  const removed = spawnTool('tofu', removeArgs, { env, capture: true });
  if (removed.status !== 0)
    fail(
      `${target.stack}: failed to forget legacy Infisical state: ${removed.stderr}`
    );
  writeLine(`[infra] ${target.stack}: legacy Infisical state forgotten`);
  return true;
}
