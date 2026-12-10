import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import { check, hostSpace, tap } from './journey-gestures';
import type { JourneyHost } from './journey-types';
import {
  expectMultiplayerLoss,
  expectMultiplayerWin,
  prepareMultiplayerPair,
  tapFindOpponent,
} from './multiplayer-journey';
import { retirePreviousMultiplayer } from './multiplayer-search-recovery';
import { openMultiplayerFind } from './multiplayer-time-control-gesture';
import {
  guidePongJourney,
  type PongJourneyStart,
  pongJourneyCourt,
  pongJourneyStart,
} from './pong-journey-court';

async function findPong(host: JourneyHost): Promise<PongJourneyStart> {
  await prepareMultiplayerPair(host);
  const find = async (ui: Driver) => {
    await hostSpace(ui);
    await tap(ui, 'game-menu-pong');
    await tap(ui, 'game-choice-multiplayer');
    await retirePreviousMultiplayer(ui);
    await openMultiplayerFind(ui);
    await tapFindOpponent(ui);
  };
  await host.act('findPongOpponent', find);
  await host.actAsGuest('findPongOpponent', find);
  let first: PongJourneyStart | null = null;
  await host.act('readPongAssignment', async (ui) => {
    first = await pongJourneyStart(ui);
  });
  check(first !== null, 'Alice has no Pong assignment');
  const start: PongJourneyStart = first;
  await host.actAsGuest('readPongAssignment', async (ui) => {
    const second = await pongJourneyStart(ui);
    check(
      second.gameId === start.gameId,
      'The people found different Pong games'
    );
    check(second.side !== start.side, 'Both people received the same paddle');
  });
  return start;
}

const PONG_TARGET_MS = 90_000;
const PONG_GUIDE_ROUND_MS = 80;
const PONG_GUIDE_ROUNDS = Math.ceil(PONG_TARGET_MS / PONG_GUIDE_ROUND_MS);

async function guidePongRound(
  host: JourneyHost,
  start: PongJourneyStart,
  other: PongJourneyStart['side']
): Promise<boolean> {
  let finished = false;
  await host.act('guidePongBall', async (ui) => {
    finished = await guidePongJourney(ui, start.side, true, start.courtHeight);
  });
  if (finished) return true;
  await host.actAsGuest('guidePongBall', async (ui) => {
    await guidePongJourney(ui, other, false, start.courtHeight);
  });
  await host.elapse(PONG_GUIDE_ROUND_MS);
  return false;
}

export async function playPongJourney(
  host: JourneyHost
): Promise<PongJourneyStart> {
  const t0 = performance.now();
  const c0 = process.cpuUsage();
  const start = await findPong(host);
  console.error('PONGDBG find ms', performance.now() - t0);
  let lastW = performance.now(); let lastC = process.cpuUsage();
  const other = start.side === 'white' ? 'black' : 'white';
  const deadline = (await host.now()) + PONG_TARGET_MS;
  for (let round = 0; round < PONG_GUIDE_ROUNDS; round += 1) {
    if ((await host.now()) >= deadline) break;
    if (await guidePongRound(host, start, other)) { console.error('PONGDBG done round', round, 'total ms', performance.now() - t0, 'cpu ms', (process.cpuUsage(c0).user+process.cpuUsage(c0).system)/1000, 'virtual', await host.now()); return start; }
    if (round % 25 === 24) { const w = performance.now(); const c = process.cpuUsage(lastC); console.error('PONGDBG rounds', round + 1, 'wall ms/round', ((w - lastW)/25).toFixed(0), 'cpu ms/round', ((c.user + c.system)/1000/25).toFixed(0), 'virtual', await host.now()); lastW = w; lastC = process.cpuUsage(); }
  }
  throw new Error('Pong did not reach its target score within 90 seconds');
}

export async function observePongVictory(
  host: JourneyHost,
  start: PongJourneyStart
): Promise<void> {
  let first: Awaited<ReturnType<typeof pongJourneyCourt>> | null = null;
  await host.act('observePongVictory', async (ui) => {
    await expectMultiplayerWin(ui);
    first = await pongJourneyCourt(ui);
    check(first.stage === 'finished', 'Pong did not finish');
    const side = start.side === 'white' ? 'left' : 'right';
    check(first.winner === side, 'Alice did not win Pong');
    check(
      first.score[side] === start.targetScore,
      'Pong ended before its target'
    );
  });
  await host.actAsGuest('observePongDefeat', async (ui) => {
    await expectMultiplayerLoss(ui);
    const second = await pongJourneyCourt(ui);
    check(
      second.stage === 'finished' && second.winner === first?.winner,
      'The people see different Pong winners'
    );
    check(
      JSON.stringify(second.score) === JSON.stringify(first?.score),
      'The people see different final Pong scores'
    );
  });
}
