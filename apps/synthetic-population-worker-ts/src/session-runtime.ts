import {
  redactDiagnostic,
  sanitizeDomSnapshot,
} from '@libs/observatory-shared-ts/dom-sanitizer';
import { SyntheticUserApplication } from '@libs/synthetic-population-behavior-shared-ts/synthetic-user-application';
import { BEHAVIOR_EVENTS } from '@libs/synthetic-population-shared-ts/behavior-statechart';
import {
  type Checkpoint,
  reconcileCheckpoint,
} from '@libs/synthetic-population-shared-ts/config';
import type { Inspection } from '@libs/synthetic-population-shared-ts/inspection';
import type { Clock, Timers } from '@pkgs/clock-shared-ts/types';
import type { GameAutomation } from '@pkgs/turn-game-shared-ts/game-automation';
import type { Driver } from '@pkgs/ui-testing-root-shared-ts/driver';
import { createHarnessIds } from '@pkgs/uuid-shared-ts/seeded-create-id';
import type { createApplicationInstance } from './application-instance';
import type { SessionInput, SessionOutput } from './session-messages';
import { SignInLinkMailbox } from './sign-in-link-mailbox';
import { TimerLoop } from './timer-loop';
import { UiActionSampling } from './ui-action-sampling';
import type { WorkerAssignment, WorkerRenewal } from './worker-rpc';

type Instance = Pick<
  Awaited<ReturnType<typeof createApplicationInstance>>,
  'driver' | 'token' | 'activate' | 'route' | 'close'
>;
type ApplicationInput = Parameters<typeof createApplicationInstance>[0];
type UiAction = Inspection['actions'][number];
type Live = { instance: Instance; behavior: SyntheticUserApplication };
const ACTION_HISTORY_LIMIT = 50;

