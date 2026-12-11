import type { SpaceDeviceControls } from '@libs/spaces-shared-ts/space-device-control';
import { createMessageNamespace } from '@pkgs/message-shared-ts/message';
import type { RoomActor } from '@pkgs/room-root-shared-ts/types';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { z } from 'zod';

const ns = createMessageNamespace('game-simulation');
const claimSchema = z.object({ version: z.literal(1) }).strict();
const steeringSchema = z
  .object({
    version: z.literal(1),
    steering: z.record(z.string().min(1).max(256), z.string().min(1).max(256)),
  })
  .strict();

export const ClaimSimulationControl = ns<z.infer<typeof claimSchema>>(
  'claim',
  (value): value is z.infer<typeof claimSchema> =>
    claimSchema.safeParse(value).success
);
export const SimulationSteeringChanged = ns<z.infer<typeof steeringSchema>>(
  'steering',
  (value): value is z.infer<typeof steeringSchema> =>
    steeringSchema.safeParse(value).success
);

export class SimulationSteering {
  private readonly steering = new Map<string, string>();
  private actors: readonly RoomActor[] = [];

  presence(
    actors: readonly RoomActor[],
    people: readonly string[],
    controls: SpaceDeviceControls = {}
  ): boolean {
    this.actors = actors;
    let changed = false;
    for (const person of new Set([...this.steering.keys(), ...people])) {
      const devices = actors
        .filter(
          (actor) =>
            actor.id === person &&
            (controls[person] === undefined ||
              controls[person].clientId === actor.clientId)
        )
        .map((actor) => actor.clientId);
      const current = this.steering.get(person);
      if (
        current !== undefined &&
        devices.includes(current) &&
        people.includes(person)
      )
        continue;
      const next = people.includes(person) ? devices[0] : undefined;
      if (next === current) continue;
      if (next === undefined) this.steering.delete(person);
      else this.steering.set(person, next);
      changed = true;
    }
    return changed;
  }

  claim(actor: RoomActor, people: readonly string[]): boolean {
    if (
      !people.includes(actor.id) ||
      !this.actors.some(
        (present) =>
          present.id === actor.id && present.clientId === actor.clientId
      ) ||
      this.steering.get(actor.id) === actor.clientId
    )
      return false;
    this.steering.set(actor.id, actor.clientId);
    return true;
  }

  steers(actor: RoomActor): boolean {
    const device = this.steering.get(actor.id);
    return device === undefined || device === actor.clientId;
  }

  bySide(controllers: ReadonlyMap<GameSide, string>): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [side, person] of controllers) {
      const device = this.steering.get(person);
      if (device !== undefined) out[side] = device;
    }
    return out;
  }
}
