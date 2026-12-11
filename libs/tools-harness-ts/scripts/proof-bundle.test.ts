import { expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { type ProofBundle, writeProofBundle } from './proof-bundle';

function fixture(run: (root: string) => void): void {
  const root = mkdtempSync(join(tmpdir(), 'proof-bundle-'));
  try {
    run(root);
  } finally {
    removeTree(root);
  }
}

function file(root: string, path: string, content = ''): void {
  const target = join(root, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content);
}

function json(root: string, path: string, data: unknown): void {
  file(root, path, JSON.stringify(data));
}

function git(root: string, ...args: string[]): void {
  execFileSync('git', args, { cwd: root, stdio: 'pipe' });
}

function commit(root: string, name: string): void {
  git(
    root,
    '-c',
    'user.name=Fixture',
    '-c',
    'user.email=fixture@example.com',
    '-c',
    'commit.gpgSign=false',
    'commit',
    '-qm',
    name
  );
}

function formalFixtures(root: string): void {
  const room = 'pkgs/room-formal-harness-ts/formal';
  const database = 'pkgs/db-schema-root-harness-ts/formal';
  const indexes = 'pkgs/db-indexes-formal-harness-ts/formal';
  const sessions = 'libs/game-session-formal-harness-ts/formal';
  const matchmaking = 'pkgs/matchmaking-formal-harness-ts/formal';
  const outbox = 'pkgs/outbox-formal-harness-ts/formal';
  file(root, `${room}/lean/Authority.lean`);
  file(root, `${room}/tla/Room.tla`);
  file(root, `${database}/tla/Migration.tla`);
  file(root, `${indexes}/lean/indexproofs/plan.lean`);
  file(root, `${indexes}/tla/reconcile.tla`);
  file(root, `${sessions}/lean/sessionproofs/compaction.lean`);
  file(root, `${sessions}/tla/session.tla`);
  file(root, `${matchmaking}/lean/mmproofs/plan.lean`);
  file(root, `${matchmaking}/tla/matchmaking.tla`);
  file(root, `${matchmaking}/tla/partitions.tla`);
  file(root, `${outbox}/lean/outboxproofs/missing.lean`);
  file(root, `${outbox}/tla/delivery.tla`);
  file(root, `${outbox}/tla/rounds.tla`);
  json(root, `${room}/assurance-case.json`, {
    invariants: [
      {
        id: 'ROOM-AUTHORITY',
        claim: 'machine-checked-proof',
        statement: `A & B <script>alert("x")</script> 'quoted'`,
        evidence: [{ kind: 'lean-theorem', name: 'room.authority' }],
        limitations: ['Bounded states & external assumptions'],
      },
    ],
    assumptions: [
      { id: 'GATEWAY', statement: 'Gateway authenticates the actor.' },
    ],
    rawDiff: 'RAW-DIFF-MUST-STAY-OUT',
  });
  json(root, `${database}/assurance-case.json`, {
    invariants: [{ id: 'DB-ATOMICITY', claim: 'bounded-model-checking' }],
  });
}

function reportFixtures(root: string): void {
  json(root, '.cache/conformance/report.json', {
    productConformance: 'pass',
    productionReadiness: 'fail',
    specRevision: 'fixture-revision',
    lines: [
      {
        id: 'gate',
        label: 'Live gate',
        status: 'fail',
        problems: ['Gate evidence missing'],
      },
    ],
    requirements: [
      {
        id: 'PRODUCTION-GATE',
        status: 'fail',
        problems: ['Readiness requirement failed'],
      },
    ],
    rawDiff: 'RAW-DIFF-MUST-STAY-OUT',
  });
  json(root, 'libs/tools-harness-ts/p10-coverage.json', {
    rules: {
      '1': { mechanisms: [{ analyzer: 'P10-1' }, { existing: 'biome.json' }] },
      '2': { gaps: [{ id: 'GAP-2', description: 'No iteration bound' }] },
    },
  });
  json(root, '.cache/architecture/unused.json', {
    issues: [
      {
        file: 'test.ts',
        exports: [{ name: 'unused' }],
        cycles: [[{ name: 'cycle' }]],
      },
    ],
  });
}

function visualFixtures(root: string): void {
  file(root, '.cache/evidence/after/a & b#.png');
  file(root, '.cache/evidence/videos/chess.webm');
  file(root, '.cache/evidence/raw.patch', 'RAW-DIFF-MUST-STAY-OUT');
  file(root, '.cache/architecture/dependency-graph.svg');
  file(root, 'tmp/package-deps-graph.html');
  file(root, 'libs/infra-shared-ts/.cache/infra-map.html');
  json(root, '.cache/evidence/before/axe.json', { homepage: [] });
  json(root, '.cache/evidence/after/axe.json', {
    'a & b#': [{ id: '<color-contrast>', impact: 'serious', nodes: 2 }],
  });
  json(root, '.cache/evidence/after/missing.json', ['Story <missing>']);
}

function expectManifest(bundle: ProofBundle): void {
  expect(bundle.specs.counts).toEqual({ feature: 1, dmn: 1, openSlo: 1 });
  expect(bundle.specs.report).toMatchObject({
    product: 'pass',
    readiness: 'fail',
    checks: 1,
  });
  expect(bundle.formal).toMatchObject([
    { tla: 1, lean: 1, certificate: { claims: [{ id: 'ROOM-AUTHORITY' }] } },
    { tla: 1, lean: 0, certificate: { claims: [{ id: 'DB-ATOMICITY' }] } },
    { package: 'db-indexes-formal-harness-ts', tla: 1, lean: 1 },
    { package: 'game-session-formal-harness-ts', tla: 1, lean: 1 },
    { package: 'matchmaking-formal-harness-ts', tla: 2, lean: 1 },
    { package: 'outbox-formal-harness-ts', tla: 2, lean: 1 },
  ]);
  expect(bundle.guardrails).toMatchObject({
    rules: 2,
    mechanisms: 2,
    analyzers: 1,
    gaps: [{ id: 'GAP-2' }],
  });
  expect(bundle.visual.screenshots).toEqual([
    '.cache/evidence/after/a & b#.png',
  ]);
  expect(bundle.visual.videos).toEqual(['.cache/evidence/videos/chess.webm']);
  expect(bundle.visual.accessibility).toHaveLength(2);
  expect(bundle.visual.missing).toMatchObject([{ shots: ['Story <missing>'] }]);
  expect(bundle.architecture.unused).toMatchObject({
    affectedFiles: 1,
    unusedExports: 1,
    dependencyCycles: 1,
  });
  expect(bundle.architecture.graphs).toEqual([
    '.cache/architecture/dependency-graph.svg',
    'tmp/package-deps-graph.html',
  ]);
  expect(JSON.stringify(bundle)).not.toContain('RAW-DIFF-MUST-STAY-OUT');
}

function expectRenderedProof(html: string): void {
  for (const text of [
    'Gate evidence missing',
    'Readiness requirement failed',
    'fixture-revision',
    'ROOM-AUTHORITY · machine-checked-proof',
    'DB-ATOMICITY · bounded-model-checking',
    'lean-theorem · room.authority',
    'GATEWAY · Gateway authenticates the actor.',
    'Bounded states &amp; external assumptions',
    'A &amp; B &lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &#39;quoted&#39;',
    'Analyzer mechanisms',
    'No iteration bound',
    '<img alt="after/a &amp; b#.png" src="../evidence/after/a%20%26%20b%23.png"',
    'src="../evidence/videos/chess.webm"',
    'before/axe.json · 1 scan · 0 with findings',
    '&lt;color-contrast&gt; · serious · 2 nodes',
    'Story &lt;missing&gt;',
    'href="../architecture/dependency-graph.svg"',
    'href="../../tmp/package-deps-graph.html"',
    'href="../../libs/infra-shared-ts/.cache/infra-map.html"',
  ])
    expect(html).toContain(text);
  expect(html).not.toContain('<script>');
  expect(html).not.toContain('RAW-DIFF-MUST-STAY-OUT');
}

test('writes a manifest and an escaped review page from collected evidence', () => {
  fixture((root) => {
    file(root, 'specs/product/example.feature');
    file(root, 'specs/product/decision.dmn');
    file(root, 'specs/product/delivery.openslo.yaml');
    file(root, 'specs/product/support.yaml');
    formalFixtures(root);
    reportFixtures(root);
    visualFixtures(root);
    const bundle = writeProofBundle(root);
    expectManifest(bundle);
    expect(readFileSync(join(root, '.cache/proof/manifest.json'), 'utf8')).toBe(
      `${JSON.stringify(bundle, null, 2)}\n`
    );
    expectRenderedProof(
      readFileSync(join(root, '.cache/proof/index.html'), 'utf8')
    );
  });
});

test('writes a usable page with missing or malformed optional reports', () => {
  fixture((root) => {
    file(root, '.cache/conformance/report.json', '{');
    file(root, '.cache/evidence/after/axe.json', '{');
    const bundle = writeProofBundle(root, 'missing-ref');
    expect(bundle.specs.counts).toEqual({ feature: 0, dmn: 0, openSlo: 0 });
    expect(bundle.specs).toMatchObject({ changed: null, report: null });
    expect(bundle.formal.every(({ certificate }) => certificate === null)).toBe(
      true
    );
    expect(bundle.guardrails).toBeNull();
    expect(bundle.visual.accessibility).toEqual([
      { path: '.cache/evidence/after/axe.json', scans: null },
    ]);
    expect(bundle.visual.missing).toEqual([]);
    expect(bundle.architecture).toEqual({
      graphs: [],
      infraMap: null,
      unused: null,
    });
    const html = readFileSync(join(root, '.cache/proof/index.html'), 'utf8');
    for (const text of [
      'Conformance report unavailable',
      'Git comparison unavailable',
      'Assurance case unavailable',
      'Coverage report unavailable',
      'Axe report unavailable',
      'No screenshots or recordings available',
      'No dependency graphs or infrastructure map available',
    ])
      expect(html).toContain(text);
  });
});

test('lists committed, edited, deleted, and untracked spec paths since the merge base', () => {
  fixture((root) => {
    git(root, 'init', '-q', '-b', 'original');
    file(root, 'specs/edited.feature', 'original');
    file(root, 'specs/deleted.dmn');
    git(root, 'add', '.');
    commit(root, 'base');
    git(root, 'branch', 'review');
    file(root, 'specs/base-only.feature');
    git(root, 'add', '.');
    commit(root, 'base moved');
    git(root, 'branch', 'fixture-base');
    git(root, 'checkout', '-q', 'review');
    file(root, 'specs/committed.feature');
    git(root, 'add', '.');
    commit(root, 'review changed');
    file(root, 'specs/edited.feature', 'changed');
    git(root, 'rm', '-q', 'specs/deleted.dmn');
    file(root, 'specs/new.openslo.yaml');
    file(root, 'outside.feature');
    expect(writeProofBundle(root, 'fixture-base').specs.changed).toEqual([
      'specs/committed.feature',
      'specs/deleted.dmn',
      'specs/edited.feature',
      'specs/new.openslo.yaml',
    ]);
    expect(
      readFileSync(join(root, '.cache/proof/index.html'), 'utf8')
    ).toContain('specs/deleted.dmn');
  });
});
