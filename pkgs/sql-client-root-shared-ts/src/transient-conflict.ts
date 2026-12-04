const TRANSIENT_CONFLICT_CODES: ReadonlySet<string> = new Set([
  '40001',
  '40P01',
]);
const MAX_CAUSE_DEPTH = 4;

function codeOf(value: object): unknown {
  return 'code' in value ? value.code : undefined;
}

function causeOf(value: object): unknown {
  return 'cause' in value ? value.cause : undefined;
}

export function isTransientConflict(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < MAX_CAUSE_DEPTH; depth += 1) {
    if (current === null || typeof current !== 'object') return false;
    const code = codeOf(current);
    if (typeof code === 'string' && TRANSIENT_CONFLICT_CODES.has(code))
      return true;
    current = causeOf(current);
  }
  return false;
}
