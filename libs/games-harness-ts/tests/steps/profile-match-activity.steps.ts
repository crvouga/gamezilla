import { expect } from 'bun:test';
import { profileMatchActivity } from '@libs/game-matchmaking-harness-ts/profile-match-activity';
import { Then, When } from '@libs/harness-ts/define';
import { openProfileAddress } from '@libs/profile-harness-ts/profile-direct-open';
import { gameOf } from './game-world';

When('{actor} opens their profile after playing', async (w, actor: string) => {
  await w.s.apply(openProfileAddress, actor, '/profile');
});

Then(
  '{actor} sees {int} finished matched game(s), {int} win(s) and {int} draw(s) on the profile',
  async (
    w,
    ...[actor, finished, won, drawn]: [string, number, number, number]
  ) => {
    const shown = await w.s.until((s) => profileMatchActivity(s, actor), {
      pred: (result) => result.finished !== null,
    });
    expect(shown.finished?.trim()).toMatch(
      new RegExp(`Finished\\s*${finished}$`)
    );
    expect(shown.won?.trim()).toMatch(new RegExp(`Wins\\s*${won}$`));
    expect(shown.drawn?.trim()).toMatch(new RegExp(`Draws\\s*${drawn}$`));
  }
);
Then(
  '{actor} sees a win in recent matched game activity',
  async (w, actor: string) => {
    const shown = await w.s.read(profileMatchActivity, actor);
    expect(shown.feed?.toLowerCase()).toContain(gameOf(w).label.toLowerCase());
    expect(shown.feed).toContain('Won');
  }
);
Then(
  '{actor} sees no recent matched game activity',
  async (w, actor: string) => {
    const shown = await w.s.read(profileMatchActivity, actor);
    expect(shown.feed).toBeNull();
    expect(shown.empty).toBe(true);
  }
);
