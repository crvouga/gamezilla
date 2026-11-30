import type { CreateId } from '@pkgs/uuid-shared-ts/create-id';
import type { ProductHarness } from './harness';
import { productExtra } from './harness';
import { ACTOR_IDS } from './parameter-types';

export function runTag(s: ProductHarness): string | null {
  const http = productExtra(s).http;
  return http.kind === 'stack' ? http.accountTag : null;
}

export function taggedCreateId(
  createId: CreateId,
  tag: string | null
): CreateId {
  if (tag === null) return createId;
  if (!/^[0-9a-f]{8}$/.test(tag))
    throw new Error(`A run tag is eight hex digits, not ${tag}`);
  return () => `${tag}${createId().slice(8)}`;
}

export function taggedUsername(name: string, tag: string | null): string {
  return tag === null ? name : `${name}_${tag}`;
}

const ACTOR_USERNAMES: ReadonlySet<string> = new Set(Object.values(ACTOR_IDS));

export function taggedActorUsername(name: string, tag: string | null): string {
  return ACTOR_USERNAMES.has(name) ? taggedUsername(name, tag) : name;
}

export function actorUsername(s: ProductHarness, name: string): string {
  return taggedActorUsername(name, runTag(s));
}

export function runScopedCreateId(s: ProductHarness): CreateId {
  return taggedCreateId(s.session.ports.createId, runTag(s));
}

export function runScopedUsername(s: ProductHarness, actorId: string): string {
  return taggedUsername(actorId, runTag(s));
}
