import { describe, expect, test } from 'bun:test';
import { notificationActionCue } from '../src/notification-action-cue';

describe('the cue a notification action names', () => {
  test('a name from the design system vocabulary is the cue played on success', () => {
    expect(notificationActionCue({ soundKey: 'friend-request-accepted' })).toBe(
      'friend-request-accepted'
    );
  });

  test('an action that names nothing plays the generic success', () => {
    expect(notificationActionCue({})).toBeUndefined();
    expect(notificationActionCue(undefined)).toBeUndefined();
  });

  test('a sound id stored by an earlier version is not a cue and is ignored', () => {
    expect(
      notificationActionCue({ soundKey: 'social.friendRequestAccepted' })
    ).toBeUndefined();
  });
});
