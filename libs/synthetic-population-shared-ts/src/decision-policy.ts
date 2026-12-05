import type { Random } from '@pkgs/uuid-shared-ts/create-id';

export type PolicyInputs = {
  readonly hasActiveMatch: boolean;
  readonly hasQueueEntry: boolean;
  readonly availableSpaces: readonly string[];
  readonly paused: boolean;
  readonly draining: boolean;
  readonly sessionElapsedMs: number;
  readonly sessionLimitMs: number;
  readonly hostingWeight: number;
  readonly waitingOpponents?: readonly OpponentDemand[];
};
export type OpponentDemand = {
  readonly gameId: string;
  readonly timeControl: string;
};
export type Decision = {
  activity:
    | 'playing'
    | 'matchmaking'
    | 'browsing'
    | 'hosting'
    | 'joining'
    | 'loggingOut';
  targetControlId: string | null;
  game?: OpponentDemand;
};

export function chooseActivity(input: PolicyInputs, random: Random): Decision {
  const forced = forcedDecision(input);
  if (forced !== undefined) return forced;
  const waiting = input.waitingOpponents?.[0];
  if (waiting !== undefined)
    return { activity: 'matchmaking', targetControlId: null, game: waiting };
  if (input.hasQueueEntry)
    return { activity: 'matchmaking', targetControlId: null };
  return idleDecision(input, random);
}

function forcedDecision(input: PolicyInputs): Decision | undefined {
  if (input.hasActiveMatch)
    return { activity: 'playing', targetControlId: null };
  if (
    input.paused ||
    input.draining ||
    input.sessionElapsedMs >= input.sessionLimitMs
  )
    return { activity: 'loggingOut', targetControlId: null };
  return undefined;
}

function idleDecision(input: PolicyInputs, random: Random): Decision {
  const choice = random();
  if (input.availableSpaces.length > 0 && choice < 0.4)
    return joinDecision(input.availableSpaces, random);
  if (choice < Math.max(0, Math.min(1, input.hostingWeight)))
    return { activity: 'hosting', targetControlId: null };
  return {
    activity: choice < 0.9 ? 'matchmaking' : 'browsing',
    targetControlId: null,
  };
}

function joinDecision(
  availableSpaces: readonly string[],
  random: Random
): Decision {
  const index = Math.min(
    availableSpaces.length - 1,
    Math.floor(random() * availableSpaces.length)
  );
  return {
    activity: 'joining',
    targetControlId: availableSpaces[index] ?? null,
  };
}
