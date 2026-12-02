import { Assert } from '@pkgs/assert-root-shared-ts/assert';
import { hotAssert } from '@pkgs/assert-root-shared-ts/hot-asserts';
import { present } from '@pkgs/assert-root-shared-ts/present';
import type {
  Message,
  MessageNamespace,
  MessagePayloadValidator,
  MessageTag,
} from './message';
import { assertMessageEnvelope } from './message';

const validation: Assert = Assert.validation();

type Handler<TState, TCtx, TOutput, P = unknown> = (
  state: TState,
  ctx: TCtx,
  msg: Message<P>
) => TOutput;

type CompiledHandler<TState, TCtx, TOutput> = (
  state: TState,
  ctx: TCtx,
  msg: Message
) => TOutput;

export interface MessageRouter<TState, TCtx, TOutput> {
  on<P>(
    tag: MessageTag<P>,
    handler: Handler<TState, TCtx, TOutput, P>
  ): MessageRouter<TState, TCtx, TOutput>;
  dispatch(
    state: TState,
    ctx: TCtx,
    msg: Message,
    fallback: (state: TState, ctx: TCtx, msg: Message) => TOutput
  ): TOutput;
  has(msg: Message): boolean;
}

export interface ComposedMessageRouter<TState, TCtx, TOutput> {
  dispatch(
    state: TState,
    ctx: TCtx,
    msg: Message,
    fallback: (state: TState, ctx: TCtx, msg: Message) => TOutput
  ): TOutput;
  has(msg: Message): boolean;
}

/**
 * Checks a message's payload against the tag it was routed by. Narrows the
 * message to the tag's payload type only after the runtime check succeeds.
 */
function assertRoutedPayload<P>(
  validatePayload: MessagePayloadValidator<P>,
  fullType: string,
  msg: Message
): asserts msg is Message<P> {
  if (!validatePayload(msg.payload)) {
    validation.fail(`invalid payload for routed message type ${fullType}`, {
      type: fullType,
      payload: msg.payload,
    });
  }
}

class MessageRouterImpl<TState, TCtx, TOutput>
  implements MessageRouter<TState, TCtx, TOutput>
{
  private readonly handlers = new Map<
    string,
    CompiledHandler<TState, TCtx, TOutput>
  >();
  private readonly prefixSlash: string | undefined;
  private readonly namespacePrefix: string | undefined;

  constructor(namespace: MessageNamespace | undefined) {
    if (namespace !== undefined) {
      this.namespacePrefix = namespace.prefix;
      this.prefixSlash = `${namespace.prefix}/`;
    } else {
      this.namespacePrefix = undefined;
      this.prefixSlash = undefined;
    }
  }

  on<P>(
    tag: MessageTag<P>,
    handler: Handler<TState, TCtx, TOutput, P>
  ): MessageRouter<TState, TCtx, TOutput> {
    const ps = this.prefixSlash;
    if (ps !== undefined) {
      validation.ok(
        tag.type.startsWith(ps),
        `message tag ${tag.type} is not in router namespace ${this.namespacePrefix}`
      );
    }
    validation.ok(
      !this.handlers.has(tag.type),
      `duplicate message router registration for type: ${tag.type}`
    );

    const fullType = tag.type;
    const compiled: CompiledHandler<TState, TCtx, TOutput> = (
      state,
      ctx,
      msg
    ) => {
      assertRoutedPayload(tag.validatePayload, fullType, msg);
      return handler(state, ctx, msg);
    };
    this.handlers.set(fullType, compiled);
    return this;
  }

  has(msg: Message): boolean {
    assertMessageEnvelope(hotAssert(), msg);
    const ps = this.prefixSlash;
    if (ps !== undefined && !msg.type.startsWith(ps)) {
      return false;
    }
    return this.handlers.has(msg.type);
  }

  dispatch(
    state: TState,
    ctx: TCtx,
    msg: Message,
    fallback: (state: TState, ctx: TCtx, msg: Message) => TOutput
  ): TOutput {
    assertMessageEnvelope(hotAssert(), msg);
    const ps = this.prefixSlash;
    if (ps !== undefined && !msg.type.startsWith(ps)) {
      return fallback(state, ctx, msg);
    }
    const compiled = this.handlers.get(msg.type);
    if (compiled === undefined) {
      return fallback(state, ctx, msg);
    }
    return compiled(state, ctx, msg);
  }
}

export function createMessageRouter<TState, TCtx, TOutput>(
  namespace?: MessageNamespace
): MessageRouter<TState, TCtx, TOutput> {
  return new MessageRouterImpl<TState, TCtx, TOutput>(namespace);
}

export function createComposedMessageRouter<TState, TCtx, TOutput>(
  children: ReadonlyArray<{
    namespace: MessageNamespace;
    router: MessageRouter<TState, TCtx, TOutput>;
  }>
): ComposedMessageRouter<TState, TCtx, TOutput> {
  const seen = new Set<string>();
  const prefixes: string[] = [];
  const routers: MessageRouter<TState, TCtx, TOutput>[] = [];
  for (const { namespace, router } of children) {
    validation.ok(
      !seen.has(namespace.prefix),
      `duplicate composed router namespace prefix: ${namespace.prefix}`
    );
    seen.add(namespace.prefix);
    prefixes.push(`${namespace.prefix}/`);
    routers.push(router);
  }
  const n = prefixes.length;

  return {
    dispatch(state, ctx, msg, fallback) {
      assertMessageEnvelope(hotAssert(), msg);
      const type = msg.type;
      for (let i = 0; i < n; i++) {
        if (type.startsWith(present(prefixes[i], 'prefixes[i]'))) {
          return present(routers[i], 'routers[i]').dispatch(
            state,
            ctx,
            msg,
            fallback
          );
        }
      }
      return fallback(state, ctx, msg);
    },
    has(msg) {
      assertMessageEnvelope(hotAssert(), msg);
      const type = msg.type;
      for (let i = 0; i < n; i++) {
        if (type.startsWith(present(prefixes[i], 'prefixes[i]'))) {
          return present(routers[i], 'routers[i]').has(msg);
        }
      }
      return false;
    },
  };
}
