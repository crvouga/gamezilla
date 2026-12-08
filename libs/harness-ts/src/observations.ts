import { Handles } from '@libs/test-ids-shared-ts/handles';
import type { ElementLayout } from '@pkgs/ui-testing-root-shared-ts/driver';
import { ElementNotFoundError } from '@pkgs/ui-testing-root-shared-ts/element-not-found-error';
import type { Actor } from '@pkgs/ui-testing-root-shared-ts/observations';
import type { ProductHarness } from './harness';
import { nodeAt, type UiNodeHarness } from './ui-nodes';

export function actor(id: string): Actor<ProductHarness> {
  return (s) => s.actors.get(id)?.ui ?? null;
}

export const anyActor: Actor<ProductHarness> = (s) => {
  const first = s.actors.values().next().value;
  return first?.ui ?? null;
};

export function caps(s: ProductHarness): string[] {
  return [...s.session.caps];
}

export function clientIds(s: ProductHarness): string[] {
  const fromHarness = [...s.harness.clientIds()];
  if (fromHarness.length > 0) return fromHarness;
  return [...s.actors.keys()];
}

export function serverIds(s: ProductHarness): string[] {
  return [...s.harness.serverIds()];
}

export function loadBalancer(s: ProductHarness) {
  return s.harness.loadBalancer.inspect();
}

export function actorIds(s: ProductHarness): string[] {
  return [...s.actors.keys()];
}

export function partitioned(s: ProductHarness): string[] {
  return s.session.network.partitions().map(([a, b]) => `${a}|${b}`);
}

export async function bringToFront(
  s: ProductHarness,
  actorId: string
): Promise<void> {
  const handle = s.actors.get(actorId);
  if (handle === undefined) return;
  if (handle.ui.activate !== undefined) {
    await handle.ui.activate();
    return;
  }
  await nodeAt(s, actorId, [Handles.statusCurrentUser])
    ?.layout()
    .catch(() => null);
}

export async function visible(
  s: UiNodeHarness,
  actorId: string,
  path: readonly string[]
): Promise<boolean> {
  const node = nodeAt(s, actorId, path);
  if (node === null) return false;
  return node.isVisible();
}

export async function nodeText(
  s: UiNodeHarness,
  actorId: string,
  path: readonly string[]
): Promise<string | null> {
  const node = nodeAt(s, actorId, path);
  if (node === null) return null;
  try {
    return await node.text();
  } catch (err) {
    if (err instanceof ElementNotFoundError) return null;
    throw err;
  }
}

export async function nodeAttribute(
  s: UiNodeHarness,
  actorId: string,
  path: readonly string[],
  name: string
): Promise<string | null> {
  const node = nodeAt(s, actorId, path);
  if (node === null) return null;
  try {
    return await node.attribute(name);
  } catch (err) {
    if (err instanceof ElementNotFoundError) return null;
    throw err;
  }
}

export async function shownText(
  s: UiNodeHarness,
  actorId: string,
  path: readonly string[]
): Promise<string | null> {
  if (!(await visible(s, actorId, path))) return null;
  return nodeText(s, actorId, path);
}

export async function nodeLayout(
  s: ProductHarness,
  actorId: string,
  path: readonly string[]
): Promise<ElementLayout | null> {
  const node = nodeAt(s, actorId, path);
  if (node === null) return null;
  return await node.layout();
}

export async function actorHtml(
  s: ProductHarness,
  actorId: string,
  stylesheetHref?: string
): Promise<string | null> {
  const handle = s.actors.get(actorId);
  if (handle === undefined) return null;
  return handle.ui.snapshotHtml(
    stylesheetHref === undefined ? undefined : { stylesheetHref }
  );
}

export function capturedSnapshot(s: ProductHarness) {
  return s.probes.snapshot;
}
