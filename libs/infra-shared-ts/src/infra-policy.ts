export function parseDeletable(rego: string): Set<string> {
  const start = rego.search(/^deletable\s*:=\s*\{/m);
  if (start === -1) return new Set();
  const end = rego.indexOf('\n}', start);
  const body = rego.slice(start, end === -1 ? rego.length : end);
  const types = new Set<string>();
  for (const line of body.split('\n')) {
    const code = line.replace(/#.*$/, '');
    for (const match of code.matchAll(/"([a-z0-9_]+)"/g)) {
      const [, type] = match;
      if (type !== undefined) types.add(type);
    }
  }
  return types;
}
