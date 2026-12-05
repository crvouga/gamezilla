import type { PublishedJourneyPack } from '@libs/game-puzzle-harness-ts/content-journey-pack';
import { stepsFor } from '@pkgs/gherkin-shared-ts/registry';
import type { JourneyWorld } from './journey-types';
import {
  beginSokobanAuthoring,
  observeSokobanPack,
  publishSokobanPack,
  type SokobanAuthoring,
} from './sokoban-authoring-journey';
import {
  continueSokobanOnOtherDevice,
  finishSokobanPuzzle,
  observeNextSokobanPuzzle,
  observeSokobanWhereStopped,
  playSokobanPartway,
  type SokobanContinuity,
} from './sokoban-continuity-journey';
import {
  keepSokobanWorkOffline,
  observePublicationWaiting,
  observeReconnectedSokoban,
  publishSokobanWhileOffline,
  reconnectSokobanPeople,
  type SokobanOfflineJourney,
} from './sokoban-offline-journey';

type SokobanRemembered =
  | { readonly kind: 'authoring'; readonly value: SokobanAuthoring }
  | { readonly kind: 'pack'; readonly value: PublishedJourneyPack }
  | { readonly kind: 'continuity'; readonly value: SokobanContinuity }
  | { readonly kind: 'offline'; readonly value: SokobanOfflineJourney };

type World = JourneyWorld & { memo: Map<string, SokobanRemembered> };
const { When, Then } = stepsFor<World>();

function rememberedEntry(w: World, key: string): SokobanRemembered {
  const entry = w.memo.get(key);
  if (entry === undefined) throw new Error(`The ${key} journey has not run`);
  return entry;
}

function rememberedAuthoring(w: World): SokobanAuthoring {
  const entry = rememberedEntry(w, 'sokoban-authoring');
  if (entry.kind !== 'authoring')
    throw new Error('The sokoban-authoring journey has not run');
  return entry.value;
}

function rememberedPack(w: World): PublishedJourneyPack {
  const entry = rememberedEntry(w, 'sokoban-pack');
  if (entry.kind !== 'pack')
    throw new Error('The sokoban-pack journey has not run');
  return entry.value;
}

function rememberedContinuity(w: World): SokobanContinuity {
  const entry = rememberedEntry(w, 'sokoban-continuity');
  if (entry.kind !== 'continuity')
    throw new Error('The sokoban-continuity journey has not run');
  return entry.value;
}

function rememberedOffline(w: World): SokobanOfflineJourney {
  const entry = rememberedEntry(w, 'sokoban-offline');
  if (entry.kind !== 'offline')
    throw new Error('The sokoban-offline journey has not run');
  return entry.value;
}

When(
  'Alice authors and playtests a Sokoban puzzle from a fresh device',
  async (w) => {
    w.memo.set('sokoban-authoring', {
      kind: 'authoring',
      value: await beginSokobanAuthoring(w.journey),
    });
  }
);

When(
  'Alice publishes it in a new pack after another Sokoban puzzle',
  async (w) => {
    const authoring = rememberedAuthoring(w);
    w.memo.set('sokoban-pack', {
      kind: 'pack',
      value: await publishSokobanPack(w.journey, authoring),
    });
  }
);

Then("Bob discovers the Sokoban pack in Alice's chosen order", async (w) => {
  await observeSokobanPack(w.journey, rememberedPack(w));
});

When(
  'Bob plays a Sokoban puzzle of a pack partway and closes the app',
  async (w) => {
    w.memo.set('sokoban-continuity', {
      kind: 'continuity',
      value: await playSokobanPartway(w.journey),
    });
  }
);

When('Bob continues that Sokoban puzzle on his other device', async (w) => {
  await continueSokobanOnOtherDevice(w.journey, rememberedContinuity(w));
});

Then('Bob sees his Sokoban attempt exactly where he stopped', async (w) => {
  await observeSokobanWhereStopped(w.journey, rememberedContinuity(w));
});

When('Bob finishes that Sokoban puzzle', async (w) => {
  await finishSokobanPuzzle(w.journey);
});

Then('Bob is offered the next puzzle of that Sokoban pack', async (w) => {
  await observeNextSokobanPuzzle(w.journey, rememberedContinuity(w));
});

When(
  'Alice edits a Sokoban draft and Bob plays the Sokoban starter pack offline',
  async (w) => {
    w.memo.set('sokoban-offline', {
      kind: 'offline',
      value: await keepSokobanWorkOffline(w.journey),
    });
  }
);

When('Alice publishes that Sokoban draft while offline', async (w) => {
  await publishSokobanWhileOffline(w.journey);
});

Then('Alice is told publication waits for her connection', async (w) => {
  await observePublicationWaiting(w.journey);
});

When('their connection returns', async (w) => {
  await reconnectSokobanPeople(w.journey);
});

Then(
  "both people keep their Sokoban work and Bob discovers Alice's Sokoban puzzle",
  async (w) => {
    await observeReconnectedSokoban(w.journey, rememberedOffline(w));
  }
);
