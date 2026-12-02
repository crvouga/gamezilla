import { ATTR } from '@pkgs/observability-root-shared-ts/attributes';

export type SiteSpan = {
  readonly spanId?: string;
  readonly parentSpanId?: string;
  readonly name: string;
  readonly attributes?: Readonly<Record<string, unknown>>;
};

const ANCESTORS = 4;
const STATEMENT_CHARS = 160;

const TABLE =
  /\b(?:update|insert\s+into|delete\s+from|from|join)\s+"?([a-z_][a-z0-9_]*)"?/i;

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

function path(span: SiteSpan, spans: readonly SiteSpan[]): string {
  const byId = new Map(
    spans.flatMap((s) => (s.spanId === undefined ? [] : [[s.spanId, s]]))
  );
  const names = [span.name];
  const seen = new Set<string>();
  let parent = span.parentSpanId;
  // Each pass that does not stop adds one name, so ANCESTORS passes reach the limit.
  for (let hop = 0; hop < ANCESTORS && parent !== undefined; hop++) {
    if (seen.has(parent)) break;
    seen.add(parent);
    const found = byId.get(parent);
    if (found === undefined) break;
    names.unshift(found.name);
    parent = found.parentSpanId;
  }
  return names.join(' › ');
}

function statement(span: SiteSpan): string | null {
  const query = text(span.attributes?.[ATTR.DB_QUERY_TEXT]);
  const operation = text(span.attributes?.[ATTR.DB_OPERATION_NAME]);
  if (query === null && operation === null) return null;
  const table = query === null ? null : (TABLE.exec(query)?.[1] ?? null);
  const head = [operation, table].filter((part) => part !== null).join(' ');
  if (query === null) return head;
  const one = query.replace(/\s+/g, ' ').trim();
  const preview =
    one.length > STATEMENT_CHARS ? `${one.slice(0, STATEMENT_CHARS)}…` : one;
  return head === '' ? preview : `${head}: ${preview}`;
}

export function failingSpanSite(
  span: SiteSpan,
  spans: readonly SiteSpan[]
): string {
  const ran = statement(span);
  const where = path(span, spans);
  return ran === null ? where : `${where} (${ran})`;
}
