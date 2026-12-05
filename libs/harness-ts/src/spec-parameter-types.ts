// @io-wall-ok filesystem dynamic
import type { ParameterTypeSpec } from '@pkgs/gherkin-shared-ts/registry';

type Entry = { readonly PARAMETER_TYPES: readonly ParameterTypeSpec[] };

const PATTERN = 'parameter-types*.ts';

function isEntry(value: unknown): value is Entry {
  return (
    typeof value === 'object' &&
    value !== null &&
    'PARAMETER_TYPES' in value &&
    Array.isArray(value.PARAMETER_TYPES)
  );
}

async function loadEntry(file: string): Promise<Entry> {
  const loaded: unknown = await import(`./${file}`);
  if (!isEntry(loaded)) {
    throw new Error(`${file} does not export PARAMETER_TYPES`);
  }
  return loaded;
}

async function discover(): Promise<readonly Entry[]> {
  if (typeof Bun === 'undefined') {
    const found = import.meta.glob<Entry>('./parameter-types*.ts', {
      eager: true,
    });
    return Object.keys(found)
      .sort()
      .flatMap((file) => found[file] ?? []);
  }
  const files = [...new Bun.Glob(PATTERN).scanSync(import.meta.dir)].sort();
  return Promise.all(files.map(loadEntry));
}

export const SPEC_PARAMETER_TYPES: readonly ParameterTypeSpec[] = (
  await discover()
).flatMap((entry) => entry.PARAMETER_TYPES);
