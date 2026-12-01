// @io-wall-ok clock timers random environment
const DEFAULT_SEED = 424_242;

export const DEFAULT_REPLAY_TRACES = 1;

export function quintSeed(): string {
  if (process.env['PBT_RANDOM'] === '1') {
    const [draw = 0] = crypto.getRandomValues(new Uint32Array(1));
    return `0x${draw.toString(16)}`;
  }
  const raw = process.env['FC_SEED'];
  const seed = raw !== undefined && raw.length > 0 ? Number(raw) : DEFAULT_SEED;
  if (!Number.isSafeInteger(seed) || seed < 0) {
    throw new Error(`quint: FC_SEED=${String(raw)} is not a whole number`);
  }
  return `0x${seed.toString(16)}`;
}

export function quintReplayBudget(): number {
  const raw = process.env['QUINT_REPLAY_TRACES']?.trim() ?? '';
  if (raw.length === 0) return DEFAULT_REPLAY_TRACES;
  if (raw === 'all') return Number.POSITIVE_INFINITY;
  const budget = Number(raw);
  if (!Number.isSafeInteger(budget) || budget < 1) {
    throw new Error(
      `quint: QUINT_REPLAY_TRACES=${raw} is neither "all" nor a whole number of traces`
    );
  }
  return budget;
}

export function verificationTimeLimitsEnabled(
  env: Readonly<Record<string, string | undefined>> = process.env
): boolean {
  const mode = env['VERIFY_TIME_LIMITS']?.trim() ?? '';
  if (mode === 'off') return false;
  if (mode === '' || mode === 'on') return true;
  throw new Error(`verification: VERIFY_TIME_LIMITS=${mode} must be on or off`);
}

export function verifyDeadlineMs(
  declaredMs: number,
  env: Readonly<Record<string, string | undefined>> = process.env
): number {
  if (!verificationTimeLimitsEnabled(env)) return Number.POSITIVE_INFINITY;
  const raw = env['QUINT_VERIFY_TIME_SCALE']?.trim() ?? '';
  if (raw.length === 0) return declaredMs;
  const scale = Number(raw);
  if (!Number.isFinite(scale) || scale < 1) {
    throw new Error(
      `quint: QUINT_VERIFY_TIME_SCALE=${raw} is not a factor of one or more`
    );
  }
  return Math.round(declaredMs * scale);
}

export function wallStopwatch(): () => number {
  const start = performance.now();
  return () => Math.round(performance.now() - start);
}

export function wallDeadline(ms: number, onExpire: () => void): () => void {
  if (ms === Number.POSITIVE_INFINITY) return () => {};
  const timer = setTimeout(onExpire, ms);
  return () => clearTimeout(timer);
}
