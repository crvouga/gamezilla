import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { z } from 'zod';
import { multiplayerSpaceControl } from './multiplayer-device-control';
import { beginOpponentSearch } from './opponent-search';

export const findOpponentMutation = defineMutation({
  name: 'findChessOpponent',
  requiresOnline: true,
  pendingUx: 'pending',
  args: z.object({
    spaceId: z.string().min(1),
    spaceControl: multiplayerSpaceControl.optional(),
    requestId: z.string().min(1),
    timeControl: z.string().min(1).max(32),
  }),
  run: (ctx, args) => beginOpponentSearch(ctx, args),
});
