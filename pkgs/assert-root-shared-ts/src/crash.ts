import type { CrashHandler } from './crash-handler';
import { FallbackCrashHandler } from './crash-handler-default';

const handlers: CrashHandler[] = [];

export function registerCrashHandler(handler: CrashHandler): () => void {
  handlers.push(handler);
  handlers.sort((a, b) => a.priority - b.priority);
  return () => {
    const i = handlers.indexOf(handler);
    if (i >= 0) handlers.splice(i, 1);
  };
}

function dispatchCrash(
  message: string,
  context?: Record<string, unknown>
): void {
  for (const h of handlers) {
    if (h.match()) {
      h.crash(message, context);
      return;
    }
  }
  new FallbackCrashHandler().crash(message, context);
}

export function crash(
  condition: boolean,
  message: string,
  context?: Record<string, unknown>
): asserts condition {
  if (condition) return;
  dispatchCrash(message, context);
}
