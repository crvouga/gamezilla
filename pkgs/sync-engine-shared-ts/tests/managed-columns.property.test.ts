import { describe, expect, test } from 'bun:test';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import {
  managedInsertColumns,
  managedUpdatedAtIso,
} from '@pkgs/sync-engine-shared-ts/managed-columns';
import fc from 'fast-check';

const arbNowMs = fc.integer({ min: 0, max: 7_258_118_400_000 });

describe('managedInsertColumns', () => {
  test('created_at = updated_at = ISO(now); explicit id overrides the minted one', () => {
    assertProperty(
      'managedInsertColumns',
      fc.property(
        arbNowMs,
        fc.string({ minLength: 1, maxLength: 12 }),
        fc.option(fc.string({ maxLength: 12 }), { nil: undefined }),
        (nowMs, minted, explicit) => {
          let mintCalls = 0;
          const createId = () => {
            mintCalls += 1;
            return minted;
          };
          const clock = () => nowMs;
          const cols = managedInsertColumns(createId, clock, explicit);
          expect(cols.created_at).toBe(cols.updated_at);
          expect(Date.parse(cols.created_at)).toBe(nowMs);
          expect(cols.created_at).toBe(managedUpdatedAtIso(clock));
          expect(cols.id).toBe(explicit ?? minted);
          expect(mintCalls).toBe(explicit === undefined ? 1 : 0);
        }
      )
    );
  });
});
