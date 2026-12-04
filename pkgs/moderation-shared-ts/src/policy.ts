import type {
  DynamicModerationCheck,
  ModerationCheck,
  ModerationFinding,
  StaticModerationCheck,
} from './check';
import { checkKey } from './check';
import { contentKey } from './content-key';

export type ModerationSubject = {
  readonly id: string;
};

export type MaskStrategy =
  | {
      readonly kind: 'alias';
      readonly alias: (subject: ModerationSubject) => string;
    }
  | { readonly kind: 'censor'; readonly censor: (text: string) => string }
  | { readonly kind: 'hide' };

export type ContentKindPolicy = {
  readonly checks: readonly ModerationCheck[];
  readonly mask: MaskStrategy;
};

export type ModerationPolicy<K extends string> = {
  readonly kinds: Readonly<Record<K, CompiledKindPolicy>>;
  readonly fingerprint: string;
};

export type CompiledKindPolicy = {
  readonly staticChecks: readonly StaticModerationCheck[];
  readonly dynamicChecks: readonly DynamicModerationCheck[];
  readonly liveDynamicKeys: ReadonlySet<string>;
  readonly mask: MaskStrategy;
};

function compileKind(policy: ContentKindPolicy): CompiledKindPolicy {
  const ids = new Set<string>();
  for (const check of policy.checks) {
    if (ids.has(check.id)) {
      throw new Error(`moderation: duplicate check id "${check.id}"`);
    }
    ids.add(check.id);
  }
  const staticChecks = policy.checks.filter(
    (c): c is StaticModerationCheck => c.tier === 'static'
  );
  const dynamicChecks = policy.checks.filter(
    (c): c is DynamicModerationCheck => c.tier === 'dynamic'
  );
  return {
    staticChecks,
    dynamicChecks,
    liveDynamicKeys: new Set(dynamicChecks.map(checkKey)),
    mask: policy.mask,
  };
}

function isCompleteRecord<K extends string, V>(
  partial: Partial<Record<K, V>>,
  keys: readonly K[]
): partial is Record<K, V> {
  return keys.every((key) => partial[key] !== undefined);
}

function sortedKindKeys<K extends string>(
  kinds: Readonly<Record<K, ContentKindPolicy>>
): K[] {
  return Object.keys(kinds)
    .sort()
    .filter((kind): kind is K => Object.hasOwn(kinds, kind));
}

export function defineModerationPolicy<K extends string>(
  kinds: Readonly<Record<K, ContentKindPolicy>>
): ModerationPolicy<K> {
  const keys = sortedKindKeys(kinds);
  const compiled: Partial<Record<K, CompiledKindPolicy>> = {};
  const parts: string[] = [];
  for (const kind of keys) {
    compiled[kind] = compileKind(kinds[kind]);
    parts.push(`${kind}:${kinds[kind].checks.map(checkKey).join(',')}`);
  }
  if (!isCompleteRecord(compiled, keys)) {
    throw new Error('moderation: kind policies could not be compiled');
  }
  return { kinds: compiled, fingerprint: contentKey(parts.join('|')) };
}

export type StoredDynamicVerdict = {
  readonly checkKey: string;
  readonly finding: ModerationFinding | null;
};

export function liveDynamicFindings(
  kind: CompiledKindPolicy,
  verdicts: readonly StoredDynamicVerdict[]
): readonly ModerationFinding[] {
  const findings: ModerationFinding[] = [];
  for (const verdict of verdicts) {
    if (verdict.finding === null) continue;
    if (!kind.liveDynamicKeys.has(verdict.checkKey)) continue;
    findings.push(verdict.finding);
  }
  return findings;
}
