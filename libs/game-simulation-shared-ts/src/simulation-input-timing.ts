import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { simulationInteger } from '@pkgs/turn-game-shared-ts/simulation';

type SentInputs = { latest: number; readonly sent: Map<number, number> };

export class SimulationInputTiming {
  private readonly players = new Map<GameSide, SentInputs>();

  constructor(private readonly capacity: number) {
    if (!simulationInteger(capacity, 1))
      throw new Error('input timing capacity must be positive');
  }

  record(side: GameSide, sequence: number, at: number): boolean {
    const player = this.players.get(side) ?? { latest: 0, sent: new Map() };
    if (
      !simulationInteger(sequence, player.latest + 1) ||
      !Number.isFinite(at) ||
      player.sent.size >= this.capacity
    )
      return false;
    player.latest = sequence;
    player.sent.set(sequence, at);
    this.players.set(side, player);
    return true;
  }

  acknowledge(side: GameSide, sequence: number, at: number): number[] {
    const player = this.players.get(side);
    if (!Number.isFinite(at) || !player?.sent.has(sequence)) return [];
    const durations: number[] = [];
    for (const [sentSequence, sentAt] of player.sent) {
      if (sentSequence > sequence) break;
      player.sent.delete(sentSequence);
      if (at >= sentAt) durations.push(at - sentAt);
    }
    return durations;
  }

  clear(): void {
    this.players.clear();
  }
}

export function heldInputCadence() {
  let lastSentAt = Number.NEGATIVE_INFINITY;
  const changes = new Map<GameSide, number>();

  return function due(
    changed: ReadonlySet<GameSide>,
    now: number,
    tickRate: number
  ): boolean {
    const interval = 1000 / Math.min(30, tickRate);
    if (
      now - lastSentAt < interval - 1 &&
      !Array.from(changed).some(
        (side) =>
          now - (changes.get(side) ?? Number.NEGATIVE_INFINITY) >= interval
      )
    )
      return false;
    lastSentAt = now;
    for (const side of changed) changes.set(side, now);
    return true;
  };
}
