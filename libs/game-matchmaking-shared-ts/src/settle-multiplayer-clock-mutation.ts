import { defineMutation } from '@pkgs/sync-engine-shared-ts/define-mutation';
import { gameCommandArgs, runGameCommand } from './game-command';

export const settleMultiplayerClockMutation = defineMutation({
  name: 'settleMultiplayerClock',
  requiresOnline: true,
  pendingUx: 'pending',
  args: gameCommandArgs,
  run: (ctx, args) =>
    runGameCommand(ctx, { ...args, kind: 'settle' }, (game) => game),
});
