import type { Span } from '@opentelemetry/api';
import { connectionAttributes } from '@pkgs/observability-root-shared-ts/connection-place';

export function stampConnectionPlace(span: Span, request: Request): void {
  const attributes = connectionAttributes(connectionFacts(request));
  for (const [key, value] of Object.entries(attributes)) {
    span.setAttribute(key, value);
  }
}

function isConnectionFacts(
  value: unknown
): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null;
}

function connectionFacts(
  request: Request
): Readonly<Record<string, unknown>> | undefined {
  const candidate: unknown = 'cf' in request ? request.cf : undefined;
  return isConnectionFacts(candidate) ? candidate : undefined;
}
