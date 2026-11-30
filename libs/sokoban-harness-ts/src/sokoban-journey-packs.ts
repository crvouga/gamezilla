import { seedHarnessPacks } from '@libs/game-puzzle-harness-ts/seed-harness-packs';
import { sokobanPuzzleContent } from '@libs/sokoban-shared-ts/sokoban-puzzle-content';
import { sokobanStarterPack } from '@libs/sokoban-shared-ts/sokoban-starter-pack';

export async function seedSokobanJourneyPacks(
  sqlClient: Parameters<typeof seedHarnessPacks>[0]
): Promise<void> {
  await seedHarnessPacks(sqlClient, [
    {
      gameId: 'sokoban',
      rulesVersion: sokobanPuzzleContent.rulesVersion,
      packs: [sokobanStarterPack],
    },
  ]);
}
