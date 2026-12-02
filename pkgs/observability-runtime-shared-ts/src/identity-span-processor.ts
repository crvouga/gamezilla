import type { Context } from '@opentelemetry/api';
import type {
  ReadableSpan,
  Span as SdkSpan,
  SpanProcessor,
} from '@opentelemetry/sdk-trace-base';

import type {
  IdentitySource,
  ObservabilityIdentity,
} from '@pkgs/observability-root-shared-ts/identity';
import { stampIdentity } from '@pkgs/observability-root-shared-ts/identity';
import type { IdentityScope } from '@pkgs/observability-root-shared-ts/identity-scope';
import { scopeOf } from '@pkgs/observability-root-shared-ts/identity-scope';

// The span is kept beside its scope so that onEnd removes the exact object
// that onStart added, without re-typing the ended span.
type OpenSpan = { readonly scope: IdentityScope; readonly span: SdkSpan };

export class IdentitySpanProcessor implements SpanProcessor {
  readonly #identity: IdentitySource | undefined;
  readonly #scopes = new WeakMap<object, OpenSpan>();

  constructor(identity?: IdentitySource) {
    this.#identity = identity;
  }

  onStart(span: SdkSpan, parentContext: Context): void {
    const fixed: ObservabilityIdentity = this.#identity?.() ?? {};
    stampIdentity(span, fixed);
    const scope = scopeOf(parentContext);
    if (scope === undefined) return;
    stampIdentity(span, scope.identity);
    scope.open.add(span);
    this.#scopes.set(span, { scope, span });
  }

  onEnd(span: ReadableSpan): void {
    const open = this.#scopes.get(span);
    if (open !== undefined) open.scope.open.delete(open.span);
    this.#scopes.delete(span);
  }

  forceFlush(): Promise<void> {
    return Promise.resolve();
  }

  shutdown(): Promise<void> {
    return Promise.resolve();
  }
}
