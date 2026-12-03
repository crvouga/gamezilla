import { AssertCrashError } from './assert-crash-error';
import type { CrashHandler } from './crash-handler';

export class ThrowingCrashHandler implements CrashHandler {
  readonly priority = 10;
  match(): boolean {
    return true;
  }
  crash(message: string, context?: Record<string, unknown>): void {
    throw new AssertCrashError(message, context);
  }
}
