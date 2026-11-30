import type { Scheduler as VirtualScheduler } from '@pkgs/harness-root-shared-ts/scheduler';
import type { SeededRng } from '@pkgs/uuid-shared-ts/seeded-rng';
import type { HarnessClient } from './client';
import type { InvariantViolation } from './invariant-tracker';
import type { HarnessNet } from './net-effect';
import type { SyncNetwork } from './network';
import type { HarnessNode } from './node';
import type { HarnessServer } from './server';
import type { LocalStorageTamper } from './storage-faults';
import type { StoragePressureKind } from './storage-pressure';
import type { HarnessTraffic } from './traffic';
import type { AddClientArgs } from './types';

export type SyncHarnessRuntime = {
  readonly seed: bigint;
  readonly clock: { now(): number };
  readonly rng: SeededRng;
  readonly scheduler: VirtualScheduler;
  readonly network: SyncNetwork;
  readonly server: HarnessServer;
  readonly clients: ReadonlyMap<string, HarnessClient>;
  readonly nextId: () => string;
  readonly addClient: (args: AddClientArgs) => Promise<HarnessClient>;
  readonly net: (nodeId: string, traffic?: HarnessTraffic) => HarnessNet;
  readonly node: (id: string) => HarnessNode;
  readonly isSchedulerQuiescent: () => boolean;
  readonly pendingEventCount: () => number;
  readonly checkInvariants: () => Promise<InvariantViolation | null>;
  readonly recoverAll: () => Promise<void>;
  readonly drainUntilInSync: () => Promise<void>;
  readonly tamperLocalStorage: (
    clientId: string,
    tamper: LocalStorageTamper
  ) => Promise<void>;
  readonly armStoragePressure: (
    clientId: string,
    kind: StoragePressureKind,
    afterStatements?: number
  ) => void;
  readonly clearStoragePressure: (clientId?: string) => void;
  readonly armFailNextOpen: (clientId: string) => void;
  readonly clearFailNextOpen: (clientId?: string) => void;
  readonly brokerCrash: () => void;
  readonly brokerRestart: () => Promise<void>;
  readonly clearEdgeFaults: () => void;
  readonly dispose: () => Promise<void>;
  readonly [Symbol.asyncDispose]: () => Promise<void>;
};
