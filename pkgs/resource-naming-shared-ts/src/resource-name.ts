import {
  PROVIDER_RULES,
  type ProviderRule,
  type ResourceKind,
} from './provider-rules';

const FNV_OFFSET = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;
const MASK = 0xffffffffffffffffn;

export function stableHash(text: string): string {
  let hash = FNV_OFFSET;
  for (const byte of new TextEncoder().encode(text)) {
    hash ^= BigInt(byte);
    hash = (hash * FNV_PRIME) & MASK;
  }
  return hash.toString(16).padStart(16, '0').slice(0, 8);
}

export type ResourceNameOptions = {
  readonly uniqueIn?: string | undefined;
};

export function resourceName(
  kind: ResourceKind,
  parts: readonly string[],
  options: ResourceNameOptions = {}
): string {
  const rule = PROVIDER_RULES[kind];
  if (parts.length === 0) throw new Error(`${kind}: a name needs a part`);
  let name = parts.join('-');
  if (rule.lowercase) name = name.toLowerCase();
  name = [...name]
    .map((char) => (rule.allowed.test(char) ? char : '-'))
    .join('')
    .replace(/-{2,}/g, '-');
  name = trimHyphens(name);
  if (rule.globallyUnique && options.uniqueIn !== undefined)
    name = `${name}-${stableHash(options.uniqueIn)}`;
  if (name.length > rule.maxLength) {
    const head = trimHyphens(name.slice(0, rule.maxLength - 9));
    name = `${head}-${stableHash(name)}`;
  }
  const problems = nameViolations(kind, name);
  if (problems.length > 0)
    throw new Error(`${kind} "${name}": ${problems.join('; ')}`);
  return name;
}

export function nameViolations(kind: ResourceKind, name: string): string[] {
  const rule = PROVIDER_RULES[kind];
  const out: string[] = lengthViolations(rule, name);
  if (name.length > 0 && !rule.allowed.test(name))
    out.push(`has a character ${kind} refuses`);
  if (rule.lowercase && name !== name.toLowerCase())
    out.push('is not lower case');
  out.push(...edgeViolations(rule, name));
  return out;
}

function lengthViolations(rule: ProviderRule, name: string): string[] {
  const out: string[] = [];
  if (name.length < rule.minLength)
    out.push(`shorter than ${String(rule.minLength)}`);
  if (name.length > rule.maxLength)
    out.push(`longer than ${String(rule.maxLength)}`);
  return out;
}

function edgeViolations(rule: ProviderRule, name: string): string[] {
  const first = name[0];
  const last = name[name.length - 1];
  if (first === undefined || last === undefined) return [];
  return !rule.edge.test(first) || !rule.edge.test(last)
    ? ['starts or ends with a character it may not']
    : [];
}

function trimHyphens(name: string): string {
  return name.replace(/^-+|-+$/g, '');
}
