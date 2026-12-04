import {
  type Context,
  context,
  createContextKey,
  type Span,
  trace,
} from '@opentelemetry/api';

import type { ObservabilityIdentity } from './identity';
import { stampIdentity } from './identity';

const SCOPE = createContextKey('@pkgs/observability.identity-scope');

export type IdentityScope = {
  identity: ObservabilityIdentity;
  readonly open: Set<Span>;
};

export function withIdentityScope<T>(run: () => T): T {
  if (scopeOf(context.active()) !== undefined) return run();
  const scope: IdentityScope = { identity: {}, open: new Set() };
  return context.with(context.active().setValue(SCOPE, scope), run);
}

export function bindIdentity(identity: ObservabilityIdentity): void {
  const scope = scopeOf(context.active());
  const active = trace.getSpan(context.active());
  if (scope === undefined) {
    if (active !== undefined) stampIdentity(active, identity);
    return;
  }
  scope.identity = { ...scope.identity, ...identity };
  for (const span of scope.open) stampIdentity(span, identity);
  if (active !== undefined && !scope.open.has(active))
    stampIdentity(active, identity);
}

export function scopeOf(source: Context): IdentityScope | undefined {
  const value: unknown = source.getValue(SCOPE);
  return isIdentityScope(value) ? value : undefined;
}

function isIdentityScope(value: unknown): value is IdentityScope {
  return (
    typeof value === 'object' &&
    value !== null &&
    'identity' in value &&
    'open' in value &&
    value.open instanceof Set
  );
}
