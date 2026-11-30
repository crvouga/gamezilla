import { FixedStepSimulation } from '@libs/game-simulation-shared-ts/simulation-engine';

export type SubscriptionLedger = { active: number };

function counted(
  ledger: SubscriptionLedger,
  unsubscribe: () => unknown
): () => void {
  ledger.active += 1;
  let open = true;
  return () => {
    if (open) {
      open = false;
      ledger.active -= 1;
    }
    unsubscribe();
  };
}

const SUBSCRIBERS = new Set<PropertyKey>([
  'subscribe',
  'subscribeSignal',
  'subscribeCommandResult',
]);

export function countingRoom<R extends object>(
  room: R,
  ledger: SubscriptionLedger
): R {
  return new Proxy(room, {
    get(target, key) {
      const value: unknown = Reflect.get(target, key, target);
      if (typeof value !== 'function') return value;
      const bound = (value as (...args: unknown[]) => unknown).bind(target);
      if (!SUBSCRIBERS.has(key)) return bound;
      return (...args: unknown[]) =>
        counted(ledger, bound(...args) as () => unknown);
    },
  });
}

const ticks: SubscriptionLedger = { active: 0 };
let installed = false;

export function activeTickSubscriptions(): number {
  if (!installed) {
    installed = true;
    const subscribe = FixedStepSimulation.prototype.subscribeTicks;
    FixedStepSimulation.prototype.subscribeTicks = function (
      this: FixedStepSimulation<unknown, unknown>,
      listener
    ) {
      return counted(ticks, subscribe.call(this, listener));
    };
  }
  return ticks.active;
}
