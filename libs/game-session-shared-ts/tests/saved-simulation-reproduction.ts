import type { SimulationReproduction } from '@libs/game-simulation-shared-ts/simulation-failure';
import { GAME_SIDES } from '@pkgs/turn-game-shared-ts/game-rules';
import { z } from 'zod';

const reproductionSchema = z.object({
  options: z.object({
    tickRate: z.number(),
    maxCatchUpTicks: z.number(),
    maxQueuedInputs: z.number(),
    maxInputLeadTicks: z.number(),
    seed: z.string(),
  }),
  before: z.object({
    tick: z.number(),
    state: z.unknown(),
    acknowledged: z.record(z.string(), z.number()),
  }),
  inputs: z.array(
    z.object({
      playerId: z.string(),
      sequence: z.number(),
      tick: z.number(),
      value: z.unknown(),
    })
  ),
  session: z
    .object({
      position: z.string(),
      bots: z.array(
        z.object({
          side: z.enum(GAME_SIDES),
          difficulty: z.enum(['easy', 'medium', 'hard']),
        })
      ),
    })
    .optional(),
});

export function parseSavedReproduction(
  text: string
): SimulationReproduction<unknown, unknown> {
  const saved = reproductionSchema.parse(JSON.parse(text));
  return {
    options: saved.options,
    before: {
      tick: saved.before.tick,
      state: saved.before.state,
      acknowledged: saved.before.acknowledged,
    },
    inputs: saved.inputs.map((input) => ({
      playerId: input.playerId,
      sequence: input.sequence,
      tick: input.tick,
      value: input.value,
    })),
    ...(saved.session === undefined ? {} : { session: saved.session }),
  };
}
