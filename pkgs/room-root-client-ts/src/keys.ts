import type { Keyword } from '@pkgs/keyword-shared-ts/keyword';
import {
  asKeyword,
  joinKeywordSegments,
} from '@pkgs/keyword-shared-ts/keyword';

function queueNamespace(namespace: string, clientId: string): string {
  const encoded = clientId
    .split('')
    .map((char) => char.charCodeAt(0).toString(16).padStart(4, '0'))
    .join('');
  const segments = encoded.match(/.{1,60}/g) ?? ['0'];
  return `${namespace}.${segments.map((segment) => `cl${segment}`).join('.')}`;
}

export function keyValueRoomClientKeywords(
  spaceId: string,
  clientId?: string
): {
  committed: Keyword;
  queue: Keyword;
} {
  const body = spaceId.toLowerCase().replace(/[^a-z0-9]/g, '');
  const seg = body.length > 0 ? `s${body}` : 'sx';
  const ns = joinKeywordSegments('room', seg);
  const queueNs = clientId === undefined ? ns : queueNamespace(ns, clientId);
  return {
    committed: asKeyword(`${ns}/committed-kv3`),
    queue: asKeyword(`${queueNs}/queue-kv2`),
  };
}

export function committedSegmentKeyword(
  committed: Keyword,
  index: number
): Keyword {
  return asKeyword(`${committed}-seg-${String(index)}`);
}

export function clientLiveCheckpointKeyword(committed: Keyword): Keyword {
  return asKeyword(`${committed}-live`);
}
