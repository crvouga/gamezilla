// @io-wall-ok filesystem process environment
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { argumentBatches } from './argument-batches';
import type { WorkspacePackage } from './biome-scope';
import { scopedBiomeConfig, workspaceDeps } from './biome-scope';
import { REPO_ROOT, readChecked, readText } from './lint-package-inputs';
import {
  isBiomeFile,
  isPackageManifest,
  isSolidScope,
} from './lint-package-shapes';
import { tcProject } from './tc-scope';

function run(tool: string, args: readonly string[]): Promise<boolean> {
  return new Promise((resolveRun) => {
    const child = spawn(join(REPO_ROOT, 'node_modules/.bin', tool), args, {
      cwd: REPO_ROOT,
      stdio: 'inherit',
    });
    child.on('error', () => resolveRun(false));
    child.on('close', (code) => resolveRun(code === 0));
  });
}

export function solidTargets(pkg: string): readonly string[] {
  const scope = readChecked(
    'libs/tools-harness-ts/port/solid-scope.json',
    isSolidScope
  );
  return [
    ...scope.dirs,
    ...scope.files,
    ...(scope.reactivityDirs ?? []),
    ...(scope.noDestructureDirs ?? []),
  ].filter((path) => path.startsWith(`${pkg}/`));
}

function workspacePackages(): ReadonlyMap<string, WorkspacePackage> {
  const packages = new Map<string, WorkspacePackage>();
  for (const tier of ['apps', 'libs', 'pkgs']) {
    for (const name of readdirSync(join(REPO_ROOT, tier))) {
      const dir = `${tier}/${name}`;
      const manifest = readText(join(REPO_ROOT, dir, 'package.json'));
      if (manifest === null) continue;
      const parsed: unknown = JSON.parse(manifest);
      if (!isPackageManifest(parsed))
        throw new Error(`${dir}/package.json does not have the expected shape`);
      if (parsed.name === undefined) continue;
      packages.set(parsed.name, { dir, deps: workspaceDeps(parsed) });
    }
  }
  return packages;
}

export type BiomeCheckOptions = {
  readonly scope: string;
  readonly keep: (
    packages: ReadonlyMap<string, WorkspacePackage>
  ) => ReadonlySet<string>;
  readonly flags: readonly string[];
  readonly targets: readonly string[];
  readonly targetDir?: string | undefined;
  readonly files?: readonly string[] | undefined;
};

export async function biomeOk(options: BiomeCheckOptions): Promise<boolean> {
  const { scope, keep, flags, targets, targetDir, files } = options;
  const packages = workspacePackages();
  const pluginScope =
    targetDir !== undefined && files !== undefined
      ? { targetDir, files }
      : undefined;
  const config = scopedBiomeConfig(
    readChecked('biome.json', isBiomeFile),
    [...packages.values()].map((p) => p.dir),
    keep(packages),
    pluginScope
  );
  const configPath = join(REPO_ROOT, `.biome-scope.${scope}.json`);
  writeFileSync(configPath, JSON.stringify(config));
  try {
    let ok = true;
    for (const batch of argumentBatches(targets)) {
      const batchOk = await run('biome', [
        'check',
        '--error-on-warnings',
        `--config-path=${configPath}`,
        ...flags,
        ...batch,
      ]);
      ok = batchOk && ok;
    }
    return ok;
  } finally {
    rmSync(configPath, { force: true });
  }
}

export async function oxlintOk(
  pkg: string,
  targets: readonly string[]
): Promise<boolean> {
  const dir = join(REPO_ROOT, pkg);
  const manifest = readChecked(`${pkg}/package.json`, isPackageManifest);
  const project = tcProject(manifest.scripts?.['tc']);
  const local =
    project === null || existsSync(join(dir, 'tsconfig.json'))
      ? null
      : join(dir, 'jsconfig.json');
  if (local !== null) {
    writeFileSync(local, JSON.stringify({ extends: `./${project}` }));
  }
  try {
    const threads = process.env['VERIFY_LINT_THREADS'];
    return await run('oxlint', [
      '--deny-warnings',
      ...(threads ? [`--threads=${threads}`] : []),
      ...targets,
    ]);
  } finally {
    if (local !== null) rmSync(local, { force: true });
  }
}
