import type { ExecutionContext } from '@libs/app-root-shared-ts/worker-handler';

// The fetch context the Hono app receives: the worker context plus the
// `props` slot Hono requires for Wrangler compatibility.
export type HonoExecutionContext = {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
  props: undefined;
};

export function toHonoExecutionContext(
  ctx: ExecutionContext
): HonoExecutionContext {
  return {
    waitUntil: (promise) => ctx.waitUntil(promise),
    passThroughOnException: () => ctx.passThroughOnException(),
    props: undefined,
  };
}
