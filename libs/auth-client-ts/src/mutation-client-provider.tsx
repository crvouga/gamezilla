import { useModeration } from '@libs/moderation-client-ts/moderation-context';
import { useClock } from '@pkgs/clock-client-ts/solid';
import { MutationClientProvider as SyncMutationClientProvider } from '@pkgs/sync-engine-client-ts/mutation-client-provider';
import type {
  MutationEnv,
  MutationRegistry,
} from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';
import { useCreateId } from '@pkgs/uuid-client-ts/solid';
import type { JSX } from '@solidjs/web';
import { type ParentProps, untrack } from 'solid-js';

import { useRulesAuth } from './use-rules-auth';

/** Product wrapper: injects rules auth into the sync-engine mutation client. */
export function MutationClientProvider(
  props: ParentProps<{
    readonly registry?: MutationRegistry | undefined;
    readonly turnGames: TurnGames;
  }>
): JSX.Element {
  const auth = useRulesAuth();
  const clock = useClock();
  const createId = useCreateId();
  const moderation = useModeration();
  const env: MutationEnv = {
    get actorId() {
      return untrack(() => auth.userId);
    },
    get deviceId() {
      return untrack(() => auth.deviceId);
    },
    get accountId() {
      return untrack(() => auth.accountId);
    },
    get isAnon() {
      return untrack(() => auth.isAnon);
    },
    now: () => new Date(clock.now()),
    createId,
    get turnGames() {
      return untrack(() => props.turnGames);
    },
    get contentRules() {
      return untrack(moderation);
    },
  };
  const ids = untrack(() => ({ clientId: auth.deviceId }));
  return (
    <SyncMutationClientProvider
      registry={props.registry}
      env={env}
      ids={ids}
      createId={createId}
    >
      {props.children}
    </SyncMutationClientProvider>
  );
}
