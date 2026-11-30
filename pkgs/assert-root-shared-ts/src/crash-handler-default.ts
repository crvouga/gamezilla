import type { CrashHandler } from './crash-handler';

const UNCATCHABLE_ERROR = { __assertion_failure: true };

export class FallbackCrashHandler implements CrashHandler {
  readonly priority = Number.MAX_SAFE_INTEGER;

  match(): boolean {
    return true;
  }

  crash(message: string, context?: Record<string, unknown>): void {
    const { stack } = new Error(message);
    throw { ...UNCATCHABLE_ERROR, message, context, stack };
  }
}
