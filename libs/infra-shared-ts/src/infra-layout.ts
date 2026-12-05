import { present } from '@pkgs/assert-root-shared-ts/present';

export type LayoutNode = {
  readonly id: string;
  readonly width: number;
  readonly height: number;
};

export type LayoutEdge = { readonly from: string; readonly to: string };

export type Placed = LayoutNode & {
  readonly x: number;
  readonly y: number;
  readonly layer: number;
};

export type Route = {
  readonly from: string;
  readonly to: string;
  readonly path: string;
  readonly back: boolean;
};

export type Layout = {
  readonly nodes: readonly Placed[];
  readonly routes: readonly Route[];
  readonly width: number;
  readonly height: number;
};

export type LayoutOptions = {
  readonly gapX: number;
  readonly gapY: number;
  readonly pad: number;
};

function cleanEdges(
  nodes: readonly LayoutNode[],
  edges: readonly LayoutEdge[]
): LayoutEdge[] {
  const ids = new Set(nodes.map((n) => n.id));
  const seen = new Set<string>();
  const out: LayoutEdge[] = [];
  for (const edge of edges) {
    const key = `${edge.from}\u0000${edge.to}`;
    if (!ids.has(edge.from) || !ids.has(edge.to) || edge.from === edge.to) {
      continue;
    }
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(edge);
  }
  return out;
}

type OpenNode = {
  readonly id: string;
  readonly edges: readonly LayoutEdge[];
  next: number;
};

type Traversal = {
  readonly out: ReadonlyMap<string, readonly LayoutEdge[]>;
  readonly state: Map<string, 'open' | 'done'>;
  readonly back: Set<LayoutEdge>;
  readonly stepBudget: number;
};

function openNode(id: string, traversal: Traversal): OpenNode {
  traversal.state.set(id, 'open');
  return { id, edges: traversal.out.get(id) ?? [], next: 0 };
}

function depthFirstFrom(root: string, traversal: Traversal): void {
  const { state, back, stepBudget } = traversal;
  const stack: OpenNode[] = [openNode(root, traversal)];
  for (let step = 0; step < stepBudget && stack.length > 0; step++) {
    const frame = present(stack.at(-1), 'the open depth-first frame');
    const edge = frame.edges[frame.next];
    if (edge === undefined) {
      state.set(frame.id, 'done');
      stack.pop();
      continue;
    }
    frame.next += 1;
    const next = state.get(edge.to);
    if (next === 'open') back.add(edge);
    else if (next === undefined) stack.push(openNode(edge.to, traversal));
  }
}

function breakCycles(
  nodes: readonly LayoutNode[],
  edges: readonly LayoutEdge[]
): { forward: LayoutEdge[]; back: LayoutEdge[] } {
  const out = new Map<string, LayoutEdge[]>();
  for (const edge of edges) {
    out.set(edge.from, [...(out.get(edge.from) ?? []), edge]);
  }
  const traversal: Traversal = {
    out,
    state: new Map(),
    back: new Set(),
    stepBudget: nodes.length + edges.length,
  };
  for (const node of nodes) {
    if (!traversal.state.has(node.id)) depthFirstFrom(node.id, traversal);
  }
  const { back } = traversal;
  return {
    forward: edges.filter((e) => !back.has(e)),
    back: edges.filter((e) => back.has(e)),
  };
}

function assignLayers(
  nodes: readonly LayoutNode[],
  forward: readonly LayoutEdge[]
): Map<string, number> {
  const layer = new Map<string, number>(nodes.map((n) => [n.id, 0]));
  for (let pass = 0; pass < nodes.length; pass += 1) {
    let changed = false;
    for (const edge of forward) {
      const next = (layer.get(edge.from) ?? 0) + 1;
      if (next > (layer.get(edge.to) ?? 0)) {
        layer.set(edge.to, next);
        changed = true;
      }
    }
    if (!changed) break;
  }
  return layer;
}

function barycenter(
  id: string,
  neighbours: ReadonlyMap<string, readonly string[]>,
  position: ReadonlyMap<string, number>
): number | null {
  const around = neighbours.get(id) ?? [];
  if (around.length === 0) return null;
  const total = around.reduce((sum, n) => sum + (position.get(n) ?? 0), 0);
  return total / around.length;
}

