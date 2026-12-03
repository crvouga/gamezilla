import { useTimers } from '@pkgs/clock-client-ts/solid';
import { type Accessor, createEffect, createSignal } from 'solid-js';
import type { MutationPhase } from './mutation-lifecycle';

export const LOADING_FACE_DELAY_MS = 400;

export function useSlowLoading(
  phase: Accessor<MutationPhase>
): Accessor<boolean> {
  const timers = useTimers();
  const [waited, setWaited] = createSignal(false);
  createEffect(
    () => phase() === 'loading',
    (loading) => {
      if (!loading) return undefined;
      setWaited(false);
      const id = timers.setTimeout(
        () => setWaited(true),
        LOADING_FACE_DELAY_MS
      );
      return () => timers.clearTimeout(id);
    }
  );
  return () => phase() === 'loading' && waited();
}
