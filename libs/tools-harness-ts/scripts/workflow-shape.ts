import {
  type JsonRecord,
  optionalOf,
  requireArray,
  requireRecord,
  requireString,
  requireStringArray,
} from './checked-json';

export type WorkflowStep = {
  readonly name?: string | undefined;
  readonly run?: string | undefined;
  readonly uses?: string | undefined;
  readonly if?: unknown;
  readonly 'continue-on-error'?: unknown;
  readonly with?: JsonRecord | undefined;
};

function optionalStringField(
  record: JsonRecord,
  key: string,
  what: string
): string | undefined {
  return optionalOf(record[key], (value) =>
    requireString(value, `${what} ${key}`)
  );
}

export function stepOf(value: unknown, what: string): WorkflowStep {
  const record = requireRecord(value, what);
  return {
    name: optionalStringField(record, 'name', what),
    run: optionalStringField(record, 'run', what),
    uses: optionalStringField(record, 'uses', what),
    if: record['if'],
    'continue-on-error': record['continue-on-error'],
    with: optionalOf(record['with'], (with_) =>
      requireRecord(with_, `${what} with`)
    ),
  };
}

export function stepsIn(
  container: unknown,
  what: string
): readonly WorkflowStep[] {
  const steps = optionalOf(requireRecord(container, what)['steps'], (value) =>
    requireArray(value, `${what} steps`)
  );
  return (steps ?? []).map((step, index) =>
    stepOf(step, `${what} step ${String(index)}`)
  );
}

export function needsOf(value: unknown, what: string): readonly string[] {
  return typeof value === 'string' ? [value] : requireStringArray(value, what);
}
