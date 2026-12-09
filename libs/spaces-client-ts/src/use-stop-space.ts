import { stopSpaceMutation } from '@libs/spaces-shared-ts/stop-space-mutation';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { useHostingInvite } from './hosting-invite';

export function useStopSpace() {
  const mutationClient = useMutationClient();
  const invite = useHostingInvite();
  return async (spaceId: string) => {
    const result = await mutationClient.mutate(stopSpaceMutation, { spaceId });
    if (!result.ok) throw new Error(result.failures[0]?.message);
    invite.clear();
  };
}
