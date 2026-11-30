import type { Keyword } from '@pkgs/keyword-shared-ts/keyword';
import {
  asKeyword,
  joinKeywordSegments,
} from '@pkgs/keyword-shared-ts/keyword';

export function keyValueRoomClientKeywords(spaceId: string): {
  committed: Keyword;
  queue: Keyword;
} {
  const body = spaceId.toLowerCase().replace(/[^a-z0-9]/g, '');
  const seg = body.length > 0 ? `s${body}` : 'sx';
  const ns = joinKeywordSegments('room', seg);
  return {
    committed: asKeyword(`${ns}/committed-kv3`),
    queue: asKeyword(`${ns}/queue-kv2`),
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
