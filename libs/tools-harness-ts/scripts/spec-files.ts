// @io-wall-ok filesystem locale
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { ExtractedStep } from '@pkgs/gherkin-shared-ts/extract';
import { extractSteps } from '@pkgs/gherkin-shared-ts/extract';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import { REPO_ROOT, SPECS_DIR } from './spec-constants';

const MAX_LISTED_ENTRIES = 1 << 22;

type ListItem = { readonly path: string; readonly directory: boolean };

function listEntries(dir: string, suffix: string): ListItem[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((entry): ListItem[] => {
      const path = join(dir, entry.name);
      if (entry.isDirectory())
        return entry.name === 'node_modules' ? [] : [{ path, directory: true }];
      return entry.name.endsWith(suffix) ? [{ path, directory: false }] : [];
    });
}

export function listFiles(
  dir: string,
  suffix: string,
  out: string[] = []
): string[] {
  const pending: ListItem[] = [{ path: dir, directory: true }];
  for (let step = 0; step < MAX_LISTED_ENTRIES; step++) {
    const item = pending.pop();
    if (item === undefined) return out;
    if (item.directory)
      pending.push(...listEntries(item.path, suffix).reverse());
    else out.push(item.path);
  }
  throw new RangeError(
    `listing ${dir} visited more than ${String(MAX_LISTED_ENTRIES)} entries`
  );
}

export function stepFiles(dir: string): readonly string[] {
  return listFiles(join(REPO_ROOT, dir), '.ts')
    .map((file) => slashPath(relative(REPO_ROOT, file)))
    .filter(
      (file) => !file.endsWith('.test.ts') && !file.endsWith('/index.ts')
    );
}

export function readSteps(files: readonly string[]): {
  readonly steps: ExtractedStep[];
  readonly problems: string[];
} {
  const steps: ExtractedStep[] = [];
  const problems: string[] = [];
  for (const file of files) {
    const extracted = extractSteps(
      readFileSync(join(REPO_ROOT, file), 'utf8'),
      file
    );
    steps.push(...extracted.steps);
    problems.push(...extracted.problems);
  }
  return { steps, problems };
}

export function domainSpecPaths(
  domain: string,
  suffix: string
): readonly string[] {
  const dir = join(REPO_ROOT, SPECS_DIR, domain);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(suffix))
    .map((entry) => `${SPECS_DIR}/${domain}/${entry.name}`)
    .sort();
}

export function domainFeaturePaths(domain: string): readonly string[] {
  return domainSpecPaths(domain, '.feature');
}

export function domainModelPaths(domain: string): readonly string[] {
  return domainSpecPaths(domain, '.qnt').filter(
    (path) => !path.endsWith('/events.qnt')
  );
}
