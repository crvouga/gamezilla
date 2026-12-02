import '@libs/runtime-harness-ts/game-journey.steps';
import '@libs/runtime-harness-ts/pong-journey.steps';
import '@libs/runtime-harness-ts/quoridor-journey.steps';
import '@libs/runtime-harness-ts/pong-journey.steps';
import '@libs/account-privacy-harness-ts/privacy.steps';

import '@libs/harness-ts/platform';
import '@libs/friends-harness-ts/friends.steps';
import '@libs/profile-harness-ts/profile.steps';
import '@libs/runtime-harness-ts/journeys.steps';

import { useHarnessWorld } from '@libs/harness-ts/spec-world';
import { openHarness } from '../open-app-harness';
import { harnessJourneyHost } from './journey-harness-host';

const modules = new Bun.Glob('**/*.steps.ts').scanSync(import.meta.dir);
for (const file of [...modules].sort()) await import(`./${file}`);

useHarnessWorld(openHarness, (w) => ({ journey: harnessJourneyHost(w) }));
