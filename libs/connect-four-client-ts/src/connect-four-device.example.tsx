import { usePreferenceState } from '@libs/game-menu-client-ts/game-preferences';
import { KvProvider } from '@pkgs/kv-root-client-ts/solid';
import { KvImplInMemory } from '@pkgs/kv-root-shared-ts/impl-in-memory';
import type { JSX } from '@solidjs/web';
import { createSignal, Show, untrack } from 'solid-js';
import {
  animateDrops,
  confirmDrop,
  markLastDisc,
} from './connect-four-preferences';

const TOGGLES = { confirmDrop, markLastDisc, animateDrops };
const NAMES = ['confirmDrop', 'markLastDisc', 'animateDrops'] as const;

export type SavedPreferences = Partial<Record<(typeof NAMES)[number], boolean>>;

function SaveOnDevice(props: {
  saved: SavedPreferences;
  kv: KvImplInMemory;
  onSaved: () => void;
}): JSX.Element {
  const { saved, kv, onSaved } = untrack(() => ({
    saved: props.saved,
    kv: props.kv,
    onSaved: props.onSaved,
  }));
  const states = NAMES.map((name) => ({
    value: saved[name],
    set: usePreferenceState(TOGGLES[name])[1],
  }));
  queueMicrotask(() => {
    for (const { value, set } of states) if (value !== undefined) set(value);
    void kv.get(confirmDrop.storageKey).then(onSaved);
  });
  return null;
}

export function OnDevice(props: {
  saved: SavedPreferences;
  children: JSX.Element;
}): JSX.Element {
  const kv = new KvImplInMemory();
  const [ready, setReady] = createSignal(false);
  return (
    <KvProvider value={kv}>
      <SaveOnDevice
        saved={props.saved}
        kv={kv}
        onSaved={() => setReady(true)}
      />
      <Show when={ready()}>{props.children}</Show>
    </KvProvider>
  );
}
