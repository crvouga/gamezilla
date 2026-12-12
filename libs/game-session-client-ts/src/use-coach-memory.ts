import {
  isCoachMemory,
  NEW_MEMORY,
} from '@pkgs/game-coach-shared-ts/coach-conversation';
import type { CoachMemoryStore } from '@pkgs/game-coach-shared-ts/coach-session';
import { asKeyword } from '@pkgs/keyword-shared-ts/keyword';
import { createKvState } from '@pkgs/kv-root-client-ts/solid';
import { jsonKvCodec } from '@pkgs/kv-root-shared-ts/kv-state-codec';
import { type Accessor, createSignal, untrack } from 'solid-js';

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
