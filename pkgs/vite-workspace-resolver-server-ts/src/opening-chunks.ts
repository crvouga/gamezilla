import type { Plugin } from 'vite';
import { walkDepthFirst } from './depth-first.ts';

type ModuleSets = {
  readonly startup: Set<string>;
  readonly opening: Set<string>;
  readonly shared: Set<string>;
};

type ChunkRoots = {
  readonly startup: string;
  readonly opening: string;
  readonly shared?: readonly string[];
};

function emptyModuleSets(): ModuleSets {
  return {
    startup: new Set(),
    opening: new Set(),
    shared: new Set(),
  };
}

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
  readonly shared?: readonly string[];
  readonly importsOf: (id: string) => readonly string[];
}): ModuleSets {
  const startup = staticModuleClosure([args.startup], args.importsOf);
  const opening = staticModuleClosure([args.opening], args.importsOf);
  const shared = staticModuleClosure(args.shared ?? [], args.importsOf);
  for (const id of startup) {
    opening.delete(id);
    shared.delete(id);
  }
  for (const id of [...shared]) {
    if (!opening.delete(id)) shared.delete(id);
  }
  startup.delete(args.startup);
  opening.delete(args.opening);
  for (const id of args.shared ?? []) shared.delete(id);
  return { startup, opening, shared };
}

function bucketTest(read: () => ModuleSets, bucket: keyof ModuleSets) {
  return (id: string) => read()[bucket].has(id);
}

function localSpaceGroup(read: () => ModuleSets) {
  return {
    name: 'local-space',
    test: bucketTest(read, 'shared'),
    priority: 3,
  };
}

function startupOpeningGroups(read: () => ModuleSets) {
  return [
    {
      name: 'startup',
      test: bucketTest(read, 'startup'),
      priority: 2,
    },
    {
      name: 'opening',
      test: bucketTest(read, 'opening'),
      priority: 1,
    },
  ];
}

function recordedGroups(
  ids: readonly string[],
  importsOf: (id: string) => readonly string[],
  args: ChunkRoots
): ModuleSets | undefined {
  const find = (suffix: string) =>
    ids.find((candidate) => candidate.endsWith(suffix));
  const startup = find(args.startup);
  const opening = find(args.opening);
  if (startup === undefined || opening === undefined) return undefined;
  const shared: string[] = [];
  for (const suffix of args.shared ?? []) {
    const id = find(suffix);
    if (id !== undefined) shared.push(id);
  }
  return openingChunkModules({ startup, opening, shared, importsOf });
}

export function openingChunks(args: ChunkRoots): Plugin {
  let groups = emptyModuleSets();
  const read = () => groups;
  const split =
    args.shared === undefined
      ? startupOpeningGroups(read)
      : [localSpaceGroup(read), ...startupOpeningGroups(read)];
  return {
    name: 'opening-chunks',
    apply: 'build',
    config: () => ({
      build: {
        rolldownOptions: {
          output: {
            codeSplitting: {
              groups: split,
            },
          },
        },
      },
    }),
    buildEnd() {
      const next = recordedGroups(
        [...this.getModuleIds()],
        (id) => this.getModuleInfo(id)?.importedIds ?? [],
        args
      );
      if (next !== undefined) groups = next;
    },
  };
}
