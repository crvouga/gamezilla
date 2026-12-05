import type { GameSessionSide } from '@libs/game-session-shared-ts/game-session-state';
import { GAME_SESSION_SIDES } from '@libs/game-session-shared-ts/game-session-state';
import { actorUi } from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { bringToFront } from '@libs/harness-ts/observations';

export async function gameSessionInvitationShown(
  s: ProductHarness,
  actor: string,
  side: GameSessionSide
): Promise<boolean> {
  const ui = await actorUi(s, actor);
  await bringToFront(s, actor);
  return ui.get(`game-session-${side}-invitation`).isVisible();
}

export async function readGameSessionInvitation(
  s: ProductHarness,
  actor: string,
  side: GameSessionSide
): Promise<string | null> {
  const ui = await actorUi(s, actor);
  await bringToFront(s, actor);
  const invitation = ui.get(`game-session-${side}-invitation`);
  return (await invitation.isVisible()) ? await invitation.text() : null;
}

export async function gameSessionNearestSide(
  s: ProductHarness,
  actor: string
): Promise<GameSessionSide | null> {
  const ui = await actorUi(s, actor);
  await bringToFront(s, actor);
  const near = ui.get('game-session-seat-near');
  for (const side of GAME_SESSION_SIDES)
    if (await near.get(`game-session-${side}`).isVisible()) return side;
  return null;
}

export async function gameSessionStartOffered(
  s: ProductHarness,
  actor: string
): Promise<boolean> {
  const ui = await actorUi(s, actor);
  await bringToFront(s, actor);
  const start = ui.get('game-session-start');
  if (!(await start.isVisible())) return false;
  return (
    (await start.attribute('disabled')) === null &&
    (await start.attribute('aria-disabled')) !== 'true'
  );
}

export async function gameSessionShownUnrated(
  s: ProductHarness,
  actor: string
): Promise<boolean> {
  const ui = await actorUi(s, actor);
  await bringToFront(s, actor);
  return ui.get('game-session-unrated').isVisible();
}

async function playedPly(ui: Awaited<ReturnType<typeof actorUi>>) {
  const raw = await ui.get('game-session-public').attribute('data-ply');
  const ply = Number(raw ?? '0');
  return Number.isInteger(ply) ? ply : 0;
}

const MAX_LISTED_MOVES = 4096;

async function firstListedPly(
  played: number,
  listed: (ply: number) => { isVisible(): Promise<boolean> }
): Promise<number> {
  for (let ply = 1; ply < played; ply++)
    if (await listed(ply).isVisible()) return ply;
  return Math.max(1, played);
}

export async function readGameSessionMoveList(
  s: ProductHarness,
  actor: string
): Promise<readonly string[]> {
  const ui = await actorUi(s, actor);
  await bringToFront(s, actor);
  const listed = (ply: number) =>
    ui.get(`game-session-review-move-${String(ply)}`);
  const first = await firstListedPly(await playedPly(ui), listed);
  const shown: string[] = [];
  for (let ply = first; ply < first + MAX_LISTED_MOVES; ply++) {
    const move = listed(ply);
    if (!(await move.isVisible())) return shown;
    shown.push((await move.text()) ?? '');
  }
  throw new Error(`the move list for ${actor} never ends`);
}

export async function gameSessionClaimWinOffered(
  s: ProductHarness,
  actor: string
): Promise<boolean> {
  const ui = await actorUi(s, actor);
  await bringToFront(s, actor);
  return ui.get('game-session-claim-win').isVisible();
}

export async function readGameSessionScreenText(
  s: ProductHarness,
  actor: string
): Promise<string | null> {
  const ui = await actorUi(s, actor);
  await bringToFront(s, actor);
  const content = ui.get('game-session-content');
  return (await content.isVisible()) ? await content.text() : null;
}

export async function readGameSessionAlert(
  s: ProductHarness,
  actor: string
): Promise<string | null> {
  const ui = await actorUi(s, actor);
  await bringToFront(s, actor);
  if (!(await ui.get('game-session-content').isVisible())) return null;
  const alert = ui.get('game-session-error');
  return (await alert.isVisible()) ? ((await alert.text()) ?? '') : '';
}

export async function gameSessionSeatName(
  s: ProductHarness,
  actor: string,
  side: GameSessionSide
): Promise<string | null> {
  const ui = await actorUi(s, actor);
  await bringToFront(s, actor);
  const withPeople = ui.get(`game-session-${side}-person`);
  if (await withPeople.isVisible()) return withPeople.text();
  const againstBots = ui.get(`play-bots-${side}-person`);
  if (await againstBots.isVisible()) return againstBots.text();
  return withPeople.text();
}
