import { asKeyword, type Keyword } from '@pkgs/keyword-shared-ts/keyword';
import { KvProvider } from '@pkgs/kv-root-client-ts/solid';
import type { Kv, KvRecord } from '@pkgs/kv-root-shared-ts/interface';
import type { JSX } from '@solidjs/web';
import { heartsPreferences } from './hearts-preferences';

const VALUE = asKeyword('ui.prefs/value');

export type SavedPreferences = Partial<
  Record<keyof typeof heartsPreferences, boolean>
>;

export function preferenceKv(values: SavedPreferences): Kv {
  const saved = new Map<Keyword, KvRecord>(
    Object.entries(values).flatMap(([name, value]) => {
      const preference = Object.entries(heartsPreferences).find(
        ([known]) => known === name
      )?.[1];
      return preference === undefined
        ? []
        : [[preference.storageKey, { [VALUE]: value }] as const];
    })
  );
  const kv: Kv = {
    get: (key: Keyword) => Promise.resolve(saved.get(key) ?? null),
    put: (key: Keyword, value: KvRecord) => {
      saved.set(key, value);
      return Promise.resolve();
    },
    zap: (key: Keyword) => {
      saved.delete(key);
      return Promise.resolve();
    },
    tx: (fn) => fn(kv),
  };
  return kv;
}

export function withPreferences(
  values: SavedPreferences,
  view: () => JSX.Element
): JSX.Element {
  return <KvProvider value={preferenceKv(values)}>{view()}</KvProvider>;
}
