import { expect } from 'bun:test';
import { Then } from '@libs/harness-ts/define';
import type { Actor } from '@libs/harness-ts/parameter-types';
import { stopOffered } from '@libs/spaces-harness-ts/space-stopping-ui-reads';

Then('{actor} can stop the space', async (w, actor: Actor) => {
  expect(await w.s.read(stopOffered, actor)).toBe(true);
});

Then('{actor} is not offered to stop the space', async (w, actor: Actor) => {
  expect(await w.s.read(stopOffered, actor)).toBe(false);
});
