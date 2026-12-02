import { isMember } from './closed-set';
import type { FactPredicate, FactValue } from './facts';
import type {
  DenialReason,
  PolicyVersionMeta,
  RestrictionSpec,
  UiTreatment,
  UnlockEntry,
} from './policy';
import { DENIAL_REASONS, UI_TREATMENTS } from './policy';
import type { QuotaGrant } from './quota-window';
import { QUOTA_WINDOWS, RESET_BOUNDARIES } from './quota-window';

const MAX_ENTRIES = 256;

export function isPlainObject(
  value: unknown
): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFactValue(value: unknown): value is FactValue {
  if (value === null) return true;
  if (['string', 'number', 'boolean'].includes(typeof value)) return true;
  return Array.isArray(value) && value.every((v) => typeof v === 'string');
}

function isFactRecord(
  value: unknown
): value is Readonly<Record<string, FactValue>> {
  return isPlainObject(value) && Object.values(value).every(isFactValue);
}

export function readPredicate(
  value: unknown,
  label: string,
  issues: string[]
): FactPredicate | undefined {
  if (value === undefined) return undefined;
  if (value === 'always') return 'always';
  if (!isFactRecord(value)) {
    issues.push(`${label} must be "always" or an object of fact values`);
    return undefined;
  }
  return value;
}

function isLimit(value: unknown): value is number | null {
  return (
    value === null ||
    (typeof value === 'number' && Number.isInteger(value) && value >= 0)
  );
}

function readQuotaGrant(
  value: unknown,
  label: string,
  issues: string[]
): QuotaGrant | undefined {
  if (value === 'unlimited') return { limit: null, window: 'lifetime' };
  if (!isPlainObject(value)) {
    issues.push(`${label} must be "unlimited" or a quota object`);
    return undefined;
  }
  const limit = value['limit'] === 'unlimited' ? null : value['limit'];
  const window = value['window'];
  const boundary = value['resetBoundary'];
  if (!isLimit(limit) || !isMember(QUOTA_WINDOWS, window)) {
    issues.push(`${label} needs a limit and a known window`);
    return undefined;
  }
  if (boundary !== undefined && !isMember(RESET_BOUNDARIES, boundary)) {
    issues.push(`${label}.resetBoundary is unknown`);
    return undefined;
  }
  return {
    limit,
    window,
    ...(boundary === undefined ? {} : { resetBoundary: boundary }),
  };
}

function readRecord<T>(
  value: unknown,
  label: string,
  issues: string[],
  readEntry: (entry: unknown, entryLabel: string, key: string) => T | undefined
): Record<string, T> | undefined {
  if (value === undefined) return undefined;
  if (!isPlainObject(value) || Object.keys(value).length > MAX_ENTRIES) {
    issues.push(`${label} must be an object of at most ${MAX_ENTRIES} entries`);
    return undefined;
  }
  const out: Record<string, T> = {};
  for (const [key, entry] of Object.entries(value)) {
    const read = readEntry(entry, `${label}["${key}"]`, key);
    if (read !== undefined) out[key] = read;
  }
  return out;
}

export function readQuotas(
  value: unknown,
  label: string,
  issues: string[]
): Record<string, QuotaGrant> | undefined {
  return readRecord(value, label, issues, (entry, entryLabel) =>
    readQuotaGrant(entry, entryLabel, issues)
  );
}

export function readParams(
  value: unknown,
  label: string,
  issues: string[]
): Record<string, number | null> | undefined {
  return readRecord(value, label, issues, (entry, entryLabel) => {
    const parsed = entry === 'unlimited' ? null : entry;
    if (parsed === null || typeof parsed === 'number') return parsed;
    issues.push(`${entryLabel} must be a number or "unlimited"`);
    return undefined;
  });
}

