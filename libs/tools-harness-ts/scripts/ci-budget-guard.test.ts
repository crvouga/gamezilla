import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  AUTHORIZATION_LABEL,
  authorizedByAdmin,
  BUDGET_FILE,
  guardViolations,
  type HeadCommit,
  isProtected,
  type LabelEvent,
  PROTECTED_PATHS,
} from './ci-budget-guard';
import { runGuard } from './ci-budget-guard-cli';
import { type CiBudgets, parseCiBudgets } from './ci-budgets';
import { type Draft, editBudgets, stageOf } from './ci-budgets-fixture';
import type { WorkflowSources } from './workflow-budget-policy';

const ROOT = join(import.meta.dirname, '../../..');
const TEXT = readFileSync(join(ROOT, BUDGET_FILE), 'utf8');
const BASE: CiBudgets = parseCiBudgets(TEXT);

function workflows(): WorkflowSources {
  const dir = join(ROOT, '.github/workflows');
  return Object.fromEntries(
    readdirSync(dir)
      .filter((file) => file.endsWith('.yml'))
      .map((file) => [file, readFileSync(join(dir, file), 'utf8')])
  );
}

function headWith(change: (draft: Draft<CiBudgets>) => void): CiBudgets {
  return editBudgets(change);
}

function check(options: {
  head?: CiBudgets;
  changedFiles?: string[];
  authorized?: boolean;
}): string {
  return guardViolations({
    base: BASE,
    head: options.head ?? BASE,
    changedFiles: options.changedFiles ?? [],
    headWorkflows: workflows(),
    authorized: options.authorized ?? false,
  }).join('\n');
}

describe('guarding a pull request', () => {
  test('an unrelated change passes', () => {
    expect(check({ changedFiles: ['apps/x/src/a.ts'] })).toBe('');
  });

  test('tightening a ceiling passes without authorization', () => {
    const head = headWith((d) => {
      stageOf(d, 'pr').ceilingSeconds = 115;
      stageOf(d, 'pr').stopSeconds = 105;
    });
    const problems = guardViolations({
      base: BASE,
      head,
      changedFiles: [BUDGET_FILE],
      headWorkflows: workflows(),
      authorized: false,
    }).filter((problem) => problem.includes('ceiling rose'));
    expect(problems).toEqual([]);
  });

  test('raising a ceiling is refused', () => {
    const head = headWith((d) => {
      stageOf(d, 'release').ceilingSeconds = 600;
    });
    const problems = check({ head, changedFiles: [BUDGET_FILE] });
    expect(problems).toContain('release ceiling rose from 300 to 600');
    expect(problems).toContain(AUTHORIZATION_LABEL);
    expect(problems).toContain('exceeds the mandated 300s');
  });
});

describe('guarding a pull request: label and ruleset edits', () => {
  test('editing the enforcement code needs the label', () => {
    const problems = check({
      changedFiles: ['libs/tools-harness-ts/scripts/ci-watchdog.ts'],
    });
    expect(problems).toContain('is budget enforcement');
  });

  test('editing a required check of the main ruleset needs the label', () => {
    const problems = check({
      changedFiles: [
        'libs/infra-shared-ts/tofu/modules/repository/required-checks/budget-guard.json',
      ],
    });
    expect(problems).toContain('is budget enforcement');
  });

  // regression: guard-judges-authorized-decision-by-old-policy
  test('an authorized decision is judged by the head tests, not by the base policy it replaces', () => {
    const head = headWith((d) => {
      stageOf(d, 'release').ceilingSeconds = 600;
      d.stages['scanning'] = {
        targetSeconds: { min: 1, max: 2 },
        ceilingSeconds: 3,
        cancelOnBreach: true,
        workflows: [{ file: 'codeql' }],
      };
    });
    expect(check({ head, changedFiles: [BUDGET_FILE], authorized: true })).toBe(
      ''
    );
    expect(check({ head, changedFiles: [BUDGET_FILE] })).toContain(
      'release ceiling rose'
    );
  });

  test('a head that drops a workflow from every stage is refused', () => {
    const head = headWith((d) => {
      stageOf(d, 'reporting').workflows = stageOf(
        d,
        'reporting'
      ).workflows.filter(isNotWatchdog);
    });
    const problems = check({ head, changedFiles: [BUDGET_FILE] });
    expect(problems).toContain('reporting no longer covers ci-watchdog.yml');
    expect(problems).toContain('ci-watchdog.yml: belongs to no CI stage');
  });
});

const isNotWatchdog = (binding: { file: string }): boolean =>
  binding.file !== 'ci-watchdog.yml';

