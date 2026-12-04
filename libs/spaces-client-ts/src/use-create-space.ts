import { useLimitDecision } from '@libs/permissions-client-ts/use-can';
import { LIMIT } from '@libs/permissions-shared-ts/permission-catalog';
import { createSpaceMutation } from '@libs/spaces-shared-ts/create-space-mutation';
import type { Decision } from '@pkgs/permissions-shared-ts/decision';
import { useMutationClient } from '@pkgs/sync-engine-client-ts/mutation-client-context';
import { useCreateId } from '@pkgs/uuid-client-ts/solid';
import { useHostingInvite } from './hosting-invite';
import { useSpaceAdmissionsInFlight } from './space-admissions-in-flight';
import { useHostedSpaceCount } from './use-hosted-space-count';

export type CreateSpaceResult =
  | { readonly kind: 'created'; readonly spaceId: string }
  | { readonly kind: 'limited'; readonly decision: Decision };

function isDecision(value: unknown): value is Decision {
  return (
    typeof value === 'object' &&
    value !== null &&
    'allowed' in value &&
    typeof value.allowed === 'boolean' &&
    'policyVersion' in value &&
    typeof value.policyVersion === 'string'
  );
}

function denialOf(meta: unknown): Decision | null {
  if (typeof meta !== 'object' || meta === null || !('decision' in meta))
    return null;
  return isDecision(meta.decision) ? meta.decision : null;
}

export function useCreateSpace(): () => Promise<CreateSpaceResult> {
  const mutationClient = useMutationClient();
  const createId = useCreateId();
  const admissions = useSpaceAdmissionsInFlight();
  const hosted = useHostedSpaceCount();
  const invite = useHostingInvite();
  const limit = useLimitDecision(LIMIT.hostedSpaces, hosted.count);

  return async () => {
    const known = limit();
    if (!known.allowed) {
      invite.offer(known);
      return { kind: 'limited', decision: known };
    }
    const spaceId = createId();
    const result = await mutationClient.mutate(createSpaceMutation, {
      spaceId,
    });
    if (result.ok) {
      admissions?.record(spaceId, result.mutationId);
      return { kind: 'created', spaceId };
    }
    const decision = denialOf(result.failures[0]?.meta);
    if (decision !== null && !decision.allowed) {
      invite.offer(decision);
      return { kind: 'limited', decision };
    }
    throw new Error(result.failures[0]?.message);
  };
}