function orderLayers(layers: string[][], forward: readonly LayoutEdge[]): void {
  const preds = new Map<string, string[]>();
  const succs = new Map<string, string[]>();
  for (const e of forward) {
    preds.set(e.to, [...(preds.get(e.to) ?? []), e.from]);
    succs.set(e.from, [...(succs.get(e.from) ?? []), e.to]);
  }
  const positions = (): Map<string, number> => {
    const map = new Map<string, number>();
    for (const column of layers) {
      column.forEach((id, index) => map.set(id, index));
    }
    return map;
  };
  for (let sweep = 0; sweep < 6; sweep += 1) {
    const down = sweep % 2 === 0;
    const order = down ? layers : [...layers].reverse();
    for (const column of order) {
      const position = positions();
      const keyed = column.map((id, index) => ({
        id,
        key: barycenter(id, down ? preds : succs, position) ?? index,
      }));
      keyed.sort((a, b) => a.key - b.key);
      column.splice(0, column.length, ...keyed.map((k) => k.id));
    }
  }
}

function curve(points: readonly { x: number; y: number }[]): string {
  const [first, ...rest] = points;
  if (first === undefined) return '';
  let d = `M${first.x},${first.y}`;
  let prev = first;
  for (const p of rest) {
    const dx = Math.max(24, (p.x - prev.x) / 2);
    d += ` C${prev.x + dx},${prev.y} ${p.x - dx},${p.y} ${p.x},${p.y}`;
    prev = p;
  }
  return d;
}

function backPath(from: Placed, to: Placed): string {
  const lift = Math.max(from.height, to.height) / 2 + 22;
  const top = Math.min(from.y, to.y) - lift;
  const x1 = from.x + from.width / 2;
  const x2 = to.x + to.width / 2;
  return `M${x1},${from.y} C${x1},${top} ${x2},${top} ${x2},${to.y}`;
}

const DUMMY_HEIGHT = 10;

function hopsOf(path: readonly string[]): LayoutEdge[] {
  return path
    .slice(1)
    .map((to, index) => ({ from: present(path[index], 'a path node'), to }));
}

type Chains = {
  readonly nodes: LayoutNode[];
  readonly edges: LayoutEdge[];
  readonly via: Map<string, string[]>;
  readonly layers: Map<string, number>;
};

function chainLongEdges(
  forward: readonly LayoutEdge[],
  layerOf: ReadonlyMap<string, number>
): Chains {
  const nodes: LayoutNode[] = [];
  const edges: LayoutEdge[] = [];
  const via = new Map<string, string[]>();
  const layers = new Map<string, number>();
  for (const edge of forward) {
    const a = layerOf.get(edge.from) ?? 0;
    const b = layerOf.get(edge.to) ?? 0;
    const ids: string[] = [];
    for (let layer = a + 1; layer < b; layer += 1) {
      const id = `\u0000dummy:${edge.from}>${edge.to}:${layer}`;
      ids.push(id);
      layers.set(id, layer);
      nodes.push({ id, width: 0, height: DUMMY_HEIGHT });
    }
    edges.push(...hopsOf([edge.from, ...ids, edge.to]));
    via.set(`${edge.from}\u0000${edge.to}`, ids);
  }
  return { nodes, edges, via, layers };
}

function orderedColumns(
  all: readonly LayoutNode[],
  layerOf: ReadonlyMap<string, number>,
  chainEdges: readonly LayoutEdge[]
): string[][] {
  const depth = Math.max(...layerOf.values()) + 1;
  const layers: string[][] = Array.from({ length: depth }, () => []);
  for (const node of all) layers[layerOf.get(node.id) ?? 0]?.push(node.id);
  orderLayers(layers, chainEdges);
  return layers;
}

function columnHeights(
  layers: readonly (readonly string[])[],
  byId: ReadonlyMap<string, LayoutNode>,
  gapY: number
): number[] {
  return layers.map((column) =>
    column.reduce(
      (sum, id, i) => sum + (byId.get(id)?.height ?? 0) + (i > 0 ? gapY : 0),
      0
    )
  );
}

type Placement = {
  readonly placed: Map<string, Placed>;
  readonly extent: number;
};

type Origin = {
  readonly x: number;
  readonly y: number;
  readonly colWidth: number;
};

