import { describe, expect, test } from 'bun:test';
import {
  AGENT_RESTRICTED_PATHS,
  ALLOW_GOVERNANCE_LABEL,
  agentScopeViolations,
  parseLabelList,
} from './verify-agent-pr-scope';

describe('verify-agent-pr-scope', () => {
  test('human authors can modify governance paths', () => {
    expect(
      agentScopeViolations({
        actor: 'crvouga',
        labels: [],
        changedPaths: ['.github/workflows/verify-pr.yml', 'bun.lock'],
      })
    ).toEqual([]);
  });

  test('bot actors modifying restricted paths fail without bypass label', () => {
    const violations = agentScopeViolations({
      actor: 'copilot-swe-agent[bot]',
      labels: ['automation'],
      changedPaths: [
        'libs/some-feature/src/index.ts',
        'libs/tools-harness-ts/scripts/p10-rules.ts',
        'oxlint.config.mts',
      ],
    });
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain(ALLOW_GOVERNANCE_LABEL);
    expect(violations[0]).toContain('oxlint.config.mts');
    expect(violations[0]).toContain(
      'libs/tools-harness-ts/scripts/p10-rules.ts'
    );
  });

  test('agent-labeled PRs respect bypass label and allow product edits', () => {
    expect(
      agentScopeViolations({
        actor: 'contributor',
        labels: ['agentic-workflow'],
        changedPaths: ['libs/billing/src/invoice.ts'],
      })
    ).toEqual([]);
    expect(
      agentScopeViolations({
        actor: 'github-actions[bot]',
        labels: [ALLOW_GOVERNANCE_LABEL],
        changedPaths: [...AGENT_RESTRICTED_PATHS],
      })
    ).toEqual([]);
  });

  test('parseLabelList accepts JSON arrays and comma-separated labels', () => {
    expect(parseLabelList('["a","b"]')).toEqual(['a', 'b']);
    expect(parseLabelList('a, b')).toEqual(['a', 'b']);
    expect(parseLabelList(undefined)).toEqual([]);
  });
});
