import { puzzleCatalogueTopic } from '@libs/game-puzzle-shared-ts/puzzle-catalogue';
import { defineSubServer } from '@libs/sub-shared-ts/server';
export function createChessServer() {
  return defineSubServer({
    name: 'chess',
    // The catalog every device reads: without this grant the pub/sub gateway
    // refuses the subscription.
    pubsubTopics: async () => [puzzleCatalogueTopic()],
  });
}
