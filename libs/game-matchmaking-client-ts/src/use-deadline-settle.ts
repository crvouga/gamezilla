import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import { multiplayerDeadlineMs } from '@libs/game-matchmaking-shared-ts/multiplayer-clock';
import { createTimedValue, useTimers } from '@pkgs/clock-client-ts/solid';
import { type Accessor, createEffect } from 'solid-js';
import {
  multiplayerSettleDue,
  unrecordedLiveResult,
} from './multiplayer-settle-due';

const RETRY_MS = 2000;

export function useDeadlineSettle(args: {
  readonly game: Accessor<MultiplayerGame | null>;
  readonly stored: Accessor<MultiplayerGame | null>;
  readonly online: Accessor<boolean>;
  readonly settle: (gameId: string) => Promise<void>;
  readonly refresh: () => Promise<void>;
}): void {
  const timers = useTimers();
  const due = createTimedValue(
    (now) => multiplayerSettleDue(args.game(), args.stored(), now),
    (value) => {
      const game = args.game();
      if (value !== null || game === null) return null;
      return multiplayerDeadlineMs(game);
    }
  );
  createEffect(
    () => (args.online() ? due() : null),
    (gameId) => {
      if (gameId === null) return;
      let active = true;
      let timer: unknown;
      const reconcile = async (): Promise<void> => {
        await args.settle(gameId);
        if (
          active &&
          unrecordedLiveResult(args.game(), args.stored()) === gameId
        )
          await args.refresh();
      };
      const attempt = () => {
        void reconcile()
          .catch(() => undefined)
          .then(() => {
            if (active && due() === gameId && args.online())
              timer = timers.setTimeout(attempt, RETRY_MS);
          });
      };
      attempt();
      return () => {
        active = false;
        if (timer !== undefined) timers.clearTimeout(timer);
      };
    }
  );
}
