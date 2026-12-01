export type ProviderBehavior =
  | 'ok'
  | 'reject'
  | 'rate_limit'
  | 'unavailable'
  | 'lose_response'
  | 'drop_request';

export type ProviderFailure =
  | { readonly kind: 'rejected'; readonly code: string }
  | { readonly kind: 'rate_limited'; readonly retryAfterMs: number }
  | { readonly kind: 'unavailable' }
  | { readonly kind: 'timeout' };

export class ProviderError extends Error {
  constructor(readonly failure: ProviderFailure) {
    super(`provider ${failure.kind}`);
    this.name = 'ProviderError';
  }
}

export type ProviderCall =
  | 'changePlan'
  | 'startCheckout'
  | 'createCustomer'
  | 'createSubscription'
  | 'readSummary'
  | 'findEffect';

export type ProviderEffect = {
  readonly call: ProviderCall;
  readonly idempotencyKey: string;
  readonly atMs: number;
};

export type ProviderEvent = {
  readonly id: string;
  readonly accountId: string;
  readonly version: number;
};

export type ProviderSummary = {
  readonly planId: string;
  readonly version: number;
};

export type FakeProviderOptions = {
  readonly now: () => number;
  readonly idempotencyRetentionMs?: number;
  readonly rateLimitRetryAfterMs?: number;
};

type Stored = { readonly result: unknown; readonly atMs: number };

export type FakeProvider = {
  readonly script: (
    call: ProviderCall,
    ...behaviors: readonly ProviderBehavior[]
  ) => void;
  readonly perform: <T>(
    call: ProviderCall,
    idempotencyKey: string,
    effect: () => T
  ) => Promise<T>;
  readonly changePlan: (
    accountId: string,
    planId: string,
    idempotencyKey: string
  ) => Promise<ProviderSummary>;
  readonly startCheckout: (
    accountId: string,
    planId: string,
    idempotencyKey: string
  ) => Promise<{ readonly sessionId: string; readonly url: string }>;
  readonly createCustomer: (
    accountId: string,
    idempotencyKey: string
  ) => Promise<{ readonly customerId: string }>;
  readonly createSubscription: (
    customerId: string,
    idempotencyKey: string
  ) => Promise<{ readonly subscriptionId: string }>;
  readonly readSummary: (accountId: string) => Promise<ProviderSummary>;
  readonly findEffect: (idempotencyKey: string) => Promise<unknown | null>;
  readonly effects: () => readonly ProviderEffect[];
  readonly effectCount: (call: ProviderCall) => number;
  readonly readCount: () => number;
  readonly summaryOf: (accountId: string) => ProviderSummary;
  readonly changeOutsideApp: (
    accountId: string,
    planId: string
  ) => ProviderEvent;
  readonly pendingEvents: () => readonly ProviderEvent[];
  readonly takeEvents: () => readonly ProviderEvent[];
};

export function createFakeProvider(options: FakeProviderOptions): FakeProvider {
  const retention = options.idempotencyRetentionMs ?? 24 * 60 * 60 * 1000;
  const retryAfterMs = options.rateLimitRetryAfterMs ?? 2_000;
  const scripts = new Map<ProviderCall, ProviderBehavior[]>();
  const stored = new Map<string, Stored>();
  const performed: ProviderEffect[] = [];
  const summaries = new Map<string, ProviderSummary>();
  const events: ProviderEvent[] = [];
  let reads = 0;
  let sequence = 0;

  const nextBehavior = (call: ProviderCall): ProviderBehavior =>
    scripts.get(call)?.shift() ?? 'ok';

  const failWith = (behavior: ProviderBehavior): void => {
    if (behavior === 'reject')
      throw new ProviderError({ kind: 'rejected', code: 'card_declined' });
    if (behavior === 'rate_limit')
      throw new ProviderError({ kind: 'rate_limited', retryAfterMs });
    if (behavior === 'unavailable')
      throw new ProviderError({ kind: 'unavailable' });
    if (behavior === 'drop_request')
      throw new ProviderError({ kind: 'timeout' });
  };

  const perform = async <T>(
    call: ProviderCall,
    idempotencyKey: string,
    effect: () => T
  ): Promise<T> => {
    const behavior = nextBehavior(call);
    failWith(behavior);
    const remembered = stored.get(idempotencyKey);
    const result =
      remembered !== undefined && options.now() - remembered.atMs < retention
        ? (remembered.result as T)
        : (() => {
            const value = effect();
            stored.set(idempotencyKey, { result: value, atMs: options.now() });
            performed.push({ call, idempotencyKey, atMs: options.now() });
            return value;
          })();
    if (behavior === 'lose_response')
      throw new ProviderError({ kind: 'timeout' });
    return result;
  };

  const summaryOf = (accountId: string): ProviderSummary =>
    summaries.get(accountId) ?? { planId: 'free', version: 0 };

  const apply = (accountId: string, planId: string): ProviderSummary => {
    const next = { planId, version: summaryOf(accountId).version + 1 };
    summaries.set(accountId, next);
    sequence += 1;
    events.push({
      id: `evt_${String(sequence)}`,
      accountId,
      version: next.version,
    });
    return next;
  };

  return {
    script: (call, ...behaviors) => {
      scripts.set(call, [...(scripts.get(call) ?? []), ...behaviors]);
    },
    perform,
    changePlan: (accountId, planId, key) =>
      perform('changePlan', key, () => apply(accountId, planId)),
    startCheckout: (accountId, planId, key) =>
      perform('startCheckout', key, () => ({
        sessionId: `cs_${accountId}_${planId}`,
        url: `https://pay.example/${accountId}/${planId}/${key}`,
      })),
    createCustomer: (accountId, key) =>
      perform('createCustomer', key, () => ({
        customerId: `cus_${accountId}`,
      })),
    createSubscription: (customerId, key) =>
      perform('createSubscription', key, () => ({
        subscriptionId: `sub_${customerId}`,
      })),
    readSummary: async (accountId) => {
      failWith(nextBehavior('readSummary'));
      reads += 1;
      return summaryOf(accountId);
    },
    findEffect: async (key) => {
      failWith(nextBehavior('findEffect'));
      const remembered = stored.get(key);
      return remembered === undefined ? null : remembered.result;
    },
    effects: () => performed,
    effectCount: (call) => performed.filter((e) => e.call === call).length,
    readCount: () => reads,
    summaryOf,
    changeOutsideApp: (accountId, planId) => {
      apply(accountId, planId);
      return events[events.length - 1]!;
    },
    pendingEvents: () => events,
    takeEvents: () => events.splice(0, events.length),
  };
}
