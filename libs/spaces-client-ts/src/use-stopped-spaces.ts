import { type Accessor, createMemo, mapArray } from 'solid-js';
import type { SpaceCardData } from './space-card-view';
import { useSpaceCardData } from './use-space-card-data';
import { useStoppedSpaceIds } from './use-stopped-space-ids';

export function useStoppedSpaces(): Accessor<readonly SpaceCardData[]> {
  const stopped = useStoppedSpaceIds();
  const cards = mapArray(stopped.spaceIds, (spaceId) =>
    useSpaceCardData(() => spaceId)
  );
  return createMemo(() =>
    cards()
      .map((card) => card())
      .filter((card) => card.stopped)
      .map((card) => ({ ...card, hostedByViewer: true }))
  );
}
