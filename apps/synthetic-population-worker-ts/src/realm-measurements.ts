import type { ApplicationEvent } from '@libs/synthetic-population-shared-ts/application-events';
import type { Activity } from '@libs/synthetic-population-shared-ts/config';
import type { Counter, Histogram } from '@opentelemetry/api';
import type { Clock } from '@pkgs/clock-shared-ts/types';
import type { SessionInput, SessionOutput } from './session-messages';
import type { SessionWorker } from './session-worker';

export type RealmMeasurements = { online: boolean; activity: Activity };
type RealmMeasurementPorts = {
  clock: Clock;
  realms: Set<RealmMeasurements>;
  instruments: {
    authenticationFailures: Counter | undefined;
    actionFailures: Counter | undefined;
    recoveries: Counter | undefined;
    recoveryDuration: Histogram | undefined;
    authenticationDuration: Histogram | undefined;
    actionDuration: Histogram | undefined;
  };
};

class RealmObserver {
  private authenticatingAt: number;
  private recoveringAt: number | null = null;
  constructor(
    private readonly ports: RealmMeasurementPorts,
    private readonly state: RealmMeasurements
  ) {
    this.authenticatingAt = ports.clock.now();
  }
  input(value: SessionInput): void {
    if (value.type === 'start') this.authenticatingAt = this.ports.clock.now();
    if (value.type === 'activate') this.state.online = true;
  }
  output(value: SessionOutput): void {
    if (value.type === 'authenticated') this.recordAuthentication();
    else if (value.type === 'checkpoint')
      this.state.activity = value.checkpoint.activity;
    else if (value.type === 'event') this.recordEvent(value.event);
  }
  private secondsSince(since: number): number {
    return Math.max(0, this.ports.clock.now() - since) / 1000;
  }
  private recordAuthentication(): void {
    this.ports.instruments.authenticationDuration?.record(
      this.secondsSince(this.authenticatingAt)
    );
  }
  private recordEvent(event: ApplicationEvent): void {
    this.recordLifecycle(event.name);
    if (event.name === 'UiDriverAction') this.recordUiAction(event);
  }
  private recordLifecycle(name: ApplicationEvent['name']): void {
    const instruments = this.ports.instruments;
    if (name === 'AuthenticationFailed')
      instruments.authenticationFailures?.add(1);
    if (name === 'RecoveryStarted') {
      instruments.recoveries?.add(1);
      this.recoveringAt = this.ports.clock.now();
    }
    if (name === 'SessionRestored' && this.recoveringAt !== null) {
      instruments.recoveryDuration?.record(
        this.secondsSince(this.recoveringAt)
      );
      this.recoveringAt = null;
    }
  }
  private recordUiAction(event: ApplicationEvent): void {
    const instruments = this.ports.instruments;
    if (event.context['outcome'] === 'failed')
      instruments.actionFailures?.add(1);
    const duration = event.context['durationMs'];
    if (typeof duration === 'number')
      instruments.actionDuration?.record(duration / 1000);
  }
}

export function instrumentRealm(ports: RealmMeasurementPorts) {
  return (realm: SessionWorker): SessionWorker => {
    const state: RealmMeasurements = {
      online: false,
      activity: 'authenticating',
    };
    ports.realms.add(state);
    const observer = new RealmObserver(ports, state);
    return {
      post(value) {
        observer.input(value);
        realm.post(value);
      },
      subscribe(listener) {
        return realm.subscribe((value) => {
          observer.output(value);
          listener(value);
        });
      },
      onError: (listener) => realm.onError(listener),
      terminate() {
        ports.realms.delete(state);
        return realm.terminate();
      },
    };
  };
}
