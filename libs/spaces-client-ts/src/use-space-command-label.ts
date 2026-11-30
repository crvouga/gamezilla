import type { Accessor } from 'solid-js';
import { useSpaceDisplayTitle } from './use-space-display-title';

export function useSpaceCommandLabel(
  spaceId: string | Accessor<string>
): Accessor<string> {
  return useSpaceDisplayTitle(spaceId);
}
