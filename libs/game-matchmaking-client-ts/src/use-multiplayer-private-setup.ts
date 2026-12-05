import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import {
  awaitingSetups,
  setupReadySides,
} from '@libs/game-matchmaking-shared-ts/game-state';
import { multiplayerSideOf } from '@libs/game-matchmaking-shared-ts/multiplayer-roster';
import sql from '@pkgs/sql-root-shared-ts/sql';
import { createQuery } from '@pkgs/sync-engine-client-ts/create-query';
import { useTurnGames } from '@pkgs/turn-game-client-ts/turn-games-context';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { useRandom } from '@pkgs/uuid-client-ts/solid';
import { type Accessor, createMemo, createSignal } from 'solid-js';

type ArrangedSetup = {
  readonly gameId: string;
  readonly setup: string;
};

function useArrangedSetup(game: Accessor<MultiplayerGame | null>) {
  const [arranged, setArranged] = createSignal<ArrangedSetup | null>(null);
  const draft = createMemo((): string => {
    const choice = arranged();
    return choice !== null && choice.gameId === game()?.id ? choice.setup : '';
  });
  const arrangeFor = (setup: string | undefined): void => {
    const id = game()?.id;
    if (id !== undefined && setup !== undefined)
      setArranged({ gameId: id, setup });
  };
  return { draft, arrangeFor };
}

function choosingSetup(
  current: MultiplayerGame | null,
  mine: GameSide | null,
  ownLoading: boolean
): boolean {
  return (
    !ownLoading &&
    current !== null &&
    mine !== null &&
    awaitingSetups(current) &&
    !setupReadySides(current).includes(mine)
  );
}

export function useMultiplayerPrivateSetup(
  game: Accessor<MultiplayerGame | null>,
  myId: Accessor<string>
) {
  const rules = useTurnGames();
  const random = useRandom();
  const own = createQuery(
    () => sql<{ setup: string }>`SELECT setup FROM chess_multiplayer_setups
    WHERE game_id = ${game()?.id ?? ''} AND owner_id = ${myId()} AND deleted_at IS NULL`
  );
  const setupRules = createMemo(() => {
    const current = game();
    return current === null ? undefined : rules.forPosition(current.fen).setup;
  });
  const side = createMemo(() => {
    const current = game();
    if (current === null) return null;
    return multiplayerSideOf(current, myId());
  });
  const { draft, arrangeFor } = useArrangedSetup(game);
  const ownSetup = (): string | null =>
    own.isLoading() ? null : (own.rows()[0]?.setup ?? null);
  return {
    has: (): boolean => setupRules() !== undefined,
    side,
    own: ownSetup,
    isLoading: own.isLoading,
    draft,
    choosing: (): boolean => choosingSetup(game(), side(), own.isLoading()),
    ready: (which: GameSide): boolean => {
      const current = game();
      return current !== null && setupReadySides(current).includes(which);
    },
    arrange: (setup: string): void => arrangeFor(setup),
    complete: (): boolean => setupRules()?.accept(draft()) != null,
    random: (): void => arrangeFor(setupRules()?.random(random)),
  };
}

export type MultiplayerPrivateSetup = ReturnType<
  typeof useMultiplayerPrivateSetup
>;
