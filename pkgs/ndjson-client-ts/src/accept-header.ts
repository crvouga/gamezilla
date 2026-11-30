import { EVENT_STREAM_CONTENT_TYPE } from '@pkgs/ndjson-shared-ts/content-type';

export function acceptsEventStream(
  acceptHeader: string | null | undefined
): boolean {
  if (acceptHeader === null || acceptHeader === undefined) return false;
  return acceptHeader.includes(EVENT_STREAM_CONTENT_TYPE);
}

export function eventStreamAcceptHeader(
  fallback: string = 'application/json'
): string {
  return `${EVENT_STREAM_CONTENT_TYPE}, ${fallback}`;
}
