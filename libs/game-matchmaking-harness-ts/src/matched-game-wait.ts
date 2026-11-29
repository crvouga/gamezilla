import { MultiplayerGameRepository } from '@libs/game-matchmaking-shared-ts/game-repository';
import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import { playerIdOf } from '@libs/harness-ts/identity';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';
import { hostLimit } from '@pkgs/gherkin-shared-ts/registry';
import { readCurrent } from '@pkgs/matchmaking-sql-shared-ts/search-read';
import {
  heldMatchedGame,
  inMatchedGame,
  pairOf,
  viewerOf,
} from './matched-game-world';
import { passMultiplayerTime } from './multiplayer-time';

const REFERENCE_AT = 'matchmaking:declared-time-reference';

/** The latest stated wait or accepted turn, independent of driver wall time. */
export function matchedClockReferenceAt(
  w: HarnessWorld,
  turnStartedAt: number | null
): number {
  const declared = w.memo.get(REFERENCE_AT);
  return Math.max(
    typeof declared === 'number' ? declared : 0,
    turnStartedAt ?? 0
  );
}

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

/** The oldest still-open search belonging to a person in this scenario. */
async function searchStartedAt(w: HarnessWorld): Promise<number | null> {
  return w.s.read(async (s) => {
    const starts: number[] = [];
    for (const actor of s.actors.keys()) {
      const owner = await playerIdOf(s, actor);
      if (owner === null) continue;
      const search = await readCurrent(
        s.harness.serverSql.sqlClient,
        owner,
        s.harness.clock.now()
      );
      if (search?.result?.status === 'waiting') starts.push(search.joinedAtMs);
    }
    return starts.length === 0 ? null : Math.min(...starts);
  });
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
 * Before pairing, count from the scenario's oldest open search instead.
 * With neither a running game nor an open search, `ms` pass from now.
 */
export async function passMatchedGameTime(
  w: HarnessWorld,
  ms: number
): Promise<void> {
  // regression: matched-game-wait-counted-from-screen-open
  const game = await serverGame(w);
  const startedAt =
    game === null ? await searchStartedAt(w) : waitStartedAt(game);
  if (startedAt === null) {
    const now = await w.s.read((s) => s.harness.clock.now());
    await w.s.apply(passMultiplayerTime, ms);
    w.memo.set(REFERENCE_AT, now + ms);
    return;
  }
  const host = await w.s.read((s) => ({
    now: s.harness.clock.now(),
    virtualTime: s.session.caps.has('virtualTime'),
  }));
  const left = timeLeftInWait({ startedAt, ms, ...host });
  await w.s.apply(passMultiplayerTime, left);
  w.memo.set(REFERENCE_AT, startedAt + ms);
}
