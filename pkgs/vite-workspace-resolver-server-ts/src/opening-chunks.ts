import type { Plugin } from 'vite';

export function staticModuleClosure(
  roots: readonly string[],
  importsOf: (id: string) => readonly string[]
): Set<string> {
  const closure = new Set<string>();
  const stack = [...roots];
  while (stack.length > 0) {
    const id = stack.pop() as string;
    if (closure.has(id)) continue;
    closure.add(id);
    stack.push(...importsOf(id));
  }
  return closure;
}

export function openingChunkModules(args: {
  readonly startup: string;
  readonly opening: string;
  readonly importsOf: (id: string) => readonly string[];
}): { readonly startup: Set<string>; readonly opening: Set<string> } {
  const startup = staticModuleClosure([args.startup], args.importsOf);
  const opening = staticModuleClosure([args.opening], args.importsOf);
  for (const id of startup) opening.delete(id);
  startup.delete(args.startup);
  opening.delete(args.opening);
  return { startup, opening };
}

export function openingChunks(args: {
  readonly startup: string;
  readonly opening: string;
}): Plugin {
  let groups: ReturnType<typeof openingChunkModules> = {
    startup: new Set(),
    opening: new Set(),
  };
  return {
    name: 'opening-chunks',
    apply: 'build',
    config: () => ({
      build: {
        rolldownOptions: {
          output: {
            codeSplitting: {
              groups: [
                {
                  name: 'startup',
                  test: (id: string) => groups.startup.has(id),
                  priority: 2,
                },
                {
                  name: 'opening',
                  test: (id: string) => groups.opening.has(id),
                  priority: 1,
                },
              ],
            },
          },
        },
      },
    }),
    buildEnd() {
      const ids = [...this.getModuleIds()];
      const find = (suffix: string) =>
        ids.find((candidate) => candidate.endsWith(suffix));
      const startup = find(args.startup);
      const opening = find(args.opening);
      if (startup === undefined || opening === undefined) return;
      groups = openingChunkModules({
        startup,
        opening,
        importsOf: (id) => this.getModuleInfo(id)?.importedIds ?? [],
      });
    },
  };
}
