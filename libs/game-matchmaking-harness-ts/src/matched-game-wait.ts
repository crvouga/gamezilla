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

function waitStartedAt(game: MultiplayerGame | null): number | null {
  if (game === null) return null;
  if (game.outcome !== 'ongoing' || game.paused_at_ms !== null) return null;
  return game.clock_at_ms;
}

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

export async function passMatchedGameTime(
  w: HarnessWorld,
  ms: number
): Promise<void> {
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
