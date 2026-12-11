// @io-wall-ok filesystem process
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import { jsonField, jsonStringArray } from './json-fields';
import { renderProofBundleHtml } from './proof-bundle-html';
import {
  assuranceSummary,
  axeSummary,
  conformanceSummary,
  guardrailSummary,
  unusedSummary,
} from './proof-bundle-reports';
import { REPO_ROOT, SPECS_DIR } from './spec-constants';

const EVIDENCE = '.cache/evidence';
const ARCHITECTURE = '.cache/architecture';
const PROOF = '.cache/proof';
const FORMAL_PACKAGES = [
  'pkgs/room-formal-harness-ts',
  'pkgs/db-schema-root-harness-ts',
  'pkgs/db-indexes-formal-harness-ts',
  'libs/game-session-formal-harness-ts',
  'pkgs/matchmaking-formal-harness-ts',
  'pkgs/outbox-formal-harness-ts',
];
const INFRA_MAP = 'libs/infra-shared-ts/.cache/infra-map.html';
const PACKAGE_GRAPH = 'tmp/package-deps-graph.html';

function filesIn(root: string, directory: string): string[] {
  const cwd = join(root, directory);
  if (!existsSync(cwd)) return [];
  return Array.from(
    new Bun.Glob('**/*').scanSync({ cwd, onlyFiles: true }),
    (path) => `${directory}/${slashPath(path)}`
  ).sort();
}

function readJson(root: string, path: string): unknown {
  try {
    return JSON.parse(readFileSync(join(root, path), 'utf8'));
  } catch (error) {
    const code = jsonField(error, 'code');
    if (code === 'ENOENT' || error instanceof SyntaxError) return null;
    throw error;
  }
}

function git(root: string, args: readonly string[]): string | null {
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  return result.status === 0 ? result.stdout : null;
}

function changedSpecs(root: string, baseRef: string): string[] | null {
  const base = git(root, [
    'rev-parse',
    '--verify',
    '--end-of-options',
    `${baseRef}^{commit}`,
  ])?.trim();
  if (!base) return null;
  const common = git(root, ['merge-base', base, 'HEAD'])?.trim();
  if (!common) return null;
  const tracked = git(root, [
    'diff',
    '--name-only',
    '--no-renames',
    '-z',
    common,
    '--',
    SPECS_DIR,
  ]);
  const untracked = git(root, [
    'ls-files',
    '--others',
    '--exclude-standard',
    '-z',
    '--',
    SPECS_DIR,
  ]);
  if (tracked === null || untracked === null) return null;
  return [
    ...new Set(`${tracked}${untracked}`.split('\0').filter(Boolean)),
  ].sort();
}

function countSuffix(files: readonly string[], suffix: string): number {
  return files.filter((file) => file.endsWith(suffix)).length;
}

function collectSpecs(root: string, baseRef: string) {
  const files = filesIn(root, SPECS_DIR);
  return {
    counts: {
      feature: countSuffix(files, '.feature'),
      dmn: countSuffix(files, '.dmn'),
      openSlo: countSuffix(files, '.openslo.yaml'),
    },
    baseRef,
    changed: changedSpecs(root, baseRef),
    report: conformanceSummary(
      readJson(root, '.cache/conformance/report.json')
    ),
  };
}

function collectFormal(root: string, packageDirectory: string) {
  const directory = `${packageDirectory}/formal`;
  const files = filesIn(root, directory);
  return {
    package: packageDirectory.slice(packageDirectory.lastIndexOf('/') + 1),
    tla: countSuffix(files, '.tla'),
    lean: countSuffix(files, '.lean'),
    certificate: assuranceSummary(
      readJson(root, `${directory}/assurance-case.json`)
    ),
  };
}

function collectVisual(root: string) {
  const files = filesIn(root, EVIDENCE);
  return {
    screenshots: files.filter((path) => path.endsWith('.png')),
    videos: files.filter((path) => path.endsWith('.webm')),
    accessibility: files
      .filter((path) => /\/axe\.json$/.test(path))
      .map((path) => ({ path, scans: axeSummary(readJson(root, path)) })),
    missing: files
      .filter((path) => /\/missing\.json$/.test(path))
      .map((path) => ({
        path,
        shots: jsonStringArray(readJson(root, path)) ?? null,
      })),
  };
}

function collectArchitecture(root: string) {
  const graphs = filesIn(root, ARCHITECTURE).filter((path) =>
    /\.(?:html|svg|png|pdf)$/.test(path)
  );
  if (existsSync(join(root, PACKAGE_GRAPH))) graphs.push(PACKAGE_GRAPH);
  return {
    graphs,
    infraMap: existsSync(join(root, INFRA_MAP)) ? INFRA_MAP : null,
    unused: unusedSummary(readJson(root, `${ARCHITECTURE}/unused.json`)),
  };
}

export function collectProofBundle(root: string, baseRef = 'origin/main') {
  return {
    schemaVersion: 1,
    specs: collectSpecs(root, baseRef),
    formal: FORMAL_PACKAGES.map((directory) => collectFormal(root, directory)),
    guardrails: guardrailSummary(
      readJson(root, 'libs/tools-harness-ts/p10-coverage.json')
    ),
    visual: collectVisual(root),
    architecture: collectArchitecture(root),
  };
}

export type ProofBundle = ReturnType<typeof collectProofBundle>;

export function writeProofBundle(root: string, baseRef?: string): ProofBundle {
  const bundle = collectProofBundle(root, baseRef);
  const output = join(root, PROOF);
  mkdirSync(output, { recursive: true });
  writeFileSync(
    join(output, 'manifest.json'),
    `${JSON.stringify(bundle, null, 2)}\n`
  );
  writeFileSync(join(output, 'index.html'), renderProofBundleHtml(bundle));
  return bundle;
}

if (import.meta.main) {
  const { values } = parseArgs({ options: { 'base-ref': { type: 'string' } } });
  writeProofBundle(REPO_ROOT, values['base-ref']);
  process.stdout.write(
    `Proof bundle written to ${PROOF}/index.html and ${PROOF}/manifest.json\n`
  );
}
