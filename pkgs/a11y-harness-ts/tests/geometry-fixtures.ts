import type {
  GeometryNode,
  GeometryRect,
  GeometrySnapshot,
} from '@pkgs/a11y-shared-ts/geometry-snapshot';

export const PHONE = { width: 390, height: 844 } as const;

export function rect(
  x: number,
  y: number,
  width: number,
  height: number
): GeometryRect {
  return { x, y, width, height };
}

export function node(
  id: number,
  overrides: Partial<GeometryNode> = {}
): GeometryNode {
  const box = overrides.rect ?? rect(0, 0, 120, 48);
  return {
    id,
    parent: null,
    block: null,
    label: `node-${id}`,
    kind: 'control',
    rect: box,
    padding: box,
    scrollWidth: box.width,
    scrollHeight: box.height,
    overflowX: 'visible',
    overflowY: 'visible',
    textClip: 'none',
    fixed: false,
    inline: false,
    disabled: false,
    pressable: true,
    pannable: false,
    viewControl: false,
    layers: [],
    modal: false,
    waiting: false,
    shown: true,
    ...overrides,
  };
}

export function snapshot(
  nodes: readonly GeometryNode[],
  page: Partial<GeometrySnapshot['page']> = {}
): GeometrySnapshot {
  return {
    viewport: PHONE,
    page: {
      overflowX: 'visible',
      overflowY: 'visible',
      scrollWidth: PHONE.width,
      scrollHeight: PHONE.height,
      ...page,
    },
    nodes,
  };
}

export function clipper(
  id: number,
  box: GeometryRect,
  overrides: Partial<GeometryNode> = {}
): GeometryNode {
  return node(id, {
    kind: 'other',
    rect: box,
    padding: box,
    overflowX: 'hidden',
    overflowY: 'hidden',
    ...overrides,
  });
}
