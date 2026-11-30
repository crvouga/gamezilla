export class AssertCrashError extends Error {
  readonly context: Record<string, unknown> | undefined;
  readonly isAssertCrash = true as const;
  constructor(message: string, context?: Record<string, unknown>) {
    super(message);
    this.name = 'AssertCrashError';
    this.context = context;
  }
}
