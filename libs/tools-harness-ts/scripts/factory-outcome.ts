export type ExitCode = 0 | 1 | 2;

export type Outcome = {
  readonly code: ExitCode;
  readonly data: Readonly<Record<string, unknown>>;
  readonly message: string;
};

export function done(
  message: string,
  data: Readonly<Record<string, unknown>> = {}
): Outcome {
  return { code: 0, data: { ok: true, ...data }, message };
}

export function idle(
  message: string,
  data: Readonly<Record<string, unknown>> = {}
): Outcome {
  return { code: 2, data: { ok: true, idle: true, ...data }, message };
}

export function failed(
  message: string,
  data: Readonly<Record<string, unknown>> = {}
): Outcome {
  return { code: 1, data: { ok: false, error: message, ...data }, message };
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
