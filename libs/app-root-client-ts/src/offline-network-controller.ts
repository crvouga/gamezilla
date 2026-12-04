import { asKeyword } from '@pkgs/keyword-shared-ts/keyword';
import type { Kv } from '@pkgs/kv-root-shared-ts/interface';
import { booleanKvCodec } from '@pkgs/kv-root-shared-ts/kv-state-codec';
import type { Logger } from '@pkgs/logger-shared-ts/logger';

const OFFLINE_ROW_KEY = asKeyword('app.prefs/work-offline');
const OFFLINE_VALUE_ATTR = asKeyword('app.prefs/value');
const OFFLINE_CODEC = booleanKvCodec(OFFLINE_VALUE_ATTR);

export async function readOfflineNetworkPreference(kv: Kv): Promise<boolean> {
  const record = await kv.get(OFFLINE_ROW_KEY);
  return record === null ? false : (OFFLINE_CODEC.decode(record) ?? false);
}

export type OfflineNetworkController = {
  readonly isOffline: () => boolean;
  readonly setOffline: (offline: boolean) => void;
  readonly subscribe: (listener: (offline: boolean) => void) => () => void;
  readonly ready: () => Promise<void>;
  readonly persisted: () => Promise<void>;
};

export function createOfflineNetworkController(
  kv: Kv,
  logger: Logger
): OfflineNetworkController {
  const listeners = new Set<(offline: boolean) => void>();
  let offline = true;
  let generation = 0;
  let persistence = Promise.resolve();
  const notify = (): void => {
    for (const listener of [...listeners]) listener(offline);
  };
  const hydrationGeneration = generation;
  const hydration = readOfflineNetworkPreference(kv)
    .then((storedOffline) => {
      if (generation !== hydrationGeneration) return;
      offline = storedOffline;
      notify();
    })
    .catch((readFailure: unknown) => {
      logger.error('work-offline preference could not be read', {
        error:
          readFailure instanceof Error
            ? readFailure.message
            : String(readFailure),
      });
    });
  return {
    isOffline: () => offline,
    setOffline(next) {
      generation += 1;
      if (offline !== next) {
        offline = next;
        notify();
      }
      persistence = persistence
        .then(() => kv.put(OFFLINE_ROW_KEY, OFFLINE_CODEC.encode(next)))
        .catch(() => undefined);
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    ready: () => hydration,
    persisted: () => persistence,
  };
}
