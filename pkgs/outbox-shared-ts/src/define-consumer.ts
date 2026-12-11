import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { MessageTag } from '@pkgs/message-shared-ts/message';
import type {
  SqlClient,
  SqlTx,
} from '@pkgs/sql-client-root-shared-ts/interface';

import type {
  OutboxConsumerCtx,
  OutboxConsumerDef,
  OutboxHandlerResult,
  OutboxPrepareCtx,
  OutboxPreparedHandler,
  OutboxRetryPolicy,
} from './types';
import { DEFAULT_OUTBOX_RETRY_POLICY } from './types';

function txAsPrepareDb(tx: SqlTx): SqlClient {
  const db: SqlClient = {
    connect: async () => {},
    disconnect: async () => {},
    query: (query) => tx.query(query),
    run: (query) => tx.run(query),
    transaction: (fn) => fn(db),
    prepare: () => assert.fail('prepareStatement unsupported on tx adapter'),
  };
  return db;
}

function assertConsumerPayload<P>(
  tag: MessageTag<P>,
  consumerId: string,
  payload: unknown
): asserts payload is P {
  if (!tag.validatePayload(payload)) {
    assert.fail(`invalid payload for outbox consumer ${consumerId}`, {
      consumerId,
    });
  }
}

type UnpreparedDef<P> = {
  readonly id: string;
  readonly delivery?: 'background';
  readonly on: MessageTag<P>;
  readonly retryPolicy?: OutboxRetryPolicy;
  readonly prepare?: undefined;
  readonly handler: (
    ctx: OutboxConsumerCtx,
    payload: P
  ) => Promise<OutboxHandlerResult>;
};

type PreparedDef<P, Prepared> = {
  readonly id: string;
  readonly delivery?: 'background';
  readonly on: MessageTag<P>;
  readonly retryPolicy?: OutboxRetryPolicy;
  readonly prepare: (ctx: OutboxPrepareCtx, payload: P) => Promise<Prepared>;
  readonly handler: (
    ctx: OutboxConsumerCtx,
    payload: P,
    prepared: Prepared
  ) => Promise<OutboxHandlerResult>;
};

export function defineOutboxConsumer<P, Prepared>(
  def: PreparedDef<P, Prepared>
): OutboxConsumerDef<P>;
export function defineOutboxConsumer<P>(
  def: UnpreparedDef<P>
): OutboxConsumerDef<P>;
export function defineOutboxConsumer<P, Prepared>(
  def: UnpreparedDef<P> | PreparedDef<P, Prepared>
): OutboxConsumerDef<P> {
  assert.ok(def.id.length > 0, 'outbox consumer id required');
  if (def.prepare === undefined) {
    return {
      id: def.id,
      ...(def.delivery === undefined ? {} : { delivery: def.delivery }),
      on: def.on,
      ...(def.retryPolicy !== undefined
        ? { retryPolicy: def.retryPolicy }
        : {}),
      handler: def.handler,
    };
  }
  const prepare = def.prepare;
  const handler = def.handler;
  return {
    id: def.id,
    ...(def.delivery === undefined ? {} : { delivery: def.delivery }),
    on: def.on,
    ...(def.retryPolicy !== undefined ? { retryPolicy: def.retryPolicy } : {}),
    prepareAndBind: async (
      ctx: OutboxPrepareCtx,
      payload: unknown
    ): Promise<OutboxPreparedHandler> => {
      assertConsumerPayload(def.on, def.id, payload);
      const value = await prepare(ctx, payload);
      return (txCtx: OutboxConsumerCtx) => handler(txCtx, payload, value);
    },
    handler: async (txCtx, payload) => {
      const value = await prepare(
        {
          db: txAsPrepareDb(txCtx.tx),
          clock: txCtx.clock,
          createId: txCtx.createId,
          ...(txCtx.objectStore === undefined
            ? {}
            : { objectStore: txCtx.objectStore }),
        },
        payload
      );
      return handler(txCtx, payload, value);
    },
  };
}

function eraseConsumer<P>(consumer: OutboxConsumerDef<P>): OutboxConsumerDef {
  return {
    id: consumer.id,
    ...(consumer.delivery === undefined ? {} : { delivery: consumer.delivery }),
    on: consumer.on,
    ...(consumer.retryPolicy !== undefined
      ? { retryPolicy: consumer.retryPolicy }
      : {}),
    ...(consumer.recurEveryMs !== undefined
      ? { recurEveryMs: consumer.recurEveryMs }
      : {}),
    ...(consumer.erases !== undefined ? { erases: consumer.erases } : {}),
    ...(consumer.prepareAndBind === undefined
      ? {}
      : { prepareAndBind: consumer.prepareAndBind }),
    handler: (ctx, payload) => {
      assertConsumerPayload(consumer.on, consumer.id, payload);
      return consumer.handler(ctx, payload);
    },
  };
}

export class OutboxConsumerRegistry {
  private readonly byId = new Map<string, OutboxConsumerDef>();
  private readonly byType = new Map<string, OutboxConsumerDef[]>();

  register<P>(consumer: OutboxConsumerDef<P>): void {
    assert.ok(
      !this.byId.has(consumer.id),
      `duplicate outbox consumer id: ${consumer.id}`
    );
    const list = this.byType.get(consumer.on.type) ?? [];
    assert.ok(
      list.length === 0 ||
        (consumer.recurEveryMs === undefined &&
          list.every((other) => other.recurEveryMs === undefined)),
      `a recurring outbox consumer must be the only consumer of ${consumer.on.type}: each recurring consumer sends one event per slot, and every consumer of the type receives it`
    );
    const erased = eraseConsumer(consumer);
    this.byId.set(erased.id, erased);
    list.push(erased);
    this.byType.set(erased.on.type, list);
  }

  registerAll(consumers: ReadonlyArray<OutboxConsumerDef>): void {
    for (const c of consumers) this.register(c);
  }

  get(id: string): OutboxConsumerDef | undefined {
    return this.byId.get(id);
  }

  consumersForType(type: string): readonly OutboxConsumerDef[] {
    return this.byType.get(type) ?? [];
  }

  all(): readonly OutboxConsumerDef[] {
    return [...this.byId.values()];
  }

  messageTypes(): readonly string[] {
    return [...this.byType.keys()];
  }
}

export function resolveRetryPolicy(
  consumer: OutboxConsumerDef
): OutboxRetryPolicy {
  return consumer.retryPolicy ?? DEFAULT_OUTBOX_RETRY_POLICY;
}
