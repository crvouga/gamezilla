import { taggedUsername } from '@libs/harness-ts/run-scope';
import type { HarnessWorld } from '@libs/harness-ts/spec-world';

export function usernameKey(actor: string): string {
  return `username:${actor}`;
}

export function rememberedUsername(w: HarnessWorld, actor: string): string {
  const name = w.memo.get(usernameKey(actor));
  return typeof name === 'string' ? name : actor;
}

export function fixtureUsername(
  w: Pick<HarnessWorld, 'memo'>,
  name: string
): string {
  const suffix = w.memo.get(`username-suffix:${name.toLowerCase()}`);
  return typeof suffix === 'string' ? name + suffix : name;
}

export function claimFixtureUsername(
  w: Pick<HarnessWorld, 'memo'>,
  name: string,
  tag: string | null
): string {
  const key = `username-suffix:${name.toLowerCase()}`;
  if (!w.memo.has(key))
    w.memo.set(key, taggedUsername(name, tag).slice(name.length));
  return fixtureUsername(w, name);
}
