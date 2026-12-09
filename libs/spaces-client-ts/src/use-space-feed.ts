import {
  createSpaceFeed,
  type SpaceFeedItem,
} from '@libs/spaces-shared-ts/space-feed';
import { useNamedRoomLog } from '@pkgs/room-root-client-ts/room-clients-context';
import { type Accessor, createMemo } from 'solid-js';
import { useOptionalSpaceModule } from './space-module-context';
import { SPACE_ROOM_NAME } from './use-space-room-selector';

export function useSpaceFeed(): Accessor<readonly SpaceFeedItem[]> {
  const log = useNamedRoomLog(SPACE_ROOM_NAME);
  const module = useOptionalSpaceModule();
  const feed = createMemo(() => createSpaceFeed(module?.feedProjectors));
  return createMemo(() => feed()(log()));
}
