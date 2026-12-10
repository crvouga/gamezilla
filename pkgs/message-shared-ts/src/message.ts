import type { Assert } from '@pkgs/assert-root-shared-ts/assert';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import type { JoinDot, Keyword } from '@pkgs/keyword-shared-ts/keyword';
import {
  assertLocalName,
  assertNamespacedKeyword,
  isNamespacedKeyword,
  joinKeywordSegments,
} from '@pkgs/keyword-shared-ts/keyword';

export type Message<P = unknown> = { type: Keyword; payload: P };

export type MessagePayloadValidator<P> = (payload: unknown) => payload is P;

export interface MessageTag<P = unknown> {
  readonly type: Keyword;
  readonly validatePayload: MessagePayloadValidator<P>;
  (payload: unknown): Message<P>;
  is(msg: Message): msg is Message<P>;
}

export interface MessageNamespace<Prefix extends string = string> {
  readonly prefix: Prefix;
  <P>(name: string, validatePayload: MessagePayloadValidator<P>): MessageTag<P>;
  owns(msg: Message): boolean;
}

export function isPlainRecord(
  value: unknown
): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function isMessageEnvelope(value: unknown): value is Message {
  if (!isPlainRecord(value)) return false;
  if (!('type' in value) || typeof value['type'] !== 'string') return false;
  if (!isNamespacedKeyword(value['type'])) return false;
  if (!('payload' in value)) return false;
  return true;
}

export function assertMessageEnvelope(
  a: Assert,
  value: unknown
): asserts value is Message {
  a.ok(
    isMessageEnvelope(value),
    'value is not a valid Message envelope ({ type: Keyword, payload })',
    { value }
  );
}

export function acceptUnknownPayload(_payload: unknown): _payload is unknown {
  return true;
}

function assertValidMessageSegment(
  a: Assert,
  _label: string,
  value: string
): void {
  assertLocalName(a, value);
}

function freezeOwnProperty(target: object, key: string): void {
  Object.defineProperty(target, key, {
    enumerable: false,
    configurable: false,
    writable: false,
  });
}

function createMessageTag<P>(
  fullType: Keyword,
  validatePayload: MessagePayloadValidator<P>
): MessageTag<P> {
  const constructed = new WeakMap<Message, unknown>();
  function tag(payload: unknown): Message<P> {
    if (!validatePayload(payload)) {
      assert.fail(`invalid payload for message type ${fullType}`, {
        type: fullType,
        payload,
      });
    }
    const message = { type: fullType, payload };
    constructed.set(message, payload);
    return message;
  }
  const messageTag = Object.assign(tag, {
    type: fullType,
    validatePayload,
    is: (msg: Message): msg is Message<P> =>
      msg.type === fullType &&
      ((constructed.has(msg) && constructed.get(msg) === msg.payload) ||
        validatePayload(msg.payload)),
  });
  freezeOwnProperty(messageTag, 'type');
  freezeOwnProperty(messageTag, 'validatePayload');
  return messageTag;
}

export function createMessageNamespace<
  const Segments extends readonly string[],
>(...segments: Segments): MessageNamespace<JoinDot<Segments>> {
  assert.ok(
    segments.length > 0,
    'createMessageNamespace requires at least one namespace segment'
  );
  for (const seg of segments) {
    assertValidMessageSegment(assert, 'namespace segment', seg);
  }
  const prefix = joinKeywordSegments(...segments);

  function bind<P>(
    name: string,
    validatePayload: MessagePayloadValidator<P>
  ): MessageTag<P> {
    assertValidMessageSegment(assert, 'message name', name);
    const fullTypeStr = `${prefix}/${name}`;
    assertNamespacedKeyword(assert, fullTypeStr);
    return createMessageTag(fullTypeStr, validatePayload);
  }

  const namespace = Object.assign(bind, {
    prefix,
    owns: (msg: Message): boolean => msg.type.startsWith(`${prefix}/`),
  });
  freezeOwnProperty(namespace, 'prefix');
  return namespace;
}
