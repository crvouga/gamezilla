import { expect, test } from 'bun:test';
import {
  offeredGameChoices,
  openGameChoice,
  pickGame,
} from '@libs/game-session-harness-ts/game-navigation';
import { readGameSessionScreen } from '@libs/game-session-harness-ts/game-session-screen';
import { signInWithGoogle } from '@libs/harness-ts/auth-actions';
import { createSpace } from '@libs/spaces-harness-ts/space-actions';
import { openHarness } from './open-hearts-harness';

// regression: hearts-harness-retired-session-choice
// Literal input: Hearts' seating steps opened the retired `game-session`
// choice; Hearts now offers play against people as `vs-human`.
test('Hearts is played with people through the vs-human choice', async () => {
  await using s = await openHarness();
  await s.apply(signInWithGoogle, 'alice');
  await s.apply(createSpace, 'alice');
  await s.apply(pickGame, 'alice', 'hearts');
  const offered = await s.read(offeredGameChoices, 'alice');
  expect(offered).toContain('vs-human');
  expect(offered as readonly string[]).not.toContain('game-session');
  await s.apply(openGameChoice, 'alice', 'vs-human');
  expect(await s.read(readGameSessionScreen, 'alice')).not.toBeNull();
}, 30_000);
