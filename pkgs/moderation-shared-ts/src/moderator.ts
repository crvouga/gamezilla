import type { ModerationFinding } from './check';
import { checkKey, toFinding } from './check';
import { Lru } from './lru';
import type {
  CompiledKindPolicy,
  ModerationPolicy,
  ModerationSubject,
  StoredDynamicVerdict,
} from './policy';
import { liveDynamicFindings } from './policy';

export type WriteVerdict =
  | { readonly allowed: true }
  | {
      readonly allowed: false;
      readonly finding: ModerationFinding;
    };

export type DisplayText =
  | { readonly masked: false; readonly text: string }
  | {
      readonly masked: true;
      readonly text: string | null;
      readonly findings: readonly ModerationFinding[];
    };

export type Moderator<K extends string> = {
  readonly fingerprint: string;
  inspect(kind: K, text: string): readonly ModerationFinding[];
  checkWrite(kind: K, text: string): WriteVerdict;
  display(
    kind: K,
    text: string,
    subject: ModerationSubject,
    dynamic?: readonly StoredDynamicVerdict[]
  ): DisplayText;
  inspectDynamic(kind: K, text: string): Promise<StoredDynamicVerdict[]>;
};

export type ModeratorOptions = {
  readonly cacheSize?: number | undefined;
};

const NO_FINDINGS: readonly ModerationFinding[] = Object.freeze([]);

function runStatic(
  kind: CompiledKindPolicy,
  text: string
): readonly ModerationFinding[] {
  let findings: ModerationFinding[] | null = null;
  for (const check of kind.staticChecks) {
    const hit = check.inspect(text);
    if (hit === null) continue;
    const finding = toFinding(check, hit);
    if (finding.action === 'refuse') return [finding];
    findings ??= [];
    findings.push(finding);
  }
  return findings ?? NO_FINDINGS;
}

type Inspector<K extends string> = (
  kind: K,
  text: string
) => readonly ModerationFinding[];

function createInspector<K extends string>(
  policy: ModerationPolicy<K>,
  capacity: number
): Inspector<K> {
  const findingsCache = new Lru<readonly ModerationFinding[]>(capacity);
  return (kind, text) => {
    if (text.length === 0) return NO_FINDINGS;
    const key = `${kind}\u0000${text}`;
    const cached = findingsCache.get(key);
    if (cached !== undefined) return cached;
    const findings = runStatic(policy.kinds[kind], text);
    findingsCache.set(key, findings);
    return findings;
  };
}

type Masker<K extends string> = (
  kind: K,
  text: string,
  subject: ModerationSubject
) => string | null;

function createMasker<K extends string>(
  policy: ModerationPolicy<K>,
  capacity: number
): Masker<K> {
  const aliasCache = new Lru<string>(capacity);
  return (kind, text, subject) => {
    const mask = policy.kinds[kind].mask;
    if (mask.kind === 'hide') return null;
    if (mask.kind === 'censor') return mask.censor(text);
    const key = `${kind}\u0000${subject.id}`;
    const cached = aliasCache.get(key);
    if (cached !== undefined) return cached;
    const alias = mask.alias(subject);
    aliasCache.set(key, alias);
    return alias;
  };
}

function writeVerdictFor(findings: readonly ModerationFinding[]): WriteVerdict {
  const refusal = findings.find((f) => f.action === 'refuse');
  return refusal === undefined
    ? { allowed: true }
    : { allowed: false, finding: refusal };
}

type Display<K extends string> = (
  kind: K,
  text: string,
  subject: ModerationSubject,
  dynamic: readonly StoredDynamicVerdict[] | undefined
) => DisplayText;

function createDisplay<K extends string>(
  policy: ModerationPolicy<K>,
  inspect: Inspector<K>,
  masker: Masker<K>
): Display<K> {
  return (kind, text, subject, dynamic) => {
    const staticFindings = inspect(kind, text);
    const dynamicFindings =
      dynamic === undefined || dynamic.length === 0
        ? NO_FINDINGS
        : liveDynamicFindings(policy.kinds[kind], dynamic);
    if (staticFindings.length === 0 && dynamicFindings.length === 0) {
      return { masked: false, text };
    }
    return {
      masked: true,
      text: masker(kind, text, subject),
      findings: [...staticFindings, ...dynamicFindings],
    };
  };
}

async function inspectDynamicChecks<K extends string>(
  policy: ModerationPolicy<K>,
  kind: K,
  text: string
): Promise<StoredDynamicVerdict[]> {
  const checks = policy.kinds[kind].dynamicChecks;
  return Promise.all(
    checks.map(async (check) => {
      const hit = await check.inspect(text);
      return {
        checkKey: checkKey(check),
        finding: hit === null ? null : toFinding(check, hit),
      };
    })
  );
}

export function createModerator<K extends string>(
  policy: ModerationPolicy<K>,
  options: ModeratorOptions = {}
): Moderator<K> {
  const capacity = options.cacheSize ?? 4096;
  const inspect = createInspector(policy, capacity);
  const masker = createMasker(policy, capacity);

  return {
    fingerprint: policy.fingerprint,
    inspect,
    checkWrite: (kind, text) => writeVerdictFor(inspect(kind, text)),
    display: createDisplay(policy, inspect, masker),
    inspectDynamic: (kind, text) => inspectDynamicChecks(policy, kind, text),
  };
}
