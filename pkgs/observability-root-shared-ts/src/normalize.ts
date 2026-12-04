import type { NarrateEvent, NarrateLink, NarrateSpan } from './narrate';
import { normalizeId } from './normalize-id';

type UnknownMap = Record<string, unknown>;
type Attributes = NarrateSpan['attributes'];
type AttributeValue = Attributes[string];

const ATTRIBUTE_WRAPPER_KEYS_IN_TRY_ORDER = [
  'stringValue',
  'boolValue',
  'intValue',
  'doubleValue',
] as const;
const ATTRIBUTE_VALUE_STEPS = 1024;

export function isObjectValue(
  value: unknown
): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function object(value: unknown): UnknownMap | undefined {
  return isObjectValue(value) ? value : undefined;
}

function string(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function number(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? value
    : undefined;
}

function otlpTimeMs(value: unknown): number | undefined {
  if (typeof value === 'string') {
    const nanos = Number(value);
    if (Number.isFinite(nanos)) return nanos / 1_000_000;
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return number(value);
}

function plainAttrValue(value: unknown): AttributeValue | undefined {
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (!Array.isArray(value)) return undefined;
  return value
    .filter(
      (item): item is string | number | boolean =>
        typeof item === 'string' ||
        typeof item === 'boolean' ||
        (typeof item === 'number' && Number.isFinite(item))
    )
    .map(String);
}

function integerAttrValue(wrapped: UnknownMap): AttributeValue | undefined {
  const integer = wrapped['intValue'];
  if (typeof integer !== 'string' || !/^-?\d+$/.test(integer)) return undefined;
  const parsed = Number(integer);
  return Number.isSafeInteger(parsed) ? parsed : integer;
}

function attrValue(value: unknown): AttributeValue | undefined {
  const pending: unknown[] = [value];
  for (let step = 0; step < ATTRIBUTE_VALUE_STEPS; step++) {
    if (pending.length === 0) return undefined;
    const candidate = pending.pop();
    const plain = plainAttrValue(candidate);
    if (plain !== undefined) return plain;
    const wrapped = object(candidate);
    if (wrapped === undefined) continue;
    const integer = integerAttrValue(wrapped);
    if (integer !== undefined) return integer;
    for (const key of [...ATTRIBUTE_WRAPPER_KEYS_IN_TRY_ORDER].reverse())
      pending.push(wrapped[key]);
  }
  return undefined;
}

function attributes(value: unknown): Attributes {
  if (Array.isArray(value)) {
    const out: Attributes = {};
    for (const item of value) {
      const entry = object(item);
      const key = string(entry?.['key']);
      const normalized = attrValue(entry?.['value']);
      if (key !== undefined && normalized !== undefined) out[key] = normalized;
    }
    return out;
  }
  const map = object(value);
  if (map === undefined) return {};
  const out: Attributes = {};
  for (const [key, raw] of Object.entries(map)) {
    const normalized = attrValue(raw);
    if (normalized !== undefined) out[key] = normalized;
  }
  return out;
}

function status(value: unknown): NarrateSpan['status'] {
  const raw = object(value)?.['code'] ?? value;
  if (raw === 2 || raw === 'STATUS_CODE_ERROR' || raw === 'error')
    return 'error';
  if (raw === 1 || raw === 'STATUS_CODE_OK' || raw === 'ok') return 'ok';
  return 'unset';
}

function event(value: unknown): NarrateEvent | undefined {
  const item = object(value);
  const name = string(item?.['name']);
  const timeMs = otlpTimeMs(
    item?.['timeUnixNano'] ?? item?.['timeMs'] ?? item?.['timestamp']
  );
  if (name === undefined || timeMs === undefined) return undefined;
  return { name, timeMs, attributes: attributes(item?.['attributes']) };
}

function link(value: unknown): NarrateLink | undefined {
  const item = object(value);
  const traceId = normalizeId(item?.['traceId'], 16);
  const spanId = normalizeId(item?.['spanId'], 8);
  if (traceId === undefined || spanId === undefined) return undefined;
  return { traceId, spanId, attributes: attributes(item?.['attributes']) };
}

function spanTiming(
  item: UnknownMap | undefined
): { readonly startTimeMs: number; readonly durationMs: number } | undefined {
  const startTimeMs = otlpTimeMs(
    item?.['startTimeUnixNano'] ?? item?.['startTimeMs'] ?? item?.['timestamp']
  );
  const endTimeMs = otlpTimeMs(
    item?.['endTimeUnixNano'] ?? item?.['endTimeMs']
  );
  const durationMs =
    number(item?.['durationMs']) ??
    (startTimeMs !== undefined && endTimeMs !== undefined
      ? endTimeMs - startTimeMs
      : undefined);
  if (startTimeMs === undefined || durationMs === undefined) return undefined;
  return { startTimeMs, durationMs };
}

function eventsOf(item: UnknownMap | undefined): NarrateEvent[] {
  const raw = item?.['events'];
  if (!Array.isArray(raw)) return [];
  return raw
    .map(event)
    .filter((item): item is NarrateEvent => item !== undefined);
}

function linksOf(item: UnknownMap | undefined): NarrateLink[] {
  const raw = item?.['links'];
  if (!Array.isArray(raw)) return [];
  return raw
    .map(link)
    .filter((item): item is NarrateLink => item !== undefined);
}

export function normalizeSpan(value: unknown): NarrateSpan | undefined {
  const item = object(value);
  const traceId = normalizeId(item?.['traceId'], 16);
  const spanId = normalizeId(item?.['spanId'], 8);
  const name = string(item?.['name']);
  const timing = spanTiming(item);
  if (
    traceId === undefined ||
    spanId === undefined ||
    name === undefined ||
    timing === undefined
  )
    return undefined;
  const spanStatus = item?.['status'];
  const parentSpanId = normalizeId(item?.['parentSpanId'], 8);
  const statusMessage = string(
    object(spanStatus)?.['message'] ?? item?.['statusMessage']
  );
  return {
    traceId,
    spanId,
    ...(parentSpanId === undefined ? {} : { parentSpanId }),
    name,
    startTimeMs: timing.startTimeMs,
    durationMs: timing.durationMs,
    status: status(spanStatus),
    ...(statusMessage === undefined ? {} : { statusMessage }),
    attributes: attributes(item?.['attributes']),
    events: eventsOf(item),
    links: linksOf(item),
  };
}

export function spansFromDocument(value: unknown): NarrateSpan[] {
  const direct = normalizeSpan(value);
  if (direct !== undefined) return [direct];
  const root = object(value);
  const resourceSpans = root?.['resourceSpans'] ?? root?.['batches'];
  if (!Array.isArray(resourceSpans)) return [];
  return resourceSpans.flatMap(spansOfResource);
}

function spansOfResource(resource: unknown): NarrateSpan[] {
  const resourceObject = object(resource);
  const resourceAttributes = attributes(
    object(resourceObject?.['resource'])?.['attributes']
  );
  const scopes = resourceObject?.['scopeSpans'];
  if (!Array.isArray(scopes)) return [];
  return scopes.flatMap((scope) => spansOfScope(scope, resourceAttributes));
}

function spansOfScope(
  scope: unknown,
  resourceAttributes: Attributes
): NarrateSpan[] {
  const items = object(scope)?.['spans'];
  if (!Array.isArray(items)) return [];
  return items.flatMap((item) => {
    const normalized = normalizeSpan(item);
    if (normalized === undefined) return [];
    return [
      {
        ...normalized,
        attributes: { ...resourceAttributes, ...normalized.attributes },
      },
    ];
  });
}
