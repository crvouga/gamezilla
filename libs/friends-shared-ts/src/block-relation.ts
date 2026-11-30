import { BlockChanged } from './friends-outbox-messages';
import { opponentRestrictions } from './opponent-restrictions';

export const FRIENDS_BLOCK_RELATION = {
  blocks: opponentRestrictions,
  changed: BlockChanged,
} as const;
