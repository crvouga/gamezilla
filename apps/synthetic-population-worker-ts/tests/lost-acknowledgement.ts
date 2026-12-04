import type { MutationRequestItem } from '@pkgs/sync-engine-shared-ts/v2';
import { z } from 'zod';

type AcknowledgedMove = Pick<MutationRequestItem, 'id' | 'name' | 'args'>;
const acknowledgedMoveSchema = z.object({
  id: z.string(),
  name: z.string(),
  args: z.string(),
}) satisfies z.ZodType<AcknowledgedMove>;
const mutationBatchSchema = z.object({
  mutations: z.array(acknowledgedMoveSchema),
});

export function lostMoveAcknowledgement() {
  let armed = false;
  let accepted: AcknowledgedMove | null = null;
  let attempts = 0;
  return {
    arm: () => {
      armed = true;
    },
    accepted: () => accepted,
    attempts: () => attempts,
    async observe(request: Request) {
      if (new URL(request.url).pathname !== '/api/mutations') return null;
      const body = mutationBatchSchema.parse(await request.clone().json());
      const move = body.mutations.find(
        (mutation) =>
          mutation.name === 'playMultiplayerMove' &&
          (accepted === null || mutation.id === accepted.id)
      );
      if (move === undefined) return null;
      if (accepted?.id === move.id) attempts += 1;
      return armed ? move : null;
    },
    disrupt(move: AcknowledgedMove | null, response: Response) {
      if (!armed || move === null || !response.ok) return response;
      armed = false;
      accepted = move;
      attempts = 1;
      return new Response('Connection interrupted after acceptance', {
        status: 503,
      });
    },
  };
}
