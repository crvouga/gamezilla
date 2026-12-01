import { expect, test } from 'bun:test';
import { createScopeActivity } from '@pkgs/sync-engine-snapshots-client-ts/scope-activity';

test('activity starts idle and tracks refreshing, retry and failure per scope', () => {
  const activity = createScopeActivity();
  expect(activity.get('a')).toEqual({
    refreshing: false,
    retryAfterMs: null,
    failure: null,
  });
  activity.begin(['a', 'b']);
  expect(activity.get('a').refreshing).toBe(true);
  expect(activity.get('b').refreshing).toBe(true);
  activity.end(['a']);
  expect(activity.get('a').refreshing).toBe(false);
  expect(activity.get('b').refreshing).toBe(true);
  activity.retry('a', 500);
  activity.fail('a', 'invalid');
  expect(activity.get('a')).toEqual({
    refreshing: false,
    retryAfterMs: 500,
    failure: 'invalid',
  });
  activity.succeeded('a');
  expect(activity.get('a')).toEqual({
    refreshing: false,
    retryAfterMs: null,
    failure: null,
  });
});

test('listeners hear only real changes for their scope and can unsubscribe', () => {
  const activity = createScopeActivity();
  let heard = 0;
  const stop = activity.subscribe('a', () => {
    heard += 1;
  });
  activity.begin(['a']);
  activity.begin(['a']);
  activity.begin(['b']);
  expect(heard).toBe(1);
  activity.end(['a']);
  expect(heard).toBe(2);
  stop();
  activity.begin(['a']);
  expect(heard).toBe(2);
});

test('forgetting a scope returns it to idle and notifies', () => {
  const activity = createScopeActivity();
  let heard = 0;
  activity.subscribe('a', () => {
    heard += 1;
  });
  activity.fail('a', 'error');
  activity.forget('a');
  expect(heard).toBe(2);
  expect(activity.get('a').failure).toBeNull();
});
