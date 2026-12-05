import { present } from '@pkgs/assert-root-shared-ts/present';
import type { Timers } from '@pkgs/clock-shared-ts/types';
import type { SeededRng } from '@pkgs/uuid-shared-ts/seeded-rng';
import { createSeededRng } from '@pkgs/uuid-shared-ts/seeded-rng';

export type NotificationRoute =
  | 'configured'
  | 'wrong-endpoint'
  | 'wrong-secret';

export type MisconfiguredRoute = Exclude<NotificationRoute, 'configured'>;

export type NotificationFault =
  | { readonly kind: 'deliver' }
  | { readonly kind: 'suppress' }
  | { readonly kind: 'drop'; readonly probability: number }
  | { readonly kind: 'duplicate'; readonly copies: number }
  | { readonly kind: 'delay'; readonly ms: number }
  | { readonly kind: 'reorder'; readonly windowMs: number }
  | {
      readonly kind: 'misconfigure-endpoint';
      readonly route: MisconfiguredRoute;
    };

export type NotificationPolicy = {
  readonly seed: number;
  readonly fault: NotificationFault;
  readonly channels?: Readonly<Record<string, NotificationFault>>;
};

export const DELIVER_EVERY_NOTIFICATION: NotificationPolicy = {
  seed: 0,
  fault: { kind: 'deliver' },
};

export const SUPPRESS_EVERY_NOTIFICATION: NotificationPolicy = {
  seed: 0,
  fault: { kind: 'suppress' },
};

export type NotificationFate =
  | 'delivered'
  | 'suppressed'
  | 'dropped'
  | 'duplicated'
  | 'delayed'
  | 'reordered'
  | 'misdirected';

export type NotificationTally = Readonly<Record<NotificationFate, number>>;

export type NotificationSend = (
  route: NotificationRoute
) => void | Promise<void>;

export type NotificationGate = {
  readonly policy: () => NotificationPolicy;
  readonly setPolicy: (policy: NotificationPolicy) => void;
  readonly notify: (channel: string, send: NotificationSend) => Promise<void>;
  readonly tally: () => NotificationTally;
  readonly pending: () => number;
  readonly dispose: () => void;
};

const NO_FATES: NotificationTally = {
  delivered: 0,
  suppressed: 0,
  dropped: 0,
  duplicated: 0,
  delayed: 0,
  reordered: 0,
  misdirected: 0,
};

function notificationFaultOf(
  policy: NotificationPolicy,
  channel: string
): NotificationFault {
  return policy.channels?.[channel] ?? policy.fault;
}

function shuffled(
  items: readonly NotificationSend[],
  rng: SeededRng
): NotificationSend[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = rng.int(i + 1);
    const swap = present(out[i], 'shuffled send');
    out[i] = present(out[j], 'shuffled send');
    out[j] = swap;
  }
  return out;
}

class SeededNotificationGate implements NotificationGate {
  private current: NotificationPolicy;
  private rngs = new Map<string, SeededRng>();
  private readonly fates: Record<NotificationFate, number> = { ...NO_FATES };
  private readonly timers = new Set<unknown>();
  private readonly held = new Map<string, NotificationSend[]>();
  private waiting = 0;

  constructor(
    private readonly clock: Timers,
    policy: NotificationPolicy
  ) {
    this.current = policy;
  }

  readonly policy = (): NotificationPolicy => this.current;

  readonly setPolicy = (next: NotificationPolicy): void => {
    this.current = next;
    this.rngs = new Map();
  };

  readonly notify = (channel: string, send: NotificationSend) =>
    this.apply(notificationFaultOf(this.current, channel), channel, send);

  readonly tally = (): NotificationTally => ({ ...this.fates });

  readonly pending = (): number => this.waiting;

  readonly dispose = (): void => {
    for (const timer of this.timers) this.clock.clearTimeout(timer);
    this.timers.clear();
    this.held.clear();
    this.waiting = 0;
  };

  private rngOf(channel: string): SeededRng {
    const known = this.rngs.get(channel);
    if (known !== undefined) return known;
    const rng = createSeededRng(this.current.seed).fork(channel);
    this.rngs.set(channel, rng);
    return rng;
  }

  private later(ms: number, run: () => void): void {
    const timer = this.clock.setTimeout(() => {
      this.timers.delete(timer);
      run();
    }, ms);
    this.timers.add(timer);
  }

  private sendLater(send: NotificationSend): void {
    this.waiting -= 1;
    void Promise.resolve(send('configured'));
  }

  private delay(ms: number, send: NotificationSend): void {
    this.waiting += 1;
    this.later(ms, () => this.sendLater(send));
  }

  private hold(channel: string, windowMs: number, send: NotificationSend) {
    this.waiting += 1;
    const open = this.held.get(channel);
    if (open !== undefined) {
      open.push(send);
      return;
    }
    const sends = [send];
    this.held.set(channel, sends);
    this.later(windowMs, () => {
      this.held.delete(channel);
      for (const next of shuffled(sends, this.rngOf(channel))) {
        this.sendLater(next);
      }
    });
  }

  private deliver(
    fate: NotificationFate,
    send: () => void | Promise<void>
  ): Promise<void> {
    this.fates[fate] += 1;
    return Promise.resolve(send());
  }

  private apply(
    fault: NotificationFault,
    channel: string,
    send: NotificationSend
  ): Promise<void> {
    const nothing = () => undefined;
    switch (fault.kind) {
      case 'deliver':
        return this.deliver('delivered', () => send('configured'));
      case 'suppress':
        return this.deliver('suppressed', nothing);
      case 'drop':
        return this.rngOf(channel).random() < fault.probability
          ? this.deliver('dropped', nothing)
          : this.deliver('delivered', () => send('configured'));
      case 'duplicate':
        return this.deliver('duplicated', () =>
          Promise.all(
            Array.from({ length: Math.max(1, fault.copies) }, () =>
              send('configured')
            )
          ).then(nothing)
        );
      case 'delay':
        return this.deliver('delayed', () => this.delay(fault.ms, send));
      case 'reorder':
        return this.deliver('reordered', () =>
          this.hold(channel, fault.windowMs, send)
        );
      case 'misconfigure-endpoint':
        return this.deliver('misdirected', () => send(fault.route));
    }
  }
}

export function createNotificationGate(deps: {
  readonly timers: Timers;
  readonly policy?: NotificationPolicy;
}): NotificationGate {
  return new SeededNotificationGate(
    deps.timers,
    deps.policy ?? DELIVER_EVERY_NOTIFICATION
  );
}
