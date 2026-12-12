import type { Plugin } from 'vite';
import { walkDepthFirst } from './depth-first.ts';

export function staticModuleClosure(
  roots: readonly string[],
  importsOf: (id: string) => readonly string[]
): Set<string> {
  const closure = new Set<string>();
  walkDepthFirst([...roots].reverse(), (id) => {
    if (closure.has(id)) return [];
    closure.add(id);
    return [...importsOf(id)].reverse();
  });
  return closure;
}

export function openingChunkModules(args: {
  readonly startup: string;
  readonly opening: string;
  readonly importsOf: (id: string) => readonly string[];
}): { readonly startup: Set<string>; readonly opening: Set<string> } {
  const startup = staticModuleClosure([args.startup], args.importsOf);
  const opening = staticModuleClosure([args.opening], (id) =>
    id.endsWith('/@ui-sdk/core/dist/renderer.js') ? [] : args.importsOf(id)
  );
  for (const id of startup) opening.delete(id);
  startup.delete(args.startup);
  opening.delete(args.opening);
  return { startup, opening };
}

export type OpeningSubgroup = {
  readonly name: string;
  readonly match: (id: string) => boolean;
};

type OpeningGroupsState = ReturnType<typeof openingChunkModules>;

function openingCodeSplittingGroups(
  readGroups: () => OpeningGroupsState,
  subgroups: readonly OpeningSubgroup[]
) {
  return [
    {
      name: 'startup',
      test: (id: string) => readGroups().startup.has(id),
      priority: subgroups.length + 2,
    },
    ...subgroups.map((subgroup, index) => ({
      name: subgroup.name,
      test: (id: string) => readGroups().opening.has(id) && subgroup.match(id),
      priority: subgroups.length + 1 - index,
    })),
    {
      name: 'opening',
      test: (id: string) => readGroups().opening.has(id),
      priority: 1,
    },
  ];
}

export function openingChunks(args: {
  readonly startup: string;
  readonly opening: string;
  readonly openingGroups?: readonly OpeningSubgroup[];
}): Plugin {
  let groups: OpeningGroupsState = {
    startup: new Set(),
    opening: new Set(),
  };
  const subgroups = args.openingGroups ?? [];
  return {
    name: 'opening-chunks',
    apply: 'build',
    config: () => ({
      build: {
        rolldownOptions: {
          output: {
            codeSplitting: {
              groups: openingCodeSplittingGroups(() => groups, subgroups),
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
