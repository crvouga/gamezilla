import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { KvProvider } from '@pkgs/kv-root-client-ts/solid';
import { KvImplInMemory } from '@pkgs/kv-root-shared-ts/impl-in-memory';
import type { JSX } from '@solidjs/web';
import { untrack } from 'solid-js';
import { type GamePreference, VALUE_ATTR } from './game-preferences';

export type SavedPreference = readonly [GamePreference, boolean | string];

export function GamePreferencesDevice(props: {
  readonly saved?: readonly SavedPreference[] | undefined;
  readonly children: JSX.Element;
}): JSX.Element {
  const { clock, timers } = createHarnessClock();
  const kv = new KvImplInMemory();
  for (const [preference, value] of untrack(() => props.saved) ?? [])
    void kv.put(preference.storageKey, { [VALUE_ATTR]: value });
  return (
    <ClockProvider clock={clock} timers={timers}>
      <KvProvider value={kv}>{props.children}</KvProvider>
    </ClockProvider>
  );
}
