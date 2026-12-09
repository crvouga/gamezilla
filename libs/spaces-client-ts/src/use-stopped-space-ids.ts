import { useMyId } from '@libs/auth-client-ts/use-current-user';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { type Accessor, createMemo } from 'solid-js';

import { stoppedHostedSpaceIdsSql } from './my-live-space-seat-sql';

/** The spaces the viewer hosted that have stopped, most recent first. */
export function useStoppedSpaceIds(): {
  readonly spaceIds: Accessor<readonly string[]>;
  readonly isLoading: Accessor<boolean>;
} {
  const memberId = useMyId();
  const enabled = createMemo(() => memberId().length > 0);
  const query = createQuery(() =>
    stoppedHostedSpaceIdsSql({ memberId: memberId() })
  );
  return {
    spaceIds: createMemo(() =>
      enabled() ? query.rows().map((row) => row.id) : []
    ),
    isLoading: createMemo(() => enabled() && query.isLoading()),
  };
}
