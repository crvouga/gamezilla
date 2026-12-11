import '@libs/harness-ts/platform';
import '@libs/harness-ts/sounds.steps';
import '@libs/game-session-harness-ts/puzzle-file.steps';
import '@libs/game-matchmaking-harness-ts/matched-game-app.steps';
import '@libs/friends-harness-ts/spaces.steps';
import '@libs/friends-harness-ts/space-offline.steps';
import '@libs/friends-harness-ts/space-idle.steps';
import '@libs/friends-harness-ts/space-device-control.steps';
import '@libs/friends-harness-ts/space-unreachable.steps';
import '@libs/friends-harness-ts/friends.steps';
import '@libs/profile-harness-ts/profile.steps';
import '@libs/profile-harness-ts/auth.steps';
import '@libs/account-privacy-harness-ts/privacy.steps';
import '@libs/account-privacy-harness-ts/exports.steps';
import { sharedSpecificationNeeds } from '@libs/games-harness-ts/game-conformance';
import type { Actor } from '@libs/harness-ts/parameter-types';
import { useHarnessWorld } from '@libs/harness-ts/spec-world';
import { defineScenarioVariants } from '@pkgs/gherkin-shared-ts/registry';
import {
  conformanceVariants,
  declareRequiredGames,
  openConformanceHarness,
} from '../conformance-world';
import { puzzleProgressBeforeDeletion } from './deleted-account-progress.steps';
import { gameSessionBeforeDeletion } from './game-session-privacy.steps';
import { deviceOffline, playsMatchedGames } from './matched-game-connection';

defineScenarioVariants((ctx) => conformanceVariants(ctx.featureUri));
declareRequiredGames();

const modules = new Bun.Glob('**/*.steps.ts').scanSync(import.meta.dir);
for (const file of [...modules].sort()) await import(`./${file}`);

useHarnessWorld(openConformanceHarness, (w) => ({
  beforeAccountDeletion: (actor: Actor) =>
    sharedSpecificationNeeds(w.ctx.featureUri).includes('puzzles')
      ? puzzleProgressBeforeDeletion(w, actor)
      : gameSessionBeforeDeletion(w, actor),
  beforePhoneOffline: async (actor: Actor) => {
    if (playsMatchedGames(w, actor)) await deviceOffline(w, actor);
  },
}));
