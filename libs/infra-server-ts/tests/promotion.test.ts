import { expect, test } from 'bun:test';
import {
  type CommitRelation,
  decidePromotion,
  parseRelation,
} from '@libs/infra-server-ts/promotion';
import {
  DEFAULT_SMOKE_POLICY,
  PROMOTION_SMOKE_POLICY,
  ROLLBACK_BUDGET_SECONDS,
  rollbackWorstCaseSeconds,
  smokeWorstCaseSeconds,
} from '@libs/infra-server-ts/release-health';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

const relation = fc.constantFrom<CommitRelation>(
  'ahead',
  'identical',
  'behind',
  'diverged'
);
const commit = fc.stringMatching(/^[0-9a-f]{40}$/);

test('only a candidate ahead of the live commit is promoted', () => {
  assertProperty(
    'promotes exactly when the candidate is ahead',
    fc.property(commit, relation, (live, relationToLive) => {
      const decision = decidePromotion(live, relationToLive);
      expect(decision.kind === 'promote').toBe(relationToLive === 'ahead');
    })
  );
});

test('an older or identical commit never overwrites the live one', () => {
  assertProperty(
    'skips an older or identical candidate',
    fc.property(
      commit,
      fc.constantFrom<CommitRelation>('behind', 'identical'),
      (live, relationToLive) => {
        expect(decidePromotion(live, relationToLive).kind).toBe('skip');
      }
    )
  );
});

test('an unordered candidate is refused, never promoted', () => {
  assertProperty(
    'refuses an unordered or diverged candidate',
    fc.property(commit, (live) => {
      expect(decidePromotion(live, undefined).kind).toBe('refuse');
      expect(decidePromotion(live, 'diverged').kind).toBe('refuse');
    })
  );
});

test('a decision is deterministic', () => {
  assertProperty(
    'decides the same way every time',
    fc.property(fc.option(commit, { nil: undefined }), relation, (live, r) => {
      expect(decidePromotion(live, r)).toEqual(decidePromotion(live, r));
    })
  );
});

test('a production with no recorded commit accepts the first promotion', () => {
  expect(decidePromotion(undefined, undefined)).toEqual({ kind: 'promote' });
});

test('GitHub comparison statuses outside the four relations are rejected', () => {
  expect(parseRelation('ahead')).toBe('ahead');
  expect(() => parseRelation('unknown')).toThrow('unknown commit relation');
  expect(() => parseRelation(undefined)).toThrow('unknown commit relation');
});

test('an automatic or manual rollback, verification included, fits the rollback budget', () => {
  expect(rollbackWorstCaseSeconds({ reads: 0 })).toBeLessThanOrEqual(
    ROLLBACK_BUDGET_SECONDS
  );
  expect(rollbackWorstCaseSeconds({ reads: 1 })).toBeLessThanOrEqual(
    ROLLBACK_BUDGET_SECONDS
  );
  expect(ROLLBACK_BUDGET_SECONDS).toBe(30);
});

test('the smoke worst case counts every probe timeout and wait', () => {
  expect(smokeWorstCaseSeconds(DEFAULT_SMOKE_POLICY)).toBe(70);
  expect(smokeWorstCaseSeconds(PROMOTION_SMOKE_POLICY)).toBe(41);
});
