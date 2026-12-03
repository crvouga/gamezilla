import {
  actorUi,
  ensureActor,
  pollUntil,
  scenarioAction,
} from '@libs/harness-ts/actor-ui';
import type { ProductHarness } from '@libs/harness-ts/harness';
import { bringToFront } from '@libs/harness-ts/observations';
import { joinSpaceFromLink } from '@libs/spaces-harness-ts/space-link';
import {
  forgetMultiplayerReply,
  sendMultiplayerCommand,
} from './multiplayer-commands';
import { multiplayerView } from './multiplayer-reads';
import { multiplayerSpaceId } from './multiplayer-spaces';

export type MultiplayerBoardShown = {
  readonly gameId: string | null;
  readonly fen: string | null;
  readonly revision: number;
  readonly outcome: string | null;
  readonly canMove: boolean;
  readonly boardTakesMoves: boolean;
};

export async function multiplayerBoardShown(
  s: ProductHarness,
  actor: string
): Promise<MultiplayerBoardShown> {
  const ui = await actorUi(s, actor);
  await bringToFront(s, actor);
  const html = await ui.snapshotHtml();
  const tag = html?.match(/<[^>]*data-testid="multiplayer-game"[^>]*>/)?.[0];
  const attribute = (name: string) =>
    tag?.match(new RegExp(`${name}="([^"]+)"`))?.[1] ?? null;
  return {
    gameId: attribute('data-game-id'),
    fen: attribute('data-fen'),
    revision: Number(attribute('data-revision') ?? -1),
    outcome: attribute('data-outcome'),
    canMove: attribute('data-can-move') === 'true',
    boardTakesMoves: attribute('data-board-takes-moves') === 'true',
  };
}

export const joinMultiplayerSpace = scenarioAction({
  name: 'joinMultiplayerSpace',
  act: async (s, watcher: string, host: string) => {
    const spaceId = await multiplayerSpaceId(s, host);
    if (spaceId === null) throw new Error('The multiplayer host has no space');
    const { opened, afterJoin } = await joinSpaceFromLink(
      s,
      watcher,
      `/space/${spaceId}`,
      'enter'
    );
    const arrival =
      afterJoin === undefined ? opened : `${opened} → ${afterJoin}`;
    const gameId = (await multiplayerView(s, host)).game?.id ?? null;
    for (const actor of [host, watcher]) {
      const ui = await actorUi(s, actor);
      await bringToFront(s, actor);
      const board = ui.get('multiplayer-game');
      await pollUntil(
        s,
        async () => {
          const shown = (await board.isVisible())
            ? await board.attribute('data-game-id')
            : null;
          return shown === gameId ? true : null;
        },
        {
          maxMs: 5000,
          description: `${actor} sees the shared multiplayer board ${gameId ?? 'after pairing'} (${watcher}: ${arrival})`,
          actor,
        }
      );
    }
  },
});

export type MatchedGameMove = {
  readonly gameId: string;
  readonly revision: number;
  readonly uci: string;
  readonly requestId: string;
};

export async function sendMoveFromBoard(
  s: ProductHarness,
  actor: string,
  move: MatchedGameMove
): Promise<'sent' | 'reviewing'> {
  await ensureActor(s, actor);
  if (
    await (await actorUi(s, actor)).get('multiplayer-reviewing').isVisible()
  ) {
    forgetMultiplayerReply(s, actor);
    return 'reviewing';
  }
  await Promise.resolve(
    sendMultiplayerCommand.act(s, actor, {
      name: 'playMultiplayerMove',
      args: { ...move },
    })
  );
  return 'sent';
}