function signed(
  committedAt: string,
  overrides: Partial<HeadCommit> = {}
): HeadCommit {
  return {
    committedAt,
    verified: true,
    reason: 'valid',
    committer: 'owner',
    author: 'owner',
    ...overrides,
  };
}

const admins = new Set(['owner']);
const label = (event: string, actor: string, at: string): LabelEvent => ({
  event,
  actor,
  at,
});

describe('who may authorize', () => {
  test('an administrator labeling after the head commit authorizes', () => {
    expect(
      authorizedByAdmin({
        events: [label('labeled', 'owner', '2026-12-01T10:05:00Z')],
        adminActors: admins,
        head: signed('2026-12-01T10:00:00Z'),
      })
    ).toBe(true);
  });

  test('someone without admin permission does not', () => {
    expect(
      authorizedByAdmin({
        events: [label('labeled', 'agent', '2026-12-01T10:05:00Z')],
        adminActors: admins,
        head: signed('2026-12-01T10:00:00Z'),
      })
    ).toBe(false);
  });

  test('a push after the label lapses the authorization', () => {
    expect(
      authorizedByAdmin({
        events: [label('labeled', 'owner', '2026-12-01T10:05:00Z')],
        adminActors: admins,
        head: signed('2026-12-01T10:06:00Z'),
      })
    ).toBe(false);
  });

  test('removing the label revokes it', () => {
    expect(
      authorizedByAdmin({
        events: [
          label('labeled', 'owner', '2026-12-01T10:05:00Z'),
          label('unlabeled', 'owner', '2026-12-01T10:07:00Z'),
        ],
        adminActors: admins,
        head: signed('2026-12-01T10:00:00Z'),
      })
    ).toBe(false);
  });
});

describe('who may authorize: lapses and revocation', () => {
  test.each([
    ['an unsigned head commit', { verified: false, reason: 'unsigned' }],
    [
      "a commit GitHub signed on a token holder's behalf",
      { committer: 'web-flow' },
    ],
    ['a commit an agent authored', { author: 'agent' }],
    ['a signature that does not validate', { reason: 'bad_signature' }],
  ])('%s does not authorize even with the label', (_name, overrides) => {
    expect(
      authorizedByAdmin({
        events: [label('labeled', 'owner', '2026-12-01T10:05:00Z')],
        adminActors: admins,
        head: signed('2026-12-01T10:00:00Z', overrides),
      })
    ).toBe(false);
  });

  test('no label means no authorization', () => {
    expect(
      authorizedByAdmin({
        events: [],
        adminActors: admins,
        head: signed('2026-12-01T10:00:00Z'),
      })
    ).toBe(false);
  });
});

describe('protected paths', () => {
  test('every protected file exists, so a rename cannot unprotect it', () => {
    for (const path of PROTECTED_PATHS) {
      expect(
        readdirSync(join(ROOT, path.endsWith('/') ? path : join(path, '..')))
          .length
      ).toBeGreaterThan(0);
      if (!path.endsWith('/'))
        expect(readFileSync(join(ROOT, path), 'utf8').length).toBeGreaterThan(
          0
        );
    }
  });

  test('prefixes protect everything beneath them', () => {
    expect(
      isProtected(
        'libs/infra-shared-ts/tofu/modules/repository/required-checks/x.json'
      )
    ).toBe(true);
    expect(
      isProtected('libs/infra-shared-ts/tofu/modules/repository/main.tf')
    ).toBe(false);
  });
});

describe('the pull request run', () => {
  test('reads the head through the API and judges it', () => {
    const calls: string[] = [];
    const wf = workflows();
    const violations = runGuard({
      repo: 'o/r',
      pull: '7',
      headSha: 'abc',
      base: BASE,
      gh: (args) => {
        const joined = args.join(' ');
        calls.push(joined);
        if (joined.includes('/pulls/7/files')) return `${BUDGET_FILE}\n`;
        if (joined.includes('contents/.github/workflows?ref=abc'))
          return Object.keys(wf).join('\n');
        if (joined.includes('contents/.github/workflows/'))
          return wf[joined.split('/workflows/')[1]?.split('?')[0] ?? ''] ?? '';
        if (joined.includes(`contents/${BUDGET_FILE}`))
          return JSON.stringify(
            headWith((d) => {
              stageOf(d, 'pr').ceilingSeconds = 240;
            })
          );
        if (joined.includes('/issues/7/events')) return '';
        if (joined.includes('/commits/abc'))
          return JSON.stringify({
            committedAt: '2026-12-01T10:00:00Z',
            verified: false,
            reason: 'unsigned',
          });
        return '';
      },
    });
    expect(violations.join('\n')).toContain('pr ceiling rose from 120 to 240');
    expect(calls.some((c) => c.includes('/issues/7/events'))).toBe(true);
  });
});
