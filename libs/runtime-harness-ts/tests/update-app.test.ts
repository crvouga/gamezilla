import '@libs/harness-ts/preload';
import { expect, test } from 'bun:test';
import type { ProductHarness } from '@libs/harness-ts/harness';
import {
  leaveAppOutdated,
  updateApp,
  updateRequested,
} from '@libs/runtime-harness-ts/app-lifecycle';
import { openHarness } from './open-app-harness';

const buildOf = (s: ProductHarness, actor: string) =>
  s.harness.appBuilds.of(actor);

// regression: browser-update-app-heals-unmodelled-network
test('updating a live browser app reopens it on the current build and back online', async () => {
  await using s = await openHarness();
  await s.apply(leaveAppOutdated, 'alice');
  await s.apply(updateApp, 'alice');
  expect(await s.read(buildOf, 'alice')).toBe('current');
  expect(await s.read(updateRequested, 'alice')).toBe(false);
}, 240_000);
