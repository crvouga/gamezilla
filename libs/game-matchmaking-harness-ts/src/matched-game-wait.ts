import { MultiplayerGameRepository } from '@libs/game-matchmaking-shared-ts/game-repository';
import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';
import { hostLimit } from '@pkgs/gherkin-shared-ts/registry';
import {
  heldMatchedGame,
  inMatchedGame,
  pairOf,
  viewerOf,
} from './matched-game-world';
import { passMultiplayerTime } from './multiplayer-time';

/** Server time the game's running clock, or its first-move wait, began. */
function waitStartedAt(game: MultiplayerGame | null): number | null {
  if (game === null) return null;
  if (game.outcome !== 'ongoing' || game.paused_at_ms !== null) return null;
  return game.clock_at_ms;
}

/**
 * The scenario's matched game as the server holds it. A device's copy can
 * lag: on the stack, a phone still showed the pairing's `clock_at_ms` after
 * both private setups had restarted the wait, so time counted from it fell
 * short of the first-move deadline.
 */
async function serverGame(w: HarnessWorld): Promise<MultiplayerGame | null> {
  if (!inMatchedGame(w)) return null;
  for (const person of pairOf(w)) {
    const held = await w.s.read(heldMatchedGame, viewerOf(w, person));
    if (held === null) continue;
    return w.s.read((s) =>
      new MultiplayerGameRepository(s.harness.serverSql.sqlClient).byId(held.id)
    );
  }
  return null;
}

/**
 * How long is left until `ms` into a wait that began at `startedAt`. A host
 * on the wall clock that already spent longer than that cannot let only
 * `ms` pass; on virtual time that would be a harness defect.
 */
export function timeLeftInWait(input: {
  readonly startedAt: number;
  readonly ms: number;
  readonly now: number;
  readonly virtualTime: boolean;
}): number {
  const left = input.startedAt + input.ms - input.now;
  if (left >= 0) return left;
  const overrun = `${String(-left)} ms past the ${String(input.ms)} ms the scenario lets pass`;
  if (!input.virtualTime)
    throw hostLimit(
      `this host runs on the wall clock and was already ${overrun}`
    );
  throw new Error(`The matched game's wait is already ${overrun}`);
}

/**
 * `ms` pass in the scenario's matched game, counted from when its running
 * clock or first-move wait began rather than from now. Opening both
 * people's screens and confirming their boards takes time too; against a
 * live stack that is wall time (13 s of a 30 s first-move wait), so
 * counting from now ran the game past a deadline the scenario stays inside.
 * Without an ongoing matched game, `ms` pass from now.
 */
export async function passMatchedGameTime(
  w: HarnessWorld,
  ms: number
): Promise<void> {
  const startedAt = waitStartedAt(await serverGame(w));
  if (startedAt === null) {
    await w.s.apply(passMultiplayerTime, ms);
    return;
  }
  const host = await w.s.read((s) => ({
    now: s.harness.clock.now(),
    virtualTime: s.session.caps.has('virtualTime'),
  }));
  const left = timeLeftInWait({ startedAt, ms, ...host });
  await w.s.apply(passMultiplayerTime, left);
}
