import { describe, expect, test } from 'bun:test';
import {
  InboxChoiceRefused,
  inboxChoiceFailure,
  inboxFailureOfOutcome,
} from '@libs/notifications-client-ts/inbox-choice-failure';

describe('why an inbox choice did not happen', () => {
  // regression: notifications-refusal-called-connection-missing
  test('the inbox saying no is a refusal, not a missing connection', () => {
    const refusal = new InboxChoiceRefused(
      'NOTIFICATIONS_NOT_FOUND',
      'Notification not found'
    );
    expect(inboxChoiceFailure(refusal, true)).toBe('refused');
    expect(inboxChoiceFailure(refusal, false)).toBe('refused');
  });

  test('a choice that needs a connection and had none is a missing connection', () => {
    const offline = new InboxChoiceRefused(
      'OFFLINE',
      'This action needs a connection.'
    );
    expect(inboxChoiceFailure(offline, true)).toBe('connection-missing');
    expect(inboxChoiceFailure(offline, false)).toBe('connection-missing');
  });

  test('an unexplained failure is a missing connection only while offline', () => {
    const unexplained = new Error(
      'Notification action accept ended unresolved'
    );
    expect(inboxChoiceFailure(unexplained, true)).toBe('failed');
    expect(inboxChoiceFailure(unexplained, false)).toBe('connection-missing');
  });
});

describe('what a notification action outcome tells the inbox', () => {
  test('a definitive refusal from the server is a refusal', () => {
    const outcome = {
      phase: 'rejected',
      code: 'NOTIFICATIONS_UNKNOWN_ACTION',
      message: 'Unknown notification action: accept',
    } as const;
    expect(inboxFailureOfOutcome(outcome, true)).toBe('refused');
    expect(inboxFailureOfOutcome(outcome, false)).toBe('refused');
  });

  test('an action refused for want of a connection is a missing connection', () => {
    const outcome = {
      phase: 'rejected',
      code: 'OFFLINE',
      message: 'This action needs a connection.',
    } as const;
    expect(inboxFailureOfOutcome(outcome, true)).toBe('connection-missing');
  });

  test('an action whose outcome cannot be known is a failure while connected', () => {
    const unresolved = {
      phase: 'unresolved',
      reason: 'unknown_outcome',
    } as const;
    const expired = {
      phase: 'expired',
      result: { notificationId: 'n' },
    } as const;
    expect(inboxFailureOfOutcome(unresolved, true)).toBe('failed');
    expect(inboxFailureOfOutcome(expired, true)).toBe('failed');
    expect(inboxFailureOfOutcome(unresolved, false)).toBe('connection-missing');
  });

  test('an action still on its way, or done, is not a failure', () => {
    expect(inboxFailureOfOutcome(undefined, true)).toBeNull();
    expect(inboxFailureOfOutcome(null, true)).toBeNull();
    expect(inboxFailureOfOutcome({ phase: 'queued' }, true)).toBeNull();
    expect(
      inboxFailureOfOutcome({ phase: 'accepted', executing: true }, true)
    ).toBeNull();
    expect(
      inboxFailureOfOutcome(
        { phase: 'retrying', reason: 'reconciling', attempts: 2, retryAtMs: 1 },
        true
      )
    ).toBeNull();
    expect(
      inboxFailureOfOutcome(
        { phase: 'succeeded', result: { notificationId: 'n' } },
        true
      )
    ).toBeNull();
  });
});
