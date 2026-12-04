import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type { Logger } from '@pkgs/logger-shared-ts/logger';
import type { SessionOutput } from './session-messages';
import type { SessionWorker } from './session-worker';
import { ownership, type WorkerAssignment, type WorkerRpc } from './worker-rpc';

export type ManagedSessionPorts = {
  clock: Clock;
  timers: Timers;
  rpc: WorkerRpc;
  thread: SessionWorker;
  log: Logger;
  onClose: () => void;
};
type Output<Type extends SessionOutput['type']> = Extract<
  SessionOutput,
  { type: Type }
>;
export class ManagedSession {
  private expiryTimer: unknown;
  private closed = false;
  private queue = Promise.resolve();
  private readonly unsubscribe: () => void;
  private readonly unsubscribeError: () => void;
  constructor(
    readonly assignment: WorkerAssignment,
    private readonly version: string,
    private readonly ports: ManagedSessionPorts
  ) {
    this.unsubscribe = ports.thread.subscribe((message) => {
      this.queue = this.queue
        .then(() => this.receive(message))
        .catch((error: unknown) => {
          ports.log.warn('Synthetic User coordination failed', {
            userId: assignment.lease.userId,
            generation: assignment.lease.generation,
            error: error instanceof Error ? error.message : 'Unknown failure',
          });
          this.abort();
        });
    });
    this.unsubscribeError = ports.thread.onError(() => this.abort());
    this.deadline(assignment.lease.expiresAt);
  }
  start(origin: string): void {
    this.ports.thread.post({
      type: 'start',
      assignment: this.assignment,
      origin,
      version: this.version,
    });
  }
  private deadline(expiresAt: string): void {
    this.ports.timers.clearTimeout(this.expiryTimer);
    this.expiryTimer = this.ports.timers.setTimeout(
      () => this.abort(),
      Math.max(0, Date.parse(expiresAt) - this.ports.clock.now())
    );
  }
  async renew(draining: boolean): Promise<boolean> {
    if (this.closed) return false;
    const response = await this.ports.rpc.renew.$post({
      json: ownership(this.assignment),
    });
    if (this.closed) return false;
    if (response.status !== 200) {
      this.abort();
      return false;
    }
    const { renewal } = await response.json();
    this.deadline(renewal.expiresAt);
    this.ports.thread.post({
      type: 'control',
      renewal,
      draining: draining || renewal.draining,
    });
    return true;
  }
  private async receive(message: SessionOutput): Promise<void> {
    if (this.closed) return;
    switch (message.type) {
      case 'sign-in-link-requested':
        return this.takeSignInLink();
      case 'authenticated':
        return this.bindAccount(message);
      case 'checkpoint':
        return this.saveCheckpoint(message);
      case 'inspection':
        return this.saveInspection(message);
      case 'command-completed':
        return this.completeCommand(message);
      case 'event':
        return this.recordEvent(message);
      case 'closed':
        return this.releaseClosed();
    }
  }
  private async takeSignInLink(): Promise<void> {
    const response = await this.ports.rpc['take-sign-in-link'].$post({
      json: ownership(this.assignment),
    });
    const link = response.status === 200 ? (await response.json()).link : null;
    if (!this.closed) this.ports.thread.post({ type: 'sign-in-link', link });
  }
  private async bindAccount(message: Output<'authenticated'>): Promise<void> {
    const response = await this.ports.rpc['bind-account'].$post({
      json: { ...ownership(this.assignment), token: message.token },
    });
    if (response.status !== 200) {
      this.abort();
      return;
    }
    if (!this.closed) this.ports.thread.post({ type: 'activate' });
  }
  private async saveCheckpoint(message: Output<'checkpoint'>): Promise<void> {
    const response = await this.ports.rpc.checkpoint.$post({
      json: {
        ...ownership(this.assignment),
        ...message,
        version: this.version,
      },
    });
    if (response.status !== 200) this.abort();
  }
  private async saveInspection(message: Output<'inspection'>): Promise<void> {
    await this.ports.rpc.inspection.$post({
      json: {
        ...ownership(this.assignment),
        snapshot: message.snapshot,
        requestedAt: message.requestedAt,
      },
    });
  }
  private async completeCommand(
    message: Output<'command-completed'>
  ): Promise<void> {
    await this.ports.rpc['complete-command'].$post({
      json: { ...ownership(this.assignment), operationId: message.operationId },
    });
  }
  private async recordEvent(message: Output<'event'>): Promise<void> {
    await this.ports.rpc.events.$post({
      json: {
        ...ownership(this.assignment),
        version: this.version,
        name: message.event.name,
        action: message.event.action,
        context: message.event.context,
      },
    });
  }
  private async releaseClosed(): Promise<void> {
    try {
      await this.stopRealm();
      await this.ports.rpc.release.$post({
        json: ownership(this.assignment),
      });
    } finally {
      this.ports.onClose();
    }
  }
  abort(): void {
    if (this.closed) return;
    this.stopRealm().catch((error: unknown) => {
      this.ports.log.error('Synthetic User termination failed', {
        error: error instanceof Error ? error.message : String(error),
      });
    });
    this.ports.onClose();
  }
  private async stopRealm(): Promise<void> {
    this.closed = true;
    this.ports.timers.clearTimeout(this.expiryTimer);
    this.unsubscribe();
    this.unsubscribeError();
    await this.ports.thread.terminate();
  }
}
