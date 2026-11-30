import { technicalKey } from '@libs/product-identity-shared-ts/technical-names';
import { sha256 } from '@noble/hashes/sha2.js';
import type {
  EventContract,
  EventPayload,
} from '@pkgs/observability-root-shared-ts/event-contract';
import { createEventOutbox } from '@pkgs/observability-root-shared-ts/event-outbox';
import type { OutboxSendCtx } from '@pkgs/outbox-shared-ts/types';

type DomainEventContext = OutboxSendCtx & {
  readonly env: {
    readonly serverNow?: () => Date;
    readonly synthetic?: boolean;
  };
};

const TELEMETRY_SALT = `${technicalKey('telemetry', ':')}:v1:`;

export function telemetrySubjectId(id: string): string {
  return [...sha256(new TextEncoder().encode(`${TELEMETRY_SALT}${id}`))]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export function createDomainEvent<const C extends EventContract>(contract: C) {
  const outbox = createEventOutbox(contract);
  return {
    contract,
    outbox,
    async record(
      ctx: DomainEventContext,
      input: {
        readonly id: string;
        readonly attributes: EventPayload<C>;
      }
    ): Promise<void> {
      if (ctx.env.serverNow === undefined) return;
      const attributes = { ...input.attributes };
      for (const [key, value] of Object.entries(attributes)) {
        if (key.endsWith('.id') && typeof value === 'string')
          Reflect.set(attributes, key, telemetrySubjectId(`${key}:${value}`));
      }
      await outbox.enqueue(ctx, {
        attributes,
        envelope: {
          id: telemetrySubjectId(`${contract.name}:${input.id}`),
          occurredAtMs: ctx.env.now().getTime(),
          ...(ctx.env.synthetic === undefined
            ? {}
            : { synthetic: ctx.env.synthetic }),
        },
      });
    },
  };
}
