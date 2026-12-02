import {
  createMessageNamespace,
  isPlainRecord,
} from '@pkgs/message-shared-ts/message';
import { Outbox } from '@pkgs/outbox-shared-ts/outbox';
import type { OutboxSendCtx } from '@pkgs/outbox-shared-ts/types';
import type { EventEnvelope } from './business-event';
import { serializeTraceContext } from './correlation';
import type { EventContract, EventPayload } from './event-contract';
import { validateEvent } from './event-contract';

export type PendingTelemetryEvent = {
  readonly envelope: EventEnvelope;
  readonly attributes: Readonly<Record<string, unknown>>;
  readonly traceparent?: string;
};

export function createEventOutbox<C extends EventContract>(contract: C) {
  const message = createMessageNamespace('telemetry', contract.owner)(
    `${contract.name.replaceAll('.', '-')}-v${contract.version}`,
    (value): value is PendingTelemetryEvent => validPending(contract, value)
  );
  return {
    message,
    async enqueue(
      ctx: OutboxSendCtx,
      input: {
        readonly attributes: EventPayload<C>;
        readonly envelope: EventEnvelope;
        readonly traceparent?: string;
      }
    ): Promise<void> {
      const traceparent = input.traceparent ?? serializeTraceContext();
      await new Outbox(ctx).send({
        id: `telemetry:${contract.name}:v${contract.version}:${input.envelope.id}`,
        message: message({
          ...input,
          ...(traceparent === undefined ? {} : { traceparent }),
        }),
      });
    },
  };
}

const TRACEPARENT_PATTERN = /^00-[0-9a-f]{32}-[0-9a-f]{16}-0[01]$/;

function validPending(
  contract: EventContract,
  value: unknown
): value is PendingTelemetryEvent {
  if (
    !isPlainRecord(value) ||
    !isPlainRecord(value['attributes']) ||
    !isPlainRecord(value['envelope'])
  )
    return false;
  return (
    validateEvent(contract, value['attributes']) &&
    validEnvelopeId(value['envelope']) &&
    validOccurredAt(value['envelope']) &&
    validSynthetic(value['envelope']) &&
    validTraceparent(value['traceparent'])
  );
}

function validEnvelopeId(envelope: Readonly<Record<string, unknown>>): boolean {
  const id = envelope['id'];
  return (
    typeof id === 'string' &&
    id.length > 0 &&
    id.length <= 256 &&
    !/\s|@/.test(id)
  );
}

function validOccurredAt(envelope: Readonly<Record<string, unknown>>): boolean {
  const occurredAtMs = envelope['occurredAtMs'];
  return (
    typeof occurredAtMs === 'number' &&
    Number.isSafeInteger(occurredAtMs) &&
    occurredAtMs >= 0
  );
}

function validSynthetic(envelope: Readonly<Record<string, unknown>>): boolean {
  const synthetic = envelope['synthetic'];
  return synthetic === undefined || typeof synthetic === 'boolean';
}

function validTraceparent(traceparent: unknown): boolean {
  return (
    traceparent === undefined ||
    (typeof traceparent === 'string' && TRACEPARENT_PATTERN.test(traceparent))
  );
}
