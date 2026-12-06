import type { SubServer } from '@libs/sub-shared-ts/server';
import { defineSubServer } from '@libs/sub-shared-ts/server';
import { syntheticPublicationExpiryConsumer } from './content-publication';
import {
  puzzleContentTopic,
  puzzlePlatformContentTopic,
} from './content-topic-map';
import { puzzleCatalogueTopic } from './puzzle-catalogue';
import { offersPuzzles, type PuzzleGameOffering } from './sub';
import { PUZZLE_TELEMETRY } from './telemetry';

export const GAME_PUZZLE_SERVER = defineSubServer({
  name: 'game-puzzle',
  telemetryEvents: PUZZLE_TELEMETRY,
  pubsubTopics: async () => [
    puzzleCatalogueTopic(),
    puzzleContentTopic,
    puzzlePlatformContentTopic,
  ],
  registerOutbox: (registry) => {
    registry.register(syntheticPublicationExpiryConsumer);
  },
});

export function gamePuzzleServers(
  games: readonly PuzzleGameOffering[]
): readonly SubServer[] {
  return offersPuzzles(games) ? [GAME_PUZZLE_SERVER] : [];
}
