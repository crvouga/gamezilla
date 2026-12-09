import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { Keyword } from '@pkgs/keyword-shared-ts/keyword';
import { asKeyword } from '@pkgs/keyword-shared-ts/keyword';
import { KvProvider } from '@pkgs/kv-root-client-ts/solid';
import type { Kv, KvRecord } from '@pkgs/kv-root-shared-ts/interface';
import type { JSX } from '@solidjs/web';
import { untrack } from 'solid-js';
import type { GamePreference } from './game-preferences';

const VALUE = asKeyword('ui.prefs/value');

export type SavedPreferences = ReadonlyMap<GamePreference, boolean | string>;

export function memoryDevice(saved: SavedPreferences = new Map()): Kv {
  const records = new Map<Keyword, KvRecord>(
    [...saved].map(([preference, value]) => [
      preference.storageKey,
      { [VALUE]: value },
    ])
  );
  const kv: Kv = {
    get: (key) => Promise.resolve(records.get(key) ?? null),
    put: (key, value) => {
      records.set(key, value);
      return Promise.resolve();
    },
    zap: (key) => {
      records.delete(key);
      return Promise.resolve();
    },
    tx: (fn) => fn(kv),
  };
  return kv;
}

export function PreferenceDevice(props: {
  readonly saved?: SavedPreferences | undefined;
  readonly children: JSX.Element;
}): JSX.Element {
  const { clock, timers } = createHarnessClock();
  const kv = untrack(() => memoryDevice(props.saved));
  return (
    <ClockProvider clock={clock} timers={timers}>
      <KvProvider value={kv}>{props.children}</KvProvider>
    </ClockProvider>
  );
}
