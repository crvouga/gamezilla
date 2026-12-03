import type { JSX } from '@solidjs/web';
import { createContext, untrack, useContext } from 'solid-js';

const MutationSuccessHoldContext = createContext<number | null>(null);

export type MutationSuccessHoldProviderProps = {
  readonly successHoldMs: number;
  readonly children: JSX.Element;
};

/**
 * Composition-root projection of `ClientEnv.mutationSuccessHoldMs`.
 * Only the client env provider mounts this; `useMutationButton` reads it
 * when `successHoldMs` is omitted.
 */
export function MutationSuccessHoldProvider(
  props: MutationSuccessHoldProviderProps
): JSX.Element {
  const holdMs = untrack(() => props.successHoldMs);
  return (
    <MutationSuccessHoldContext value={holdMs}>
      {props.children}
    </MutationSuccessHoldContext>
  );
}

export function useMutationSuccessHoldMs(): number | null {
  return useContext(MutationSuccessHoldContext);
}
