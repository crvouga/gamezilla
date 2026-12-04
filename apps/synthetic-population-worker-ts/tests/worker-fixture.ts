import type {
  SessionInput,
  SessionOutput,
} from '@apps/synthetic-population-worker-ts/session-messages';
import type { SessionWorker } from '@apps/synthetic-population-worker-ts/session-worker';
import {
  createWorkerRpc,
  type WorkerAssignment,
} from '@apps/synthetic-population-worker-ts/worker-rpc';
import { DEFAULT_SYNTHETIC_POPULATION_CONFIG } from '@libs/synthetic-population-shared-ts/config';
import {
  personaRandom,
  provisionPersona,
} from '@libs/synthetic-population-shared-ts/persona';
import { syntheticAddress } from '@libs/synthetic-population-shared-ts/synthetic-address';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import { createNoopLogger } from '@pkgs/logger-shared-ts/logger';
import { createHarnessIds } from '@pkgs/uuid-shared-ts/seeded-create-id';
import { type Context, Hono } from 'hono';

export class ControlledRealm implements SessionWorker {
  readonly messages: SessionInput[] = [];
  terminated = false;
  private readonly listeners = new Set<(value: SessionOutput) => void>();
  private readonly errors = new Set<(message: string) => void>();
  post(value: SessionInput) {
    this.messages.push(value);
  }
  subscribe(listener: (value: SessionOutput) => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  onError(listener: (message: string) => void) {
    this.errors.add(listener);
    return () => this.errors.delete(listener);
  }
  emit(value: SessionOutput) {
    for (const listener of this.listeners) listener(value);
  }
  fail() {
    for (const listener of this.errors) listener('realm interrupted');
  }
  terminate() {
    this.terminated = true;
  }
}

type FixtureState = {
  claimed: boolean;
  renewStatus: number;
  inboxLink: string | null;
  inboxStatus: number;
  holdRelease: boolean;
  releaseWaiter: (() => void) | undefined;
};

function fixtureAssignment(
  clock: Clock,
  createId: () => string
): WorkerAssignment {
  return {
    lease: {
      userId: createId(),
      workerId: createId(),
      generation: 1,
      expiresAt: new Date(clock.now() + 60_000).toISOString(),
    },
    username: 'Cedar',
    email: syntheticAddress('cedar'),
    registered: true,
    persona: provisionPersona('cedar', personaRandom('cedar'), {
      games: ['some-game'],
      population: [],
      nowMs: clock.now(),
    }),
    deviceId: createId(),
    checkpoint: null,
    config: { ...DEFAULT_SYNTHETIC_POPULATION_CONFIG, desired: 1 },
  };
}

function renewResponse(
  c: Context,
  assignment: WorkerAssignment,
  state: FixtureState
) {
  if (state.renewStatus !== 200) return c.json({ error: 'expired' }, 409);
  return c.json({
    renewal: {
      expiresAt: assignment.lease.expiresAt,
      paused: false,
      inspectionRequestedAt: null,
      commands: [],
      config: assignment.config,
      draining: false,
    },
  });
}

function claimResponse(
  c: Context,
  assignment: WorkerAssignment,
  state: FixtureState
) {
  const value = state.claimed ? null : assignment;
  state.claimed = true;
  return c.json({ assignment: value });
}

function signInLinkResponse(c: Context, state: FixtureState) {
  if (state.inboxStatus !== 200)
    return c.json({ error: 'Worker Lease expired or replaced' }, 409);
  const link = state.inboxLink;
  state.inboxLink = null;
  return c.json({ link });
}

async function fixtureAction(
  action: string,
  c: Context,
  assignment: WorkerAssignment,
  state: FixtureState
) {
  if (action === 'heartbeat') return c.json({ config: assignment.config });
  if (action === 'claim') return claimResponse(c, assignment, state);
  if (action === 'renew') return renewResponse(c, assignment, state);
  if (action === 'take-sign-in-link') return signInLinkResponse(c, state);
  if (action === 'release' && state.holdRelease)
    await new Promise<void>((resolve) => {
      state.releaseWaiter = resolve;
    });
  return null;
}

function fixtureServer(
  assignment: WorkerAssignment,
  state: FixtureState,
  calls: string[]
) {
  return new Hono().post(
    '/api/synthetic-population-worker/:action',
    async (c) => {
      const action = c.req.param('action');
      calls.push(action);
      const answered = await fixtureAction(action, c, assignment, state);
      return answered ?? c.json({ accepted: true, released: true });
    }
  );
}

export function workerFixture() {
  const { clock, timers } = createHarnessClock({
    startMs: Date.UTC(2026, 0, 1),
  });
  const { createId } = createHarnessIds(812);
  const assignment = fixtureAssignment(clock, createId);
  const state: FixtureState = {
    claimed: false,
    renewStatus: 200,
    inboxLink: null,
    inboxStatus: 200,
    holdRelease: false,
    releaseWaiter: undefined,
  };
  const calls: string[] = [];
  const server = fixtureServer(assignment, state, calls);
  return {
    assignment,
    calls,
    clock,
    timers,
    log: createNoopLogger(),
    rpc: createWorkerRpc('http://localhost', 'fixture', async (input, init) =>
      server.fetch(new Request(input, init))
    ),
    blockRelease: () => {
      state.holdRelease = true;
    },
    release: () => state.releaseWaiter?.(),
    refuseRenewal: () => {
      state.renewStatus = 409;
    },
    mail: (link: string) => {
      state.inboxLink = link;
    },
    refuseInbox: () => {
      state.inboxStatus = 409;
    },
  };
}

export async function settleWorker(): Promise<void> {
  for (let i = 0; i < 50; i += 1) await Promise.resolve();
}
