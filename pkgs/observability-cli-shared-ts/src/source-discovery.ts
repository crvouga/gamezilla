import type { ObjectStore } from '@pkgs/object-store-root-shared-ts/interface';
import type { Fields } from './untrusted-fields';
import { fieldsOf, numberOf, textOf } from './untrusted-fields';

export type LocalTraceSource =
  | { readonly kind: 'ndjson'; readonly path: string }
  | { readonly kind: 'tempo'; readonly url: string };

type ManifestCandidate = {
  readonly instanceId: string;
  readonly startedAtMs: number;
  readonly source: LocalTraceSource;
};

function tempoSource(value: unknown): LocalTraceSource | null {
  if (typeof value !== 'string') return null;
  const url = new URL(value);
  if (
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    url.username !== '' ||
    url.password !== ''
  )
    return null;
  return { kind: 'tempo', url: url.toString().replace(/\/$/, '') };
}

function localSource(item: Fields): LocalTraceSource | null {
  const traceDir = textOf(item['observabilityTraceDir']);
  if (traceDir !== undefined && traceDir.length > 0 && !traceDir.includes('\0'))
    return { kind: 'ndjson', path: traceDir };
  return tempoSource(item['observabilityTempoUrl']);
}

function candidate(value: unknown): ManifestCandidate | null {
  const item = fieldsOf(value);
  if (item === undefined) return null;
  const instanceId = textOf(item['instanceId']);
  const startedAtMs = numberOf(item['startedAtMs']);
  if (instanceId === undefined || startedAtMs === undefined) return null;
  const source = localSource(item);
  if (source === null) return null;
  return { instanceId, startedAtMs, source };
}

async function manifestCandidate(
  body: ReadableStream<Uint8Array>
): Promise<ManifestCandidate | null> {
  try {
    return candidate(JSON.parse(await new Response(body).text()));
  } catch {
    // A manifest that is unreadable or malformed is not a usable source.
    return null;
  }
}

export async function discoverLatestLocalTraceSource(
  manifests: ObjectStore
): Promise<LocalTraceSource | null> {
  const found: ManifestCandidate[] = [];
  for (const key of await manifests.listKeys()) {
    if (!key.endsWith('.json')) continue;
    const object = await manifests.get(key);
    if (object === null) continue;
    const parsed = await manifestCandidate(object.body);
    if (parsed !== null) found.push(parsed);
  }
  found.sort(
    (a, b) =>
      b.startedAtMs - a.startedAtMs ||
      (a.instanceId < b.instanceId ? -1 : Number(a.instanceId > b.instanceId))
  );
  return found[0]?.source ?? null;
}
