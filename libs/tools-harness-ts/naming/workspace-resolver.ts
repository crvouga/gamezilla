export interface AliasRule {
  readonly spec: string;
  readonly target: string;
  readonly targetSuffix: string;
  readonly exact: boolean;
}

export interface WorkspaceManifest {
  readonly dir: string;
  readonly name?: string | undefined;
  readonly exports?: unknown;
}

function stripDotSlash(p: string): string {
  return p.startsWith('./') ? p.slice(2) : p;
}

function joinPath(dir: string, rel: string): string {
  const clean = stripDotSlash(rel);
  if (dir === '' || dir === '.') return clean;
  return clean === '' ? dir : `${dir}/${clean}`;
}

const MAX_MANIFEST_NODES = 100_000;

function childValues(value: unknown): readonly unknown[] {
  if (Array.isArray(value)) return value;
  if (value !== null && typeof value === 'object') return Object.values(value);
  return [];
}

function collectStrings(value: unknown, out: string[]): void {
  const pending: unknown[] = [value];
  for (
    let visited = 0;
    visited < MAX_MANIFEST_NODES && pending.length > 0;
    visited++
  ) {
    const next: unknown = pending.pop();
    if (typeof next === 'string') out.push(next);
    else pending.push(...[...childValues(next)].reverse());
  }
  if (pending.length > 0)
    throw new RangeError(
      `collectStrings visited more than ${MAX_MANIFEST_NODES} manifest nodes`
    );
}

function ruleFor(spec: string, target: string): AliasRule | null {
  const specStar = spec.indexOf('*');
  const targetStar = target.indexOf('*');
  if (specStar === -1 && targetStar === -1) {
    return { spec, target, targetSuffix: '', exact: true };
  }
  if (specStar !== spec.length - 1 || targetStar === -1) return null;
  return {
    spec: spec.slice(0, -1),
    target: target.slice(0, targetStar),
    targetSuffix: target.slice(targetStar + 1),
    exact: false,
  };
}

function pushRules(
  spec: string,
  targets: unknown,
  dir: string,
  out: AliasRule[]
): void {
  const strings: string[] = [];
  collectStrings(targets, strings);
  for (const t of strings) {
    const rule = ruleFor(spec, joinPath(dir, t));
    if (rule !== null) out.push(rule);
  }
}

export function rulesFromTsconfigPaths(
  paths: Readonly<Record<string, unknown>>
): AliasRule[] {
  const out: AliasRule[] = [];
  for (const [spec, targets] of Object.entries(paths)) {
    pushRules(spec, targets, '', out);
  }
  return out;
}

export function rulesFromManifests(
  manifests: readonly WorkspaceManifest[]
): AliasRule[] {
  const out: AliasRule[] = [];
  for (const m of manifests) {
    if (m.name === undefined) continue;
    const exportsMap =
      typeof m.exports === 'object' &&
      m.exports !== null &&
      !Array.isArray(m.exports)
        ? m.exports
        : typeof m.exports === 'string'
          ? { '.': m.exports }
          : {};
    for (const [key, targets] of Object.entries(exportsMap)) {
      if (!key.startsWith('.')) continue;
      const spec = key === '.' ? m.name : `${m.name}/${stripDotSlash(key)}`;
      pushRules(spec, targets, m.dir, out);
    }
    out.push({
      spec: `${m.name}/`,
      target: `${m.dir}/`,
      targetSuffix: '',
      exact: false,
    });
  }
  return out;
}

export interface AliasHit {
  readonly rule: AliasRule;
  readonly path: string;
}

export function resolveAlias(
  rules: readonly AliasRule[],
  spec: string
): AliasHit[] {
  const hits: AliasHit[] = [];
  for (const rule of rules) {
    if (rule.exact) {
      if (spec === rule.spec) hits.push({ rule, path: rule.target });
      continue;
    }
    if (!spec.startsWith(rule.spec)) continue;
    const star = spec.slice(rule.spec.length);
    hits.push({ rule, path: `${rule.target}${star}${rule.targetSuffix}` });
  }
  return hits.sort((a, b) => b.rule.spec.length - a.rule.spec.length);
}

export function specifierFor(
  rule: AliasRule,
  newRuleTarget: string,
  newPath: string
): string | null {
  if (rule.exact) return rule.spec;
  if (!newPath.startsWith(newRuleTarget)) return null;
  const rest = newPath.slice(newRuleTarget.length);
  if (!rest.endsWith(rule.targetSuffix)) return null;
  return `${rule.spec}${rest.slice(0, rest.length - rule.targetSuffix.length)}`;
}
