import type { Timers } from '@pkgs/clock-shared-ts/types';
import { createContext, useContext } from 'solid-js';

const LAND_POLL_MS = 100;
const LAND_POLLS = 40;

export type SpaceAdmissionsInFlight = {
  readonly record: (spaceId: string, mutationId: string) => void;
  readonly get: (spaceId: string) => string | null;
  readonly forget: (spaceId: string) => void;
  readonly recordStart: (spaceId: string, mutationId: string) => void;
  readonly startedHere: (spaceId: string) => boolean;
};

export function createSpaceAdmissionsInFlight(): SpaceAdmissionsInFlight {
  const inFlight = new Map<string, string>();
  const started = new Set<string>();
  return {
    record: (spaceId, mutationId) => {
      inFlight.set(spaceId, mutationId);
    },
    recordStart: (spaceId, mutationId) => {
      started.add(spaceId);
      inFlight.set(spaceId, mutationId);
    },
    startedHere: (spaceId) => started.has(spaceId),
    get: (spaceId) => inFlight.get(spaceId) ?? null,
    forget: (spaceId) => {
      inFlight.delete(spaceId);
    },
  };
}

export const SpaceAdmissionsInFlightContext =
  createContext<SpaceAdmissionsInFlight | null>(null);

export function useSpaceAdmissionsInFlight(): SpaceAdmissionsInFlight | null {
  return useContext(SpaceAdmissionsInFlightContext);
}

type MutationOutcomes = {
  readonly mutationOutcome: (
    mutationId: string
  ) => Promise<'pending' | 'confirmed' | 'rejected'>;
  readonly wakeUploads: () => void;
};

function sleep(timers: Timers, ms: number): Promise<void> {
  return new Promise((resolve) => {
    timers.setTimeout(resolve, ms);
  });
}

export async function admissionLanded(
  outcomes: MutationOutcomes,
  args: { readonly mutationId: string; readonly timers: Timers }
): Promise<'pending' | 'confirmed' | 'rejected'> {
  outcomes.wakeUploads();
  for (let poll = 0; poll < LAND_POLLS; poll++) {
    const outcome = await outcomes.mutationOutcome(args.mutationId);
    if (outcome !== 'pending') return outcome;
    await sleep(args.timers, LAND_POLL_MS);
  }
  return outcomes.mutationOutcome(args.mutationId);
}
