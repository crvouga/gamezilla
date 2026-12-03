import { afterEach, describe, expect, test } from 'bun:test';
import {
  storedInstantMs,
  useNotificationArrivalCue,
  watchNewest,
} from '@libs/notifications-client-ts/use-notification-arrival-cue';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { UiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { UiCueProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, render } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';

afterEach(cleanup);

const OPENED_AT = 1_000_000;

function openInbox() {
  const time = createHarnessClock();
  time.clock.advance(OPENED_AT);
  const [newest, setNewest] = createSignal<number | null>(null);
  const cues: UiCue[] = [];
  function Probe() {
    useNotificationArrivalCue(newest);
    return null;
  }
  render(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <UiCueProvider value={(cue) => cues.push(cue)}>
        <Probe />
      </UiCueProvider>
    </ClockProvider>
  ));
  return {
    cues,
    newestUnread: (at: number | null) => {
      setNewest(at);
      flush();
    },
  };
}

describe('a new notification while the app is open', () => {
  test('is heard once when an unread notification is newer than the app opening', () => {
    const inbox = openInbox();
    inbox.newestUnread(null);
    inbox.newestUnread(OPENED_AT + 5);
    expect(inbox.cues).toEqual(['notification']);
  });

  test('is heard for each later arrival and never twice for the same one', () => {
    const inbox = openInbox();
    inbox.newestUnread(OPENED_AT + 5);
    inbox.newestUnread(OPENED_AT + 5);
    inbox.newestUnread(OPENED_AT + 9);
    expect(inbox.cues).toEqual(['notification', 'notification']);
  });

  test('is never heard for notifications older than the app opening, however late they load', () => {
    const inbox = openInbox();
    inbox.newestUnread(null);
    inbox.newestUnread(OPENED_AT - 1);
    inbox.newestUnread(OPENED_AT);
    inbox.newestUnread(OPENED_AT - 60_000);
    expect(inbox.cues).toEqual([]);
  });

  test('is never heard when the newest unread one is read, archived or dismissed', () => {
    const inbox = openInbox();
    inbox.newestUnread(OPENED_AT + 5);
    inbox.newestUnread(null);
    inbox.newestUnread(OPENED_AT + 2);
    expect(inbox.cues).toEqual(['notification']);
  });
});

describe('what the newest unread notification shows is a new arrival', () => {
  test('only a notification newer than everything already heard is one', () => {
    expect(watchNewest(10, 11)).toEqual({ seenMs: 11, arrived: true });
    expect(watchNewest(10, 10)).toEqual({ seenMs: 10, arrived: false });
    expect(watchNewest(10, 3)).toEqual({ seenMs: 10, arrived: false });
    expect(watchNewest(10, null)).toEqual({ seenMs: 10, arrived: false });
  });
});

describe('when a notification was made', () => {
  test('reads the times the database stores them in', () => {
    const instant = Date.UTC(2024, 5, 1, 0, 0, 0, 700);
    expect(storedInstantMs('2024-06-01 00:00:00.7+00')).toBe(instant);
    expect(storedInstantMs('2024-06-01T00:00:00.700Z')).toBe(instant);
    expect(storedInstantMs('2024-06-01 02:00:00.7+02:00')).toBe(instant);
    expect(storedInstantMs('2024-06-01 01:30:00.7+0130')).toBe(instant);
  });

  test('does not guess at anything else', () => {
    expect(storedInstantMs('yesterday')).toBeNull();
    expect(storedInstantMs('2024-06-01')).toBeNull();
    expect(storedInstantMs('')).toBeNull();
  });
});