type Placing = {
  readonly byId: ReadonlyMap<string, LayoutNode>;
  readonly placed: Map<string, Placed>;
  readonly gapY: number;
};

function placeColumn(
  column: readonly string[],
  layer: number,
  origin: Origin,
  placing: Placing
): void {
  let y = origin.y;
  for (const id of column) {
    const node = present(placing.byId.get(id), `the layout node ${id}`);
    const cx = node.width === 0 ? origin.x + origin.colWidth / 2 : origin.x;
    placing.placed.set(id, { ...node, x: cx, y, layer });
    y += node.height + placing.gapY;
  }
}

type Sizing = {
  readonly heights: readonly number[];
  readonly innerHeight: number;
  readonly top: number;
};

function placeNodes(
  layers: readonly (readonly string[])[],
  byId: ReadonlyMap<string, LayoutNode>,
  sizing: Sizing,
  options: LayoutOptions
): Placement {
  const placed = new Map<string, Placed>();
  let x = options.pad;
  layers.forEach((column, layer) => {
    const colWidth = Math.max(
      ...column.map((id) => byId.get(id)?.width ?? 0),
      0
    );
    const y =
      options.pad +
      sizing.top +
      (sizing.innerHeight - (sizing.heights[layer] ?? 0)) / 2;
    placeColumn(
      column,
      layer,
      { x, y, colWidth },
      {
        byId,
        placed,
        gapY: options.gapY,
      }
    );
    x += colWidth + options.gapX;
  });
  return { placed, extent: x };
}

function routeOf(
  edge: LayoutEdge,
  isBack: boolean,
  placed: ReadonlyMap<string, Placed>,
  via: ReadonlyMap<string, readonly string[]>
): Route {
  const from = present(placed.get(edge.from), `the node ${edge.from}`);
  const to = present(placed.get(edge.to), `the node ${edge.to}`);
  if (isBack) {
    return {
      from: edge.from,
      to: edge.to,
      back: true,
      path: backPath(from, to),
    };
  }
  const middle = (via.get(`${edge.from}\u0000${edge.to}`) ?? []).map((id) => {
    const dummy = present(placed.get(id), `the chain node ${id}`);
    return { x: dummy.x, y: dummy.y + dummy.height / 2 };
  });
  const points = [
    { x: from.x + from.width, y: from.y + from.height / 2 },
    ...middle,
    { x: to.x, y: to.y + to.height / 2 },
  ];
  return { from: edge.from, to: edge.to, back: false, path: curve(points) };
}

function routesOf(
  forward: readonly LayoutEdge[],
  back: readonly LayoutEdge[],
  placed: ReadonlyMap<string, Placed>,
  via: ReadonlyMap<string, readonly string[]>
): Route[] {
  return [
    ...forward.map((edge) => routeOf(edge, false, placed, via)),
    ...back.map((edge) => routeOf(edge, true, placed, via)),
  ];
}

export function layoutLayered(
  inputNodes: readonly LayoutNode[],
  inputEdges: readonly LayoutEdge[],
  options: LayoutOptions
): Layout {
  if (inputNodes.length === 0) {
    return { nodes: [], routes: [], width: 0, height: 0 };
  }
  const edges = cleanEdges(inputNodes, inputEdges);
  const { forward, back } = breakCycles(inputNodes, edges);
  const layerOf = assignLayers(inputNodes, forward);
  const chains = chainLongEdges(forward, layerOf);
  const all = [...inputNodes, ...chains.nodes];
  for (const [id, layer] of chains.layers) layerOf.set(id, layer);
  const layers = orderedColumns(all, layerOf, chains.edges);
  const byId = new Map(all.map((n) => [n.id, n]));
  const heights = columnHeights(layers, byId, options.gapY);
  const innerHeight = Math.max(...heights);
  const top = back.length > 0 ? 40 : 0;
  const { placed, extent } = placeNodes(
    layers,
    byId,
    { heights, innerHeight, top },
    options
  );
  return {
    nodes: [...placed.values()].filter((n) => n.width > 0),
    routes: routesOf(forward, back, placed, chains.via),
    width: extent - options.gapX + options.pad,
    height: innerHeight + options.pad * 2 + top,
  };
}
