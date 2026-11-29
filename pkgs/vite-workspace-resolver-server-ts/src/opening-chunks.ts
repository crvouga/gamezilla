import type { Plugin } from 'vite';

/** Every module `roots` reach through static imports, roots included. */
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

/**
 * The modules of each chunk group: the startup script's static graph, and
 * the opening's static graph without it. The entry modules themselves keep
 * their own entry chunks.
 */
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

/**
 * Bundles what the page loads before it is usable into two chunks instead
 * of the many small shared chunks automatic splitting leaves behind once
 * the rest of the app is deferred: the startup script's graph (`startup`,
 * so its error boundary never waits on the app's code) and the opening's
 * static graph (`opening`, a dynamic entry). Deferred modules keep their
 * own chunks and import these.
 */
export function openingChunks(args: {
  /** Source path suffix of the page's script, e.g. `/src/root.ts`. */
  readonly startup: string;
  /** Source path suffix of the dynamically imported opening, e.g. `/src/main.tsx`. */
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
      // A build of another entry (a test's isolated bundle) is left to
      // automatic splitting.
      if (startup === undefined || opening === undefined) return;
      groups = openingChunkModules({
        startup,
        opening,
        importsOf: (id) => this.getModuleInfo(id)?.importedIds ?? [],
      });
    },
  };
}
