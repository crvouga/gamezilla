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

export function defineModerationPolicy<K extends string>(
  kinds: Readonly<Record<K, ContentKindPolicy>>
): ModerationPolicy<K> {
  const compiled = {} as Record<K, CompiledKindPolicy>;
  const parts: string[] = [];
  for (const kind of Object.keys(kinds).sort() as K[]) {
    compiled[kind] = compileKind(kinds[kind]);
    parts.push(`${kind}:${kinds[kind].checks.map(checkKey).join(',')}`);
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
