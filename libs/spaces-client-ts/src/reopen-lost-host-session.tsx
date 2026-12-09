import type { SpacePresence } from '@libs/spaces-shared-ts/resolve-space-presence';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
} from 'solid-js';
import { useSpacePresenceState } from './public-use-space-presence';
import { useJoinSpace } from './use-join-space';

export function useReopenLostHostSession(
  spaceId: Accessor<string>
): Accessor<SpacePresence> {
  const { presence, joinFeedback, hostCanReopen } =
    useSpacePresenceState(spaceId);
  const joinSpace = useJoinSpace();
  const [recoveryMutation, setRecoveryMutation] = createSignal<string | null>(
    null
  );
  let attemptedId = '';
  const [failedId, setFailedId] = createSignal<string | null>(null);
  const standing = createMemo((): 'active' | 'enter' | 'wait' => {
    const current = presence();
    if (current.status === 'active') return 'active';
    if (current.status !== 'join' || current.stopped) return 'wait';
    const feedback = joinFeedback();
    if (
      feedback?.status === 'rejected' &&
      feedback.mutationId === recoveryMutation()
    )
      return 'wait';
    return hostCanReopen() ? 'enter' : 'wait';
  });

  createEffect(
    () => ({ id: spaceId(), standing: standing() }),
    (now) => {
      if (now.standing === 'active') {
        attemptedId = '';
        setFailedId(null);
        return;
      }
      if (now.standing !== 'enter' || attemptedId === now.id) return;
      attemptedId = now.id;
      void joinSpace(now.id).then(
        (mutationId) => setRecoveryMutation(mutationId),
        () => setFailedId(now.id)
      );
    }
  );
  return createMemo(() => {
    if (standing() === 'enter' && failedId() !== spaceId())
      return { status: 'loading' } as const;
    return presence();
  });
}
