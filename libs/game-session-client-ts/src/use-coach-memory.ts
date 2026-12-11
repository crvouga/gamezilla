import { asKeyword } from '@pkgs/keyword-shared-ts/keyword';
import { createKvState } from '@pkgs/kv-root-client-ts/solid';
import { jsonKvCodec } from '@pkgs/kv-root-shared-ts/kv-state-codec';
import {
  isCoachMemory,
  NEW_MEMORY,
} from '@pkgs/turn-game-shared-ts/coach-conversation';
import { type Accessor, createSignal, untrack } from 'solid-js';
import type { CoachMemoryStore } from './coach-talk';

const COACH_MEMORY = {
  key: asKeyword('coach/memory'),
  default: NEW_MEMORY,
  codec: jsonKvCodec(asKeyword('coach/value'), isCoachMemory),
};

export function useCoachMemory(): CoachMemoryStore & {
  readonly ready: Accessor<boolean>;
} {
  const [ready, setReady] = createSignal(false);
  const [memory, setMemory] = createKvState({
    ...COACH_MEMORY,
    onHydrated: () => setReady(true),
  });
  return { ready, read: () => untrack(memory), write: setMemory };
}
