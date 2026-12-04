import {
  type ActivityMap,
  IDLE_AFTER_MS,
} from '@libs/spaces-shared-ts/space-activity';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { createTimedValue } from '@pkgs/clock-client-ts/solid';
import { type Accessor, createMemo } from 'solid-js';

export function useOwnSpaceActivity(
  clientId: Accessor<string | undefined>,
  activity: Accessor<ActivityMap>,
  online: Accessor<boolean>
) {
  const latest = createMemo<{ clientId: string; at: number } | undefined>(
    (previous) => {
      const id = clientId();
      const at = id === undefined ? undefined : activity()[id];
      if (id === undefined || at === undefined) {
        return previous?.clientId === id ? previous : undefined;
      }
      return {
        clientId: id,
        at: Math.max(at, previous?.clientId === id ? previous.at : at),
      };
    }
  );
  const idle = createTimedValue(
    (now) =>
      online() &&
      latest() !== undefined &&
      now - present(latest(), 'latest()').at >= IDLE_AFTER_MS,
    (_idle, now) => {
      const at = latest()?.at;
      return online() && at !== undefined && at + IDLE_AFTER_MS > now
        ? at + IDLE_AFTER_MS
        : null;
    }
  );
  return { at: () => latest()?.at, idle };
}
