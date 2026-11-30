export interface CrashHandler {
  readonly priority: number;
  match(): boolean;
  crash(message: string, context?: Record<string, unknown>): void;
}
