import type { TurnGames } from '@pkgs/turn-game-shared-ts/game-rules';

function unused(): never {
  throw new Error('turn game rules are not used by this test');
}

export function fixtureTurnGames(): TurnGames {
  const rules = {
    id: 'fixture',
    recognizes: () => false,
    initial: () => '',
  };
  return {
    games: [],
    forPosition: () => ({ ...rules }),
    byId: () => ({ ...rules }),
    turnsForPosition: () => undefined,
    simulation: () => undefined,
    forControl: unused,
    offers: () => false,
    capability: () => undefined,
  };
}
