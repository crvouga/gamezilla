import type { Plugin } from 'vite';
import { walkDepthFirst } from './depth-first.ts';

type ModuleGraph = {
  readonly nodes: readonly string[];
  readonly forward: ReadonlyMap<string, readonly string[]>;
  readonly reverse: ReadonlyMap<string, readonly string[]>;
  readonly edgeCount: number;
};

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
  const opening = staticModuleClosure([args.opening], args.importsOf);
  for (const id of startup) opening.delete(id);
  startup.delete(args.startup);
  opening.delete(args.opening);
  return { startup, opening };
}

function buildModuleGraph(
  modules: ReadonlySet<string>,
  importsOf: (id: string) => readonly string[]
): ModuleGraph {
  const nodes = [...modules].sort();
  const forward = new Map<string, readonly string[]>();
  const reverse = new Map<string, string[]>(nodes.map((id) => [id, []]));
  let edgeCount = 0;
  for (const node of nodes) {
    const deps = [
      ...new Set(
        importsOf(node).filter((dep) => dep !== node && modules.has(dep))
      ),
    ].sort();
    forward.set(node, deps);
    edgeCount += deps.length;
    for (const dep of deps) reverse.get(dep)?.push(node);
  }
  return { nodes, forward, reverse, edgeCount };
}

function postorderNodes(graph: ModuleGraph): readonly string[] {
  const visited = new Set<string>();
  const finishOrder: string[] = [];
  const maxSteps = 2 * graph.nodes.length + graph.edgeCount + 1;
  for (const start of graph.nodes) {
    if (visited.has(start)) continue;
    visited.add(start);
    const stack: { readonly node: string; nextIndex: number }[] = [
      { node: start, nextIndex: 0 },
    ];
    for (let step = 0; step < maxSteps && stack.length > 0; step += 1) {
      const top = stack[stack.length - 1];
      if (top === undefined) break;
      const deps = graph.forward.get(top.node) ?? [];
      if (top.nextIndex >= deps.length) {
        stack.pop();
        finishOrder.push(top.node);
        continue;
      }
      const next = deps[top.nextIndex];
      top.nextIndex += 1;
      if (next !== undefined && !visited.has(next)) {
        visited.add(next);
        stack.push({ node: next, nextIndex: 0 });
      }
    }
  }
  return finishOrder;
}

function dependenciesFirstComponents(
  graph: ModuleGraph
): readonly (readonly string[])[] {
  const finishOrder = postorderNodes(graph);
  const assigned = new Set<string>();
  const dependentsFirst: (readonly string[])[] = [];
  for (let i = finishOrder.length - 1; i >= 0; i -= 1) {
    const start = finishOrder[i];
    if (start === undefined || assigned.has(start)) continue;
    const component: string[] = [];
    walkDepthFirst([start], (node) => {
      if (assigned.has(node)) return [];
      assigned.add(node);
      component.push(node);
      return graph.reverse.get(node) ?? [];
    });
    dependentsFirst.push(component);
  }
  return dependentsFirst.reverse();
}

export function partitionOpeningModules(args: {
  readonly modules: ReadonlySet<string>;
  readonly importsOf: (id: string) => readonly string[];
  readonly sizeOf: (id: string) => number;
  readonly maxChunkSize: number;
}): ReadonlyMap<string, string> {
  const graph = buildModuleGraph(args.modules, args.importsOf);
  const components = dependenciesFirstComponents(graph);
  const buckets = new Map<string, string>();
  let bucketIndex = 0;
  let bucketSize = 0;
  for (const component of components) {
    const size = component.reduce(
      (sum, id) => sum + Math.max(0, args.sizeOf(id)),
      0
    );
    if (bucketSize > 0 && bucketSize + size > args.maxChunkSize) {
      bucketIndex += 1;
      bucketSize = 0;
    }
    const name = `opening-${String(bucketIndex)}`;
    for (const id of component) buckets.set(id, name);
    bucketSize += size;
  }
  return buckets;
}

function openingGroupConfig(args: {
  readonly maxOpeningChunkSize: number | undefined;
  readonly isOpening: (id: string) => boolean;
  readonly bucketOf: (id: string) => string;
}) {
  return args.maxOpeningChunkSize !== undefined
    ? {
        debugName: 'opening',
        name: args.bucketOf,
        test: args.isOpening,
        priority: 1,
        includeDependenciesRecursively: false,
      }
    : {
        name: 'opening',
        test: args.isOpening,
        priority: 1,
      };
}

export function openingChunks(args: {
  readonly startup: string;
  readonly opening: string;
  readonly maxOpeningChunkSize?: number;
}): Plugin {
  let groups: ReturnType<typeof openingChunkModules> = {
    startup: new Set(),
    opening: new Set(),
  };
  let openingBuckets: ReadonlyMap<string, string> = new Map();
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
                openingGroupConfig({
                  maxOpeningChunkSize: args.maxOpeningChunkSize,
                  isOpening: (id) => groups.opening.has(id),
                  bucketOf: (id) => openingBuckets.get(id) ?? 'opening',
                }),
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
      const importsOf = (id: string) =>
        this.getModuleInfo(id)?.importedIds ?? [];
      groups = openingChunkModules({ startup, opening, importsOf });
      openingBuckets =
        args.maxOpeningChunkSize !== undefined
          ? partitionOpeningModules({
              modules: groups.opening,
              importsOf,
              sizeOf: (id) => this.getModuleInfo(id)?.code?.length ?? 0,
              maxChunkSize: args.maxOpeningChunkSize,
            })
          : new Map();
    },
  };
}
