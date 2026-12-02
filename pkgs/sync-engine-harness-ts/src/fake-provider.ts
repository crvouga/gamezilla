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

type Stored<T> = { readonly result: T; readonly atMs: number };

type Memo<T> = Map<string, Stored<T>>;

type Checkout = { readonly sessionId: string; readonly url: string };

export type FakeProvider = {
  readonly script: (
    call: ProviderCall,
    ...behaviors: readonly ProviderBehavior[]
  ) => void;
  readonly changePlan: (
    accountId: string,
    planId: string,
    idempotencyKey: string
  ) => Promise<ProviderSummary>;
  readonly startCheckout: (
    accountId: string,
    planId: string,
    idempotencyKey: string
  ) => Promise<Checkout>;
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

function createBehaviors(retryAfterMs: number) {
  const scripts = new Map<ProviderCall, ProviderBehavior[]>();
  const next = (call: ProviderCall): ProviderBehavior =>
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
  const script = (
    call: ProviderCall,
    ...behaviors: readonly ProviderBehavior[]
  ): void => {
    scripts.set(call, [...(scripts.get(call) ?? []), ...behaviors]);
  };
  return { next, failWith, script };
}

function createSummaryBook() {
  const summaries = new Map<string, ProviderSummary>();
  const events: ProviderEvent[] = [];
  let sequence = 0;
  const summaryOf = (accountId: string): ProviderSummary =>
    summaries.get(accountId) ?? { planId: 'free', version: 0 };
  const apply = (accountId: string, planId: string) => {
    const summary = { planId, version: summaryOf(accountId).version + 1 };
    summaries.set(accountId, summary);
    sequence += 1;
    const event = {
      id: `evt_${String(sequence)}`,
      accountId,
      version: summary.version,
    };
    events.push(event);
    return { summary, event };
  };
  return { summaryOf, apply, events };
}

function createEffectLog(options: FakeProviderOptions, retention: number) {
  const performed: ProviderEffect[] = [];
  const perform = <T>(
    memo: Memo<T>,
    call: ProviderCall,
    idempotencyKey: string,
    effect: () => T
  ): T => {
    const remembered = memo.get(idempotencyKey);
    if (remembered !== undefined && options.now() - remembered.atMs < retention)
      return remembered.result;
    const value = effect();
    memo.set(idempotencyKey, { result: value, atMs: options.now() });
    performed.push({ call, idempotencyKey, atMs: options.now() });
    return value;
  };
  return { performed, perform };
}

type Behaviors = ReturnType<typeof createBehaviors>;
type SummaryBook = ReturnType<typeof createSummaryBook>;

function createReads(
  behaviors: Behaviors,
  book: SummaryBook,
  memos: readonly Memo<unknown>[]
) {
  let reads = 0;
  return {
    readSummary: async (accountId: string): Promise<ProviderSummary> => {
      behaviors.failWith(behaviors.next('readSummary'));
      reads += 1;
      return book.summaryOf(accountId);
    },
    findEffect: async (key: string): Promise<unknown | null> => {
      behaviors.failWith(behaviors.next('findEffect'));
      const remembered = memos
        .map((memo) => memo.get(key))
        .find((stored) => stored !== undefined);
      return remembered === undefined ? null : remembered.result;
    },
    readCount: () => reads,
  };
}

function createPerformer(
  behaviors: Behaviors,
  log: ReturnType<typeof createEffectLog>
) {
  return async <T>(
    memo: Memo<T>,
    call: ProviderCall,
    idempotencyKey: string,
    effect: () => T
  ): Promise<T> => {
    const behavior = behaviors.next(call);
    behaviors.failWith(behavior);
    const result = log.perform(memo, call, idempotencyKey, effect);
    if (behavior === 'lose_response')
      throw new ProviderError({ kind: 'timeout' });
    return result;
  };
}

export function createFakeProvider(options: FakeProviderOptions): FakeProvider {
  const retention = options.idempotencyRetentionMs ?? 24 * 60 * 60 * 1000;
  const behaviors = createBehaviors(options.rateLimitRetryAfterMs ?? 2_000);
  const book = createSummaryBook();
  const log = createEffectLog(options, retention);
  const plans: Memo<ProviderSummary> = new Map();
  const checkouts: Memo<Checkout> = new Map();
  const customers: Memo<{ readonly customerId: string }> = new Map();
  const subscriptions: Memo<{ readonly subscriptionId: string }> = new Map();
  const reads = createReads(behaviors, book, [
    plans,
    checkouts,
    customers,
    subscriptions,
  ]);

  const perform = createPerformer(behaviors, log);

  return {
    script: behaviors.script,
    changePlan: (accountId, planId, key) =>
      perform(
        plans,
        'changePlan',
        key,
        () => book.apply(accountId, planId).summary
      ),
    startCheckout: (accountId, planId, key) =>
      perform(checkouts, 'startCheckout', key, () => ({
        sessionId: `cs_${accountId}_${planId}`,
        url: `https://pay.example/${accountId}/${planId}/${key}`,
      })),
    createCustomer: (accountId, key) =>
      perform(customers, 'createCustomer', key, () => ({
        customerId: `cus_${accountId}`,
      })),
    createSubscription: (customerId, key) =>
      perform(subscriptions, 'createSubscription', key, () => ({
        subscriptionId: `sub_${customerId}`,
      })),
    readSummary: reads.readSummary,
    findEffect: reads.findEffect,
    effects: () => log.performed,
    effectCount: (call) => log.performed.filter((e) => e.call === call).length,
    readCount: reads.readCount,
    summaryOf: book.summaryOf,
    changeOutsideApp: (accountId, planId) =>
      book.apply(accountId, planId).event,
    pendingEvents: () => book.events,
    takeEvents: () => book.events.splice(0, book.events.length),
  };
}
