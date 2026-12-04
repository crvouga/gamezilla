// @io-wall-ok filesystem dynamic
import type { ConformanceNeed } from './game-conformance';

function needsOf(
  file: string,
  module: unknown,
  isNeed: (value: string) => value is ConformanceNeed
): readonly ConformanceNeed[] {
  if (typeof module === 'object' && module !== null && 'default' in module) {
    const list: unknown = module.default;
    if (
      Array.isArray(list) &&
      list.every(
        (item): item is ConformanceNeed =>
          typeof item === 'string' && isNeed(item)
      )
    )
      return list;
  }
  throw new Error(`${file} does not list conformance needs`);
}

export async function loadSpecificationNeeds(
  isNeed: (value: string) => value is ConformanceNeed
): Promise<Readonly<Record<string, readonly ConformanceNeed[]>>> {
  const files = [
    ...new Bun.Glob('*.json').scanSync(`${import.meta.dir}/../specifications`),
  ].sort();
  const entries = await Promise.all(
    files.map(async (file) => {
      const module: unknown = await import(`../specifications/${file}`, {
        with: { type: 'json' },
      });
      return [
        file.slice(0, -'.json'.length),
        needsOf(file, module, isNeed),
      ] as const;
    })
  );
  return Object.fromEntries(entries);
}