export class SessionRuntime {
  private instance: Instance | null = null;
  private behavior: SyntheticUserApplication | null = null;
  private renewal: WorkerRenewal | null = null;
  private draining = false;
  private activated = false;
  private stopped = false;
  private ticking = false;
  private checkpoint: Checkpoint;
  private recovering = false;
  private action: string | null = null;
  private inspectionAt: string | null = null;
  private restoring: Promise<void> | null = null;
  private actions: Inspection['actions'] = [];
  private readonly uiStarted = new Map<string, number>();
  private readonly uiSampling = new UiActionSampling();
  private restorationPending = false;
  private nextActionAt = 0;
  private readonly signInLinks = new SignInLinkMailbox();
  private readonly loop: TimerLoop;
  constructor(
    private readonly assignment: WorkerAssignment,
    private readonly origin: string,
    private readonly ports: {
      clock: Clock;
      timers: Timers;
      games: readonly GameAutomation<Driver>[];
      openApplication: (input: ApplicationInput) => Promise<Instance>;
      send: (value: SessionOutput) => void;
    }
  ) {
    this.checkpoint = reconcileCheckpoint(
      assignment.checkpoint,
      ports.clock.now(),
      assignment.lease.userId
    );
    this.loop = new TimerLoop(ports.timers, () => this.tick());
  }
  async start(): Promise<void> {
    try {
      await this.restoreTracked();
      this.schedule();
    } catch (error) {
      if (this.instance === null) this.lifecycleEvent('AuthenticationFailed');
      this.ports.send({
        type: 'checkpoint',
        checkpoint: this.checkpoint,
        action: null,
        error: this.diagnostic(error),
      });
      await this.close();
    }
  }
  private async restoreTracked(): Promise<void> {
    this.restoring = this.restore();
    try {
      await this.restoring;
    } finally {
      this.restoring = null;
    }
  }
  receive(value: Exclude<SessionInput, { type: 'start' }>): void {
    if (value.type === 'stop') {
      void this.close();
      return;
    }
    if (value.type === 'activate') {
      this.activated = true;
      return;
    }
    if (value.type === 'sign-in-link') {
      this.signInLinks.deliver(value.link);
      return;
    }
    const answering = (this.renewal?.waitingOpponents.length ?? 0) > 0;
    this.renewal = value.renewal;
    this.draining = value.draining;
    if (!answering && value.renewal.waitingOpponents.length > 0) this.wakeNow();
  }
  private wakeNow(): void {
    if (this.stopped || this.ticking) return;
    this.nextActionAt = 0;
    this.loop.arm(1);
  }
  private async restore(): Promise<void> {
    this.activated = false;
    const instance = await this.ports.openApplication(this.applicationInput());
    if (this.stopped) {
      await instance.close();
      return;
    }
    this.instance = instance;
    this.behavior = this.createBehavior(instance);
    this.behavior.authenticated();
    this.restorationPending = this.recovering || this.assignment.registered;
    this.ports.send({ type: 'authenticated', token: instance.token });
  }
  private applicationInput(): ApplicationInput {
    return {
      email: this.assignment.email,
      username: this.assignment.persona.username,
      avatar: this.assignment.persona.avatar,
      deviceId: this.assignment.deviceId,
      origin: this.origin,
      route: this.checkpoint.route,
      secrets: () => this.secrets(),
      takeSignInLink: () =>
        this.signInLinks.take(() =>
          this.ports.send({ type: 'sign-in-link-requested' })
        ),
      onError: (error) =>
        this.ports.send({
          type: 'checkpoint',
          checkpoint: this.checkpoint,
          action: this.action,
          error: error.slice(0, 512),
        }),
      onAction: (action) => this.observeUiAction(action),
    };
  }
  private createBehavior(instance: Instance): SyntheticUserApplication {
    const random = createHarnessIds(this.checkpoint.policySeed).random;
    for (let index = 0; index < this.checkpoint.decisions; index += 1) random();
    return new SyntheticUserApplication(instance.driver, {
      games: this.ports.games,
      clock: this.ports.clock,
      username: this.assignment.persona.username,
      persona: this.assignment.persona,
      restoreGame: this.checkpoint.matchId !== null,
      random: () => {
        this.checkpoint.decisions += 1;
        return random();
      },
      emit: (event) => {
        this.action = event.action;
        this.ports.send({ type: 'event', event });
      },
    });
  }
  private observeUiAction(action: UiAction): void {
    this.actions = [...this.actions.slice(-(ACTION_HISTORY_LIMIT - 1)), action];
    const startedAt = this.uiStarted.get(action.action);
    if (action.outcome === 'started')
      this.uiStarted.set(action.action, action.atMs);
    else this.uiStarted.delete(action.action);
    const sampledCount = this.uiSampling.record(action);
    if (sampledCount === null) return;
    this.ports.send({
      type: 'event',
      event: {
        name: 'UiDriverAction',
        activity: this.checkpoint.activity,
        action: action.action,
        context: {
          outcome: action.outcome,
          sampledCount,
          ...(action.outcome === 'started' || startedAt === undefined
            ? {}
            : { durationMs: Math.max(0, action.atMs - startedAt) }),
        },
      },
    });
  }
  private schedule(): void {
    if (this.stopped) return;
    this.loop.arm(this.nextDelay());
  }
  private nextDelay(): number {
    const policyInterval =
      this.renewal?.config.actionIntervalMs ??
      this.assignment.config.actionIntervalMs;
    const controlInterval = this.behavior?.continuousIntervalMs() ?? null;
    const paced =
      controlInterval === null
        ? policyInterval
        : Math.min(
            controlInterval,
            Math.max(1, this.nextActionAt - this.ports.clock.now())
          );
    const wake = this.behavior?.nextWakeAt() ?? null;
    return wake === null
      ? paced
      : Math.min(paced, Math.max(1, wake - this.ports.clock.now()));
  }
  private async tick(): Promise<void> {
    this.ticking = true;
    try {
      await this.advance();
    } catch (error) {
      await this.recover(error);
    } finally {
      this.ticking = false;
      this.schedule();
    }
  }
  private async advance(): Promise<void> {
    const live = this.liveApplication();
    if (live === null) return;
    const renewal = this.renewal;
    if (this.isExpired(renewal)) {
      await this.close();
      return;
    }
    await live.instance.activate();
    if (this.continuesCurrentGame(live.behavior)) {
      await live.behavior.continueCurrentGame();
      return;
    }
    const active = await live.behavior.tick(this.tickInput(renewal));
    this.nextActionAt = this.ports.clock.now() + this.actionIntervalMs(renewal);
    this.publishCheckpoint(live);
    this.completeRestoration(live.behavior);
    await this.inspectAndCommands();
    if (!active) await this.close();
  }
  private liveApplication(): Live | null {
    if (!this.activated || this.instance === null || this.behavior === null)
      return null;
    return { instance: this.instance, behavior: this.behavior };
  }
  private isExpired(renewal: WorkerRenewal | null): boolean {
    const expiry = Date.parse(
      renewal?.expiresAt ?? this.assignment.lease.expiresAt
    );
    return this.ports.clock.now() >= expiry;
  }
  private continuesCurrentGame(behavior: SyntheticUserApplication): boolean {
    return (
      this.ports.clock.now() < this.nextActionAt &&
      behavior.continuousIntervalMs() !== null
    );
  }
  private tickInput(renewal: WorkerRenewal | null) {
    return {
      paused: renewal?.paused ?? false,
      draining: this.draining,
      elapsedMs: this.ports.clock.now() - this.checkpoint.startedAtMs,
      sessionMs: renewal?.config.sessionMs ?? this.assignment.config.sessionMs,
      waitingOpponents: renewal?.waitingOpponents ?? [],
      reservedGames: renewal?.reservedGames ?? [],
    };
  }
  private actionIntervalMs(renewal: WorkerRenewal | null): number {
    return (
      renewal?.config.actionIntervalMs ??
      this.assignment.config.actionIntervalMs
    );
  }
  private completeRestoration(behavior: SyntheticUserApplication): void {
    if (!this.restorationPending || !behavior.reconciled()) return;
    this.restorationPending = false;
    this.lifecycleEvent('SessionRestored');
  }
  private publishCheckpoint({ instance, behavior }: Live): void {
    const route = instance.route();
    this.checkpoint = {
      ...this.checkpoint,
      activity: behavior.activity(),
      route,
      spaceId: route.match(/\/space\/([0-9a-f-]{36})/i)?.[1] ?? null,
      matchId:
        document
          .querySelector('[data-testid="multiplayer-game"]')
          ?.getAttribute('data-game-id') ?? null,
    };
    this.ports.send({
      type: 'checkpoint',
      checkpoint: this.checkpoint,
      action: this.action,
      error: null,
    });
  }
  private async inspectAndCommands(): Promise<void> {
    const instance = this.instance;
    const behavior = this.behavior;
    if (instance === null || behavior === null) return;
    const requestedAt = this.renewal?.inspectionRequestedAt ?? null;
    if (requestedAt !== null && requestedAt !== this.inspectionAt) {
      this.inspectionAt = requestedAt;
      const snapshot = behavior.actor.getSnapshot();
      this.ports.send({
        type: 'inspection',
        requestedAt,
        snapshot: {
          ...sanitizeDomSnapshot(document, this.secrets()),
          capturedAtMs: this.ports.clock.now(),
          generation: this.assignment.lease.generation,
          route: instance.route(),
          state: JSON.stringify(snapshot.value),
          transitions: BEHAVIOR_EVENTS.filter((type) => snapshot.can({ type })),
          actions: this.actions,
        },
      });
    }
    for (const command of this.renewal?.commands ?? []) {
      if (command.command === 'restart')
        await this.recover(new Error('Administrative restart'));
      this.ports.send({ type: 'command-completed', operationId: command.id });
    }
  }
  private async recover(error: unknown): Promise<void> {
    if (this.stopped || this.recovering) return;
    this.recovering = true;
    this.lifecycleEvent('SessionInterrupted');
    this.lifecycleEvent('RecoveryStarted');
    this.checkpoint = { ...this.checkpoint, activity: 'recovering' };
    this.ports.send({
      type: 'checkpoint',
      checkpoint: this.checkpoint,
      action: null,
      error: this.diagnostic(error),
    });
    try {
      this.behavior?.close();
      await this.instance?.close();
      this.instance = null;
      this.behavior = null;
      await this.restoreTracked();
    } catch {
      await this.close();
    } finally {
      this.recovering = false;
    }
  }
  private diagnostic(error: unknown): string {
    return redactDiagnostic(
      error instanceof Error ? error.message : String(error),
      this.secrets()
    ).slice(0, 512);
  }
  private lifecycleEvent(
    name:
      | 'SessionInterrupted'
      | 'RecoveryStarted'
      | 'SessionRestored'
      | 'AuthenticationFailed'
  ): void {
    this.ports.send({
      type: 'event',
      event: {
        name,
        activity: this.checkpoint.activity,
        action: null,
        context: {},
      },
    });
  }
  private secrets(): readonly string[] {
    return [...this.signInLinks.secrets(), this.instance?.token ?? ''];
  }
  async close(): Promise<void> {
    if (this.stopped) return;
    this.stopped = true;
    this.loop.cancel();
    this.signInLinks.deliver(null);
    await this.restoring?.catch(() => undefined);
    this.behavior?.close();
    await this.instance?.close();
    this.ports.send({ type: 'closed' });
  }
}
