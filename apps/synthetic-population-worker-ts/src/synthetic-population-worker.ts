import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type { Logger } from '@pkgs/logger-shared-ts/logger';
import { ManagedSession } from './managed-session';
import type { SessionWorker } from './session-worker';
import { TimerLoop } from './timer-loop';
import type { WorkerAssignment, WorkerRpc } from './worker-rpc';

export type WorkerSettings = {
  id: string;
  origin: string;
  version: string;
  capacity: number;
  shutdownMs: number;
  games: readonly string[];
};
export type WorkerPorts = {
  clock: Clock;
  timers: Timers;
  rpc: WorkerRpc;
  spawn: () => SessionWorker;
  resources: () => {
    memoryBytes: number | null;
    cpuMilliseconds: number | null;
  };
  log: Logger;
};

const HEARTBEAT_MS = 5_000;

export class SyntheticPopulationWorker {
  private readonly sessions = new Map<string, ManagedSession>();
  private readonly heartbeat: TimerLoop;
  private draining = false;
  private stopped = false;
  private ready = false;
  private leaseFailures = 0;
  private desired = 0;
  private drainTimer: unknown;
  private finished: (() => void) | null = null;
  private ticking = false;
  private completion: Promise<void> | null = null;
  constructor(
    private readonly settings: WorkerSettings,
    private readonly ports: WorkerPorts
  ) {
    this.heartbeat = new TimerLoop(ports.timers, () => this.tick());
  }
  status() {
    return {
      workerId: this.settings.id,
      version: this.settings.version,
      ready: this.ready && !this.draining,
      draining: this.draining,
      active: this.sessions.size,
      capacity: this.settings.capacity,
      leaseFailures: this.leaseFailures,
      desired: this.desired,
    };
  }
  async start(): Promise<void> {
    await this.tick();
  }
  private scheduleHeartbeat(): void {
    if (this.stopped) return;
    this.heartbeat.arm(HEARTBEAT_MS);
  }
  private async tick(): Promise<void> {
    if (this.ticking || this.stopped) return;
    this.ticking = true;
    try {
      const config = await this.sendHeartbeat();
      await this.renewSessions();
      await this.claimSessions(config.capacityPerWorker);
    } catch (error) {
      this.ready = false;
      this.ports.log.warn(
        'Synthetic Population Worker coordination unavailable',
        {
          error: error instanceof Error ? error.message : 'Unknown failure',
        }
      );
    } finally {
      this.ticking = false;
      this.scheduleHeartbeat();
    }
  }
  private async sendHeartbeat() {
    const response = await this.ports.rpc.heartbeat.$post({
      json: {
        workerId: this.settings.id,
        version: this.settings.version,
        capacity: this.settings.capacity,
        draining: this.draining,
        leaseFailures: this.leaseFailures,
        games: [...this.settings.games],
        ...this.ports.resources(),
      },
    });
    if (!response.ok)
      throw new Error(
        `Synthetic Population Worker heartbeat refused (${response.status})`
      );
    const { config } = await response.json();
    this.desired = config.desired;
    this.ready = true;
    return config;
  }
  private async renewSessions(): Promise<void> {
    const results = await Promise.allSettled(
      [...this.sessions.values()].map((session) => session.renew(this.draining))
    );
    for (const result of results)
      if (result.status === 'rejected' || !result.value)
        this.leaseFailures += 1;
  }
  private async claimSessions(perWorker: number): Promise<void> {
    const target = Math.min(this.settings.capacity, perWorker);
    const claimLimit = Math.max(1, this.settings.capacity);
    for (let attempt = 0; attempt < claimLimit; attempt += 1) {
      if (!this.hasClaimRoom(target)) return;
      if (!(await this.claimNextAssignment())) return;
    }
  }
  private hasClaimRoom(target: number): boolean {
    return !this.stopped && !this.draining && this.sessions.size < target;
  }
  private async claimNextAssignment(): Promise<boolean> {
    const claim = await this.ports.rpc.claim.$post({
      json: { workerId: this.settings.id, games: [...this.settings.games] },
    });
    if (!claim.ok)
      throw new Error(
        `Synthetic Population Controller claim refused (${claim.status})`
      );
    const { assignment } = await claim.json();
    if (assignment === null) return false;
    if (this.draining || this.stopped) {
      await this.releaseAssignment(assignment);
      return false;
    }
    this.startSession(assignment);
    return true;
  }
  private async releaseAssignment(assignment: WorkerAssignment): Promise<void> {
    await this.ports.rpc.release.$post({
      json: {
        userId: assignment.lease.userId,
        workerId: assignment.lease.workerId,
        generation: assignment.lease.generation,
      },
    });
  }
  private startSession(assignment: WorkerAssignment): void {
    const session = new ManagedSession(assignment, this.settings.version, {
      ...this.ports,
      thread: this.ports.spawn(),
      onClose: () => {
        this.sessions.delete(assignment.lease.userId);
        if (this.draining && this.sessions.size === 0) this.finish();
      },
    });
    this.sessions.set(assignment.lease.userId, session);
    session.start(this.settings.origin);
  }
  drain(): Promise<void> {
    if (this.stopped) return Promise.resolve();
    if (this.completion !== null) return this.completion;
    this.draining = true;
    this.heartbeat.cancel();
    const completion = new Promise<void>((resolve) => {
      this.finished = resolve;
    });
    this.completion = completion;
    this.drainTimer = this.ports.timers.setTimeout(() => {
      for (const session of this.sessions.values()) session.abort();
      this.finish();
    }, this.settings.shutdownMs);
    void this.tick();
    if (this.sessions.size === 0) this.finish();
    return completion;
  }
  private finish(): void {
    this.stopped = true;
    this.ready = false;
    this.heartbeat.cancel();
    this.ports.timers.clearTimeout(this.drainTimer);
    this.finished?.();
    this.finished = null;
  }
}
