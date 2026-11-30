// @io-wall-ok

const NPM_CLIS: Readonly<Record<string, string>> = {
  wrangler: 'wrangler',
};

type Manifest = {
  readonly dependencies?: Record<string, string>;
  readonly devDependencies?: Record<string, string>;
};

export function spawnedCliViolations(input: {
  readonly manifest: Manifest;
  readonly sources: ReadonlyArray<{ path: string; text: string }>;
}): readonly string[] {
  const declared = new Set([
    ...Object.keys(input.manifest.dependencies ?? {}),
    ...Object.keys(input.manifest.devDependencies ?? {}),
  ]);
  const errors: string[] = [];
  for (const [bin, pkg] of Object.entries(NPM_CLIS)) {
    if (declared.has(pkg)) continue;
    const spawn = new RegExp(`[([]\\s*['"\`]${bin}['"\`]`);
    for (const source of input.sources) {
      if (spawn.test(source.text)) {
        errors.push(
          `${source.path} spawns \`${bin}\` but package.json does not declare "${pkg}" (add "${pkg}": "catalog:" to devDependencies)`
        );
      }
    }
  }
  return errors;
}
