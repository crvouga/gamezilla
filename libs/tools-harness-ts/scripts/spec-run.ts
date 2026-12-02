#!/usr/bin/env bun
// @io-wall-ok filesystem process environment

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from './spec-constants';
import { specPackages } from './spec-packages';

type Cli = {
  readonly keepGoing: boolean;
  readonly packages: ReadonlySet<string>;
  readonly runnerArgs: readonly string[];
};

type SpecPackage = ReturnType<typeof specPackages>[number];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseCli(argv: readonly string[]): Cli {
  const packages = new Set<string>();
  const runnerArgs: string[] = [];
  let keepGoing = false;
  let packageNamePending = false;
  for (const arg of argv) {
    if (packageNamePending) {
      packages.add(arg);
      packageNamePending = false;
    } else if (arg === '--keep-going') {
      keepGoing = true;
    } else if (arg === '--package') {
      packageNamePending = true;
    } else if (arg.startsWith('--package=')) {
      packages.add(arg.slice('--package='.length));
    } else {
      runnerArgs.push(arg);
    }
  }
  if (packageNamePending) throw new Error('--package needs a workspace name');
  return { keepGoing, packages, runnerArgs };
}

function hasSpecScript(dir: string): boolean {
  const manifest: unknown = JSON.parse(
    readFileSync(join(REPO_ROOT, dir, 'package.json'), 'utf8')
  );
  const scripts = isRecord(manifest) ? manifest['scripts'] : undefined;
  return isRecord(scripts) && scripts['test:spec'] !== undefined;
}

function domainOfPath(arg: string): string | null {
  return (
    /^(?:\.\/)?specs\/([a-z0-9-]+)\/[^/]+\.(?:feature|qnt|dmn|als|openslo\.yaml)$/.exec(
      arg
    )?.[1] ?? null
  );
}

function selectPackages(cli: Cli): readonly SpecPackage[] {
  const discovered = specPackages().filter((pkg) => pkg.specDomains.length > 0);
  const featureDomains = new Set(
    cli.runnerArgs.flatMap((arg) => {
      const domain = domainOfPath(arg);
      return domain === null ? [] : [domain];
    })
  );
  const selected = discovered.filter(
    (pkg) =>
      (cli.packages.size === 0 || cli.packages.has(pkg.name)) &&
      (featureDomains.size === 0 ||
        pkg.specDomains.some((domain) => featureDomains.has(domain)))
  );
  const known = new Set(discovered.map((pkg) => pkg.name));
  const unknown = [...cli.packages].filter((name) => !known.has(name));
  if (unknown.length > 0) {
    throw new Error(
      `unknown spec package${unknown.length === 1 ? '' : 's'}: ${unknown.join(', ')}`
    );
  }
  if (selected.length === 0) throw new Error('no spec packages selected');
  return selected;
}

function runnerArgsFor(cli: Cli, pkg: SpecPackage): string[] {
  return cli.runnerArgs.filter((arg) => {
    const domain = domainOfPath(arg);
    return domain === null || pkg.specDomains.includes(domain);
  });
}

function runSpecPackages(
  selected: readonly SpecPackage[],
  cli: Cli
): number | null {
  let failure: number | null = null;
  for (const pkg of selected) {
    if (!hasSpecScript(pkg.dir)) {
      throw new Error(
        `${pkg.name} runs specDomains but has no test:spec script`
      );
    }
    process.stdout.write(`spec: ${pkg.name}\n`);
    const result = spawnSync(
      'bun',
      ['run', '--filter', pkg.name, 'test:spec', ...runnerArgsFor(cli, pkg)],
      { cwd: REPO_ROOT, env: process.env, stdio: 'inherit' }
    );
    if (result.status !== 0) {
      failure ??= result.status ?? 1;
      if (!cli.keepGoing) break;
    }
  }
  return failure;
}

function main(): void {
  const cli = parseCli(process.argv.slice(2));
  const failure = runSpecPackages(selectPackages(cli), cli);
  if (failure !== null) process.exit(failure);
}

main();
