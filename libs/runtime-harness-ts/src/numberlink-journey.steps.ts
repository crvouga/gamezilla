import type { PublishedJourneyPack } from '@libs/game-puzzle-harness-ts/content-journey-pack';
import { stepsFor } from '@pkgs/gherkin-shared-ts/registry';
import type { JourneyWorld } from './journey-types';
import {
  authorNumberlinkJourney,
  observeNumberlinkJourneyPack,
} from './numberlink-authoring-journey';
import {
  continueNumberlinkAcrossDevices,
  type NumberlinkContinuity,
  observeNumberlinkContinuity,
} from './numberlink-continuity-journey';
import {
  keepNumberlinkOfflineWork,
  type NumberlinkOfflineJourney,
  observeKeptOfflineNumberlink,
} from './numberlink-offline-journey';
import {
  type NumberlinkRevisionJourney,
  observeEarlierNumberlink,
  reviseNumberlinkJourney,
} from './numberlink-revision-journey';

type NumberlinkRemembered =
  | { readonly kind: 'pack'; readonly value: PublishedJourneyPack }
  | { readonly kind: 'continuity'; readonly value: NumberlinkContinuity }
  | { readonly kind: 'revision'; readonly value: NumberlinkRevisionJourney }
  | { readonly kind: 'offline'; readonly value: NumberlinkOfflineJourney };

const { When, Then } = stepsFor<
  JourneyWorld & { memo: Map<string, NumberlinkRemembered> }
>();

When(
  'Alice authors, playtests and publishes a Numberlink pack from a fresh device',
  async (w) => {
    w.memo.set('numberlink-pack', {
      kind: 'pack',
      value: await authorNumberlinkJourney(w.journey),
    });
  }
);

Then("Bob discovers the Numberlink pack in Alice's chosen order", async (w) => {
  const pack = w.memo.get('numberlink-pack');
  if (pack?.kind !== 'pack')
    throw new Error('Alice has not published her Numberlink pack');
  await observeNumberlinkJourneyPack(w.journey, pack.value);
});

When(
  'Bob plays a Numberlink pack, closes the app and continues on his other device',
  async (w) => {
    w.memo.set('numberlink-continuity', {
      kind: 'continuity',
      value: await continueNumberlinkAcrossDevices(w.journey),
    });
  }
);

Then(
  'Bob keeps his Numberlink attempt and can continue that pack',
  async (w) => {
    const kept = w.memo.get('numberlink-continuity');
    if (kept?.kind !== 'continuity')
      throw new Error('The cross-device Numberlink journey has not run');
    await observeNumberlinkContinuity(w.journey, kept.value);
  }
);

When(
  'Alice republishes Numberlink after Bob has started her pack',
  async (w) => {
    w.memo.set('numberlink-revision', {
      kind: 'revision',
      value: await reviseNumberlinkJourney(w.journey),
    });
  }
);

Then(
  'Bob can resume his Numberlink attempt in the unchanged pack edition',
  async (w) => {
    const kept = w.memo.get('numberlink-revision');
    if (kept?.kind !== 'revision')
      throw new Error('The Numberlink revision journey has not run');
    await observeEarlierNumberlink(w.journey, kept.value);
  }
);

When(
  'Alice authors Numberlink and Bob plays an available Numberlink pack offline',
  async (w) => {
    w.memo.set('numberlink-offline', {
      kind: 'offline',
      value: await keepNumberlinkOfflineWork(w.journey),
    });
  }
);

Then(
  'both people keep their Numberlink work when the connection returns',
  async (w) => {
    const kept = w.memo.get('numberlink-offline');
    if (kept?.kind !== 'offline')
      throw new Error('The offline Numberlink journey has not run');
    await observeKeptOfflineNumberlink(w.journey, kept.value);
  }
);
