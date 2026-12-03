import { type Accessor, createMemo } from 'solid-js';
import { useCurrentSpaceIds } from './use-current-space-ids';

export function useSpaceMiniplayerVisibleSpaceIds(): Accessor<string[]> {
  const current = useCurrentSpaceIds();
  return createMemo(() => {
    if (current.isLoading() || current.entries().length === 0) {
      return [];
    }
    return current.entries().map((e) => e.spaceId);
  });
}
