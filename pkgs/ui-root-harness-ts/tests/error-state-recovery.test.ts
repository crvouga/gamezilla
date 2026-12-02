import { expect, test } from 'bun:test';
import type { ErrorStateProps } from '@pkgs/ui-root-client-ts/error-state';

type Failure = { title: string; body: string };
type Action = { onClick: () => void };
type Accepted<Props> = Props extends ErrorStateProps ? true : false;

const refusesAFailureWithNoWayForward: Accepted<Failure> extends true
  ? never
  : true = true;

const refusesARetryThatMayBeAbsent: Accepted<
  Failure & { retry: Action | undefined }
> extends true
  ? never
  : true = true;

const acceptsARetry: Accepted<Failure & { retry: Action }> extends true
  ? true
  : never = true;

const acceptsOneOtherWayForward: Accepted<
  Failure & { secondary: Action & { label: string } }
> extends true
  ? true
  : never = true;

test('a failure cannot be shown without a way forward', () => {
  expect([
    refusesAFailureWithNoWayForward,
    refusesARetryThatMayBeAbsent,
    acceptsARetry,
    acceptsOneOtherWayForward,
  ]).toEqual([true, true, true, true]);
});
