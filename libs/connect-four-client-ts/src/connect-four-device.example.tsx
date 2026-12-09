import { usePreferenceState } from '@libs/game-menu-client-ts/game-preferences';
import { KvProvider } from '@pkgs/kv-root-client-ts/solid';
import { KvImplInMemory } from '@pkgs/kv-root-shared-ts/impl-in-memory';
import type { JSX } from '@solidjs/web';
import { createEffect, createSignal, Show } from 'solid-js';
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
  const states = NAMES.map((name) => ({
    name,
    set: usePreferenceState(TOGGLES[name])[1],
  }));
  createEffect(
    () => undefined,
    () => {
      for (const { name, set } of states) {
        const value = props.saved[name];
        if (value !== undefined) set(value);
      }
      void props.kv.get(confirmDrop.storageKey).then(props.onSaved);
    }
  );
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
