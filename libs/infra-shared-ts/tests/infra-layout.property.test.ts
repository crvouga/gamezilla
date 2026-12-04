import { describe, expect, test } from 'bun:test';
import type {
  Layout,
  LayoutEdge,
  LayoutNode,
  Placed,
} from '@libs/infra-shared-ts/infra-layout';
import { layoutLayered } from '@libs/infra-shared-ts/infra-layout';
import { assertProperty } from '@pkgs/property-shared-ts/assert-property';
import fc from 'fast-check';

const OPTIONS = { gapX: 40, gapY: 12, pad: 10 };

type Graph = {
  readonly nodes: readonly LayoutNode[];
  readonly edges: readonly LayoutEdge[];
};

const graph = fc.integer({ min: 1, max: 12 }).chain((n) =>
  fc.record({
    nodes: fc.constant(
      Array.from(
        { length: n },
        (_, i): LayoutNode => ({
          id: `n${i}`,
          width: 100 + (i % 3) * 20,
          height: 40,
        })
      )
    ),
    edges: fc.array(
      fc.record({
        from: fc.integer({ min: 0, max: n }).map((i) => `n${i}`),
        to: fc.integer({ min: 0, max: n }).map((i) => `n${i}`),
      }),
      { maxLength: 30 }
    ),
  })
);

const idOf = (node: { readonly id: string }): string => node.id;

const edgeKey = (edge: LayoutEdge): string => `${edge.from}>${edge.to}`;

function insideCanvas(node: Placed, layout: Layout): void {
  expect(node.x).toBeGreaterThanOrEqual(0);
  expect(node.y).toBeGreaterThanOrEqual(0);
  expect(node.x + node.width).toBeLessThanOrEqual(layout.width);
  expect(node.y + node.height).toBeLessThanOrEqual(layout.height);
}

function apart(a: Placed, b: Placed): boolean {
  return (
    a.x + a.width <= b.x ||
    b.x + b.width <= a.x ||
    a.y + a.height <= b.y ||
    b.y + b.height <= a.y
  );
}

function everyNodeOnceInsideWithoutOverlap({ nodes, edges }: Graph): void {
  const layout = layoutLayered(nodes, edges, OPTIONS);
  expect(layout.nodes.map(idOf).sort()).toEqual(nodes.map(idOf).sort());
  for (const a of layout.nodes) {
    insideCanvas(a, layout);
    for (const b of layout.nodes) {
      if (a.id === b.id) continue;
      expect(apart(a, b)).toBe(true);
    }
  }
}

function distinctValidEdges(
  nodes: readonly LayoutNode[],
  edges: readonly LayoutEdge[]
): Set<string> {
  const ids = new Set(nodes.map(idOf));
  return new Set(
    edges
      .filter((e) => ids.has(e.from) && ids.has(e.to) && e.from !== e.to)
      .map(edgeKey)
  );
}

function routesEachDistinctValidEdgeOnce({ nodes, edges }: Graph): void {
  const layout = layoutLayered(nodes, edges, OPTIONS);
  expect(new Set(layout.routes.map(edgeKey))).toEqual(
    distinctValidEdges(nodes, edges)
  );
}

describe('layered layout', () => {
  test('places every node exactly once, inside the canvas, without overlap', () => {
    assertProperty(
      'places every node once, inside the canvas, without overlap',
      fc.property(graph, everyNodeOnceInsideWithoutOverlap)
    );
  });

  test('routes each distinct valid edge once and ignores loops and strays', () => {
    assertProperty(
      'routes each distinct valid edge once',
      fc.property(graph, routesEachDistinctValidEdgeOnce)
    );
  });

  test('an acyclic chain flows left to right', () => {
    const nodes = ['a', 'b', 'c'].map((id) => ({ id, width: 100, height: 40 }));
    const layout = layoutLayered(
      nodes,
      [
        { from: 'a', to: 'b' },
        { from: 'b', to: 'c' },
      ],
      OPTIONS
    );
    const x = (id: string) => layout.nodes.find((n) => n.id === id)?.x ?? -1;
    expect(x('a')).toBeLessThan(x('b'));
    expect(x('b')).toBeLessThan(x('c'));
  });
});
