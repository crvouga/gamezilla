import { expect, test } from 'bun:test';
import { contentAttemptStatus } from '@libs/game-puzzle-client-ts/content-attempt-status';

const absent = {
  attemptOnDevice: false,
  sourceOnDevice: false,
  fetching: false,
  online: true,
};

// regression: offline-attempt-says-not-available
test('an attempt that has not reached an offline device says so instead of calling it removed', () => {
  expect(contentAttemptStatus({ ...absent, online: false })).toBe('missing');
});

test('an attempt missing while online and not arriving is gone', () => {
  expect(contentAttemptStatus(absent)).toBe('gone');
});

// regression: connection-blip-says-attempt-removed
test('a connection miss while online does not say the attempt was removed', () => {
  expect(contentAttemptStatus({ ...absent, connectionInterrupted: true })).toBe(
    'missing'
  );
  expect(
    contentAttemptStatus({
      ...absent,
      connectionInterrupted: true,
      fetching: true,
    })
  ).toBe('loading');
});

test('an attempt still arriving is loading, online or not', () => {
  expect(contentAttemptStatus({ ...absent, fetching: true })).toBe('loading');
  expect(
    contentAttemptStatus({ ...absent, fetching: true, online: false })
  ).toBe('loading');
});

test('an attempt whose puzzle is absent is missing, and one with both is ready', () => {
  expect(contentAttemptStatus({ ...absent, attemptOnDevice: true })).toBe(
    'missing'
  );
  expect(
    contentAttemptStatus({
      ...absent,
      attemptOnDevice: true,
      sourceOnDevice: true,
    })
  ).toBe('ready');
});
