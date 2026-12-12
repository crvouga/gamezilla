import { expect, test } from 'bun:test';
import {
  AUTH_EMAIL_LINK_REQUEST_LIMIT,
  AUTH_EMAIL_LINK_TTL_MS,
  AUTH_EMAIL_LINK_WINDOW_MS,
} from '@pkgs/auth-inhouse-shared-ts/auth-constants';
import type {
  AuthModel,
  ModelEmailLink,
} from '@pkgs/auth-root-harness-ts/model';
import {
  admitEmailLinkRequest,
  createAuthModel,
  issueEmailLink,
  spendEmailLink,
} from '@pkgs/auth-root-harness-ts/model';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

const NUM_RUNS = 100;
type Spend = (
  model: AuthModel,
  token: string,
  nowMs: number
) => ModelEmailLink | null;

function checkSingleUse(spend: Spend): void {
  assertProperty(
    'a live email link can be spent once',
    fc.property(
      fc.integer({ min: 0, max: 1_000_000 }),
      fc.integer({ min: 0, max: AUTH_EMAIL_LINK_TTL_MS - 1 }),
      (issuedAt, age) => {
        const model = createAuthModel();
        issueEmailLink(model, 'token', {
          email: 'alice@example.com',
          pendingToken: null,
          nowMs: issuedAt,
        });
        const link = model.emailLinks.get('token');
        if (link === undefined) throw new Error('link was not issued');
        expect(spend(model, 'token', issuedAt + age)).toBe(link);
        expect(spend(model, 'token', issuedAt + age)).toBeNull();
      }
    ),
    { numRuns: NUM_RUNS }
  );
}

function replayableSpend(
  model: AuthModel,
  token: string
): ModelEmailLink | null {
  return model.emailLinks.get(token) ?? null;
}

test('a live link is returned once, and the checker rejects a replayable mutant', () => {
  checkSingleUse(spendEmailLink);
  expect(() => checkSingleUse(replayableSpend)).toThrow();
});

test('unknown and expired links are refused; the model marks expired links spent', () => {
  assertProperty(
    'unknown and expired email links',
    fc.property(fc.integer({ min: 0, max: 1_000_000 }), (issuedAt) => {
      const model = createAuthModel();
      issueEmailLink(model, 'token', {
        email: 'alice@example.com',
        pendingToken: null,
        nowMs: issuedAt,
      });
      expect(spendEmailLink(model, 'unknown', issuedAt)).toBeNull();
      expect(
        spendEmailLink(model, 'token', issuedAt + AUTH_EMAIL_LINK_TTL_MS)
      ).toBeNull();
      expect(model.emailLinks.get('token')?.spent).toBe(true);
    }),
    { numRuns: NUM_RUNS }
  );
});

test('email link requests are limited within a window and admitted after it', () => {
  assertProperty(
    'email link request window',
    fc.property(fc.integer({ min: 0, max: 1_000_000 }), (start) => {
      const model = createAuthModel();
      for (
        let request = 0;
        request < AUTH_EMAIL_LINK_REQUEST_LIMIT;
        request += 1
      ) {
        expect(admitEmailLinkRequest(model, 'alice@example.com', start)).toBe(
          true
        );
      }
      expect(
        admitEmailLinkRequest(
          model,
          'alice@example.com',
          start + AUTH_EMAIL_LINK_WINDOW_MS - 1
        )
      ).toBe(false);
      expect(
        admitEmailLinkRequest(
          model,
          'alice@example.com',
          start + AUTH_EMAIL_LINK_WINDOW_MS
        )
      ).toBe(true);
    }),
    { numRuns: NUM_RUNS }
  );
});
