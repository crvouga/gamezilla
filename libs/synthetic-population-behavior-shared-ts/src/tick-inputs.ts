import type {
  OpponentDemand,
  PolicyInputs,
} from '@libs/synthetic-population-shared-ts/decision-policy';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import { observeAvailableSpaces } from './application-navigation';

export type TickContext = {
  paused: boolean;
  draining: boolean;
  elapsedMs: number;
  sessionMs: number;
  waitingOpponents?: readonly OpponentDemand[];
  reservedGames?: readonly string[];
};

/** Reads what the app currently shows and pairs it with the session state. */
export async function policyInputsFor(
  driver: Driver,
  hostingWeight: number,
  context: TickContext,
  waiting: readonly OpponentDemand[]
): Promise<PolicyInputs> {
  return {
    hasActiveMatch: false,
    hasQueueEntry: await driver.get('multiplayer-waiting').isVisible(),
    availableSpaces: await observeAvailableSpaces(driver),
    paused: context.paused,
    draining: context.draining,
    sessionElapsedMs: context.elapsedMs,
    sessionLimitMs: context.sessionMs,
    hostingWeight,
    waitingOpponents: waiting,
  };
}