function readRestriction(
  value: unknown,
  label: string,
  issues: string[]
): RestrictionSpec | undefined {
  if (!isPlainObject(value)) {
    issues.push(`${label} must be an object`);
    return undefined;
  }
  const when = readPredicate(value['when'], `${label}.when`, issues);
  const deny = value['deny'];
  if (
    when === undefined ||
    !Array.isArray(deny) ||
    !deny.every((d) => typeof d === 'string')
  ) {
    issues.push(`${label} needs "when" and a string "deny" list`);
    return undefined;
  }
  const reason = value['reason'];
  if (reason !== undefined && !isMember(DENIAL_REASONS, reason)) {
    issues.push(`${label}.reason must be a denial reason`);
    return undefined;
  }
  return {
    when,
    deny: [...deny],
    ...(reason === undefined ? {} : { reason }),
  };
}

function readUnlockEntry(
  value: unknown,
  label: string,
  issues: string[]
): UnlockEntry | undefined {
  if (!isPlainObject(value) || typeof value['titleKey'] !== 'string') {
    issues.push(`${label} needs a string titleKey`);
    return undefined;
  }
  const bodyKey = value['bodyKey'];
  const ctaTarget = value['ctaTarget'];
  const secondaryCta = value['secondaryCta'];
  return {
    titleKey: value['titleKey'],
    ...(typeof bodyKey === 'string' ? { bodyKey } : {}),
    ...(typeof ctaTarget === 'string' ? { ctaTarget } : {}),
    ...(typeof secondaryCta === 'string' ? { secondaryCta } : {}),
  };
}

function readUnlockRefs(
  value: unknown,
  issues: string[]
): PolicyVersionMeta['unlockRefs'] {
  return readRecord(value, 'policy.unlockRefs', issues, (entry, label) =>
    readRecord(entry, label, issues, (inner, innerLabel, reason) => {
      if (!isMember(DENIAL_REASONS, reason)) {
        issues.push(`${innerLabel}: unknown reason`);
        return undefined;
      }
      return readUnlockEntry(inner, innerLabel, issues);
    })
  );
}

function readEnumRecord<T extends string>(
  value: unknown,
  label: string,
  allowed: readonly T[],
  issues: string[]
): Record<string, T> | undefined {
  return readRecord(value, label, issues, (entry, entryLabel) => {
    if (isMember(allowed, entry)) return entry;
    issues.push(`${entryLabel} is not an allowed value`);
    return undefined;
  });
}

function readVersionField(
  value: unknown,
  issues: string[]
): Pick<PolicyVersionMeta, 'version'> {
  if (value !== undefined && typeof value !== 'string') {
    issues.push('policy.version must be a string');
  }
  return typeof value === 'string' ? { version: value } : {};
}

function readActiveFromField(
  value: unknown,
  issues: string[]
): Pick<PolicyVersionMeta, 'activeFromMs'> {
  if (
    value !== undefined &&
    (typeof value !== 'number' || !Number.isFinite(value))
  ) {
    issues.push('policy.activeFromMs must be a finite number');
  }
  return typeof value === 'number' ? { activeFromMs: value } : {};
}

export function readPolicyMeta(
  raw: Record<string, unknown>,
  issues: string[]
): PolicyVersionMeta {
  const version = readVersionField(raw['version'], issues);
  const activeFrom = readActiveFromField(raw['activeFromMs'], issues);
  const restrictions = readRecord(
    raw['restrictions'],
    'policy.restrictions',
    issues,
    (entry, label) => readRestriction(entry, label, issues)
  );
  const unlockRefs = readUnlockRefs(raw['unlockRefs'], issues);
  const treatments = readEnumRecord<UiTreatment>(
    raw['treatments'],
    'policy.treatments',
    UI_TREATMENTS,
    issues
  );
  const denialReasons = readEnumRecord<DenialReason>(
    raw['denialReasons'],
    'policy.denialReasons',
    DENIAL_REASONS,
    issues
  );
  return {
    ...version,
    ...activeFrom,
    ...(restrictions === undefined ? {} : { restrictions }),
    ...(unlockRefs === undefined ? {} : { unlockRefs }),
    ...(treatments === undefined ? {} : { treatments }),
    ...(denialReasons === undefined ? {} : { denialReasons }),
  };
}
