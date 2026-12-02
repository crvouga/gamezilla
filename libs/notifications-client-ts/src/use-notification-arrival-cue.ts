import { inboxNewestUnreadSql } from '@libs/notifications-shared-ts/notifications-queries';
import { useClock } from '@pkgs/clock-client-ts/solid';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { useUiCue } from '@pkgs/ui-root-client-ts/theme-context';
import { type Accessor, createEffect, createMemo } from 'solid-js';
import { useNotificationsShell } from './notifications-provider-registry';

const STORED_INSTANT =
  /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2}(?:\.\d+)?)(Z|[+-]\d{2}(?::?\d{2})?)$/;

export function storedInstantMs(stored: string): number | null {
  const parts = STORED_INSTANT.exec(stored);
  if (parts === null) return null;
  const [, day, time, zone] = parts;
  const offset = zone === 'Z' || zone === undefined ? 'Z' : zoneOffset(zone);
  const at = Date.parse(`${day}T${time}${offset}`);
  return Number.isNaN(at) ? null : at;
}

function zoneOffset(zone: string): string {
  const digits = zone.slice(1).replace(':', '');
  const hours = digits.slice(0, 2);
  const minutes = digits.length > 2 ? digits.slice(2) : '00';
  return `${zone.slice(0, 1)}${hours}:${minutes}`;
}

export type NewestWatch = {
  readonly seenMs: number;
  readonly arrived: boolean;
};

export function watchNewest(
  seenMs: number,
  newestMs: number | null
): NewestWatch {
  if (newestMs === null || newestMs <= seenMs) {
    return { seenMs, arrived: false };
  }
  return { seenMs: newestMs, arrived: true };
}

export function useNotificationArrivalCue(
  newestUnreadMs: Accessor<number | null>
): void {
  const cue = useUiCue();
  let seenMs = useClock().now();
  createEffect(newestUnreadMs, (newestMs) => {
    const watch = watchNewest(seenMs, newestMs);
    seenMs = watch.seenMs;
    if (watch.arrived) cue('notification');
  });
}

export function useNewestUnreadAt(): Accessor<number | null> {
  const shell = useNotificationsShell();
  const { rows, isLoading } = createQuery(() =>
    inboxNewestUnreadSql(shell.userId)
  );
  return createMemo(() => {
    if (isLoading()) return null;
    const newest = rows()[0]?.newest;
    return typeof newest === 'string' ? storedInstantMs(newest) : null;
  });
}
