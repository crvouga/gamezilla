import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import { LAYER_PROBES, type Probe } from './import-boundary-layer-probes';
import { POLICY_PROBES } from './import-boundary-policy-probes';

const REPO_ROOT = join(import.meta.dirname, '../../..');

const PROBE_ROOT = mkdtempSync(join(tmpdir(), 'import-boundary-probe-'));

type BiomePlugin = string | { readonly path: string };

type BiomeConfig = {
  readonly plugins: readonly BiomePlugin[];
  readonly [key: string]: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isBiomePlugin(value: unknown): value is BiomePlugin {
  return (
    typeof value === 'string' ||
    (isRecord(value) && typeof value['path'] === 'string')
  );
}

function isBiomeConfig(value: unknown): value is BiomeConfig {
  return (
    isRecord(value) &&
    Array.isArray(value['plugins']) &&
    value['plugins'].every(isBiomePlugin)
  );
}

function probeBiomeConfig(): BiomeConfig {
  const parsed: unknown = JSON.parse(
    readFileSync(join(REPO_ROOT, 'biome.json'), 'utf8')
  );
  if (!isBiomeConfig(parsed)) throw new Error('biome.json has no plugin list');
  const absolute = (path: string): string => slashPath(join(REPO_ROOT, path));
  return {
    ...parsed,
    vcs: { enabled: false },
    files: { includes: ['**'] },
    plugins: parsed.plugins.map((plugin) =>
      typeof plugin === 'string'
        ? absolute(plugin)
        : { ...plugin, path: absolute(plugin.path) }
    ),
  };
}

const VENDOR_PROBES: readonly Probe[] = [
  {
    path: 'libs/zz/src/provision-bucket.ts',
    source:
      'await fetch(`https://api.cloudflare.com/client/v4/accounts/${id}/r2/buckets`, { method: "POST" });',
    message: "Infrastructure is OpenTofu's",
  },
  {
    path: 'libs/zz/src/provision-railway.ts',
    source: "const url = 'https://backboard.railway.com/graphql/v2';",
    message: "Infrastructure is OpenTofu's",
  },
];

const PROBES: readonly Probe[] = [
  ...LAYER_PROBES,
  ...POLICY_PROBES,
  ...VENDOR_PROBES,
];

type Diagnostic = {
  readonly category: string;
  readonly message: string;
  readonly location: { readonly path: string };
};

function isDiagnostic(value: unknown): value is Diagnostic {
  return (
    isRecord(value) &&
    typeof value['category'] === 'string' &&
    typeof value['message'] === 'string' &&
    isRecord(value['location']) &&
    typeof value['location']['path'] === 'string'
  );
}

function parseBiomeReport(stdout: string): readonly Diagnostic[] {
  const report: unknown = JSON.parse(stdout);
  if (!isRecord(report) || !Array.isArray(report['diagnostics']))
    throw new Error('biome lint report has no diagnostics list');
  return report['diagnostics'].filter(isDiagnostic);
}

function writeProbeFiles(): void {
  writeFileSync(
    join(PROBE_ROOT, 'biome.json'),
    JSON.stringify(probeBiomeConfig())
  );
  for (const probe of PROBES) {
    const file = join(PROBE_ROOT, probe.path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, `${probe.source}\n`);
  }
}

function lintProbes(): readonly Diagnostic[] {
  const result = spawnSync(
    join(REPO_ROOT, 'node_modules/.bin/biome'),
    ['lint', '--reporter=json', '--max-diagnostics=none', '.'],
    { cwd: PROBE_ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
  );
  return parseBiomeReport(result.stdout)
    .filter((d) => d.category === 'plugin')
    .map((d) => ({
      ...d,
      location: { ...d.location, path: slashPath(d.location.path) },
    }));
}

describe('import-boundary Grit rules', () => {
  let diagnostics: readonly Diagnostic[] = [];

  beforeAll(() => {
    writeProbeFiles();
    diagnostics = lintProbes();
  }, 60_000);

  afterAll(() => {
    removeTree(PROBE_ROOT, { whenLocked: 'leave' });
  });

  for (const probe of PROBES) {
    const verdict = probe.message === null ? 'allows' : 'reports';
    test(`${verdict} ${probe.path}: ${probe.source}`, () => {
      const hits = diagnostics.filter((d) =>
        d.location.path.endsWith(probe.path)
      );
      if (probe.message === null) {
        expect(hits.map((d) => d.message)).toEqual([]);
        return;
      }
      const reported = hits.map((d) => d.message).join('\n');
      expect(
        reported === ''
          ? `nothing at ${probe.path}; plugin diagnostics at: ${reportedPaths(diagnostics).join(', ')}`
          : reported
      ).toContain(probe.message);
    });
  }

  test('every plugin diagnostic lands on a probe path', () => {
    // regression: import-boundary-probes-miss-windows-paths
    const probePaths = new Set(PROBES.map((probe) => probe.path));
    expect(
      reportedPaths(diagnostics).filter((path) => !probePaths.has(path))
    ).toEqual([]);
  });
});

function reportedPaths(diagnostics: readonly Diagnostic[]): readonly string[] {
  return [...new Set(diagnostics.map((d) => d.location.path))].sort();
}
// regression: flattened-observability-boundary
// regression: domain-pubsub-adapter-import
