import { foldTree } from './tree-walk';
import {
  applyWindowLayoutCommand,
  createWindowLayout,
  type WindowGroup,
  type WindowLayout,
  type WindowLayoutSpec,
  type WindowNode,
  type WindowSplit,
  windowById,
  windowChildren,
} from './window-layout';

type PackedWindow = { readonly t: readonly string[]; readonly a?: number };
type PackedSplit = {
  readonly d: 'r' | 'c';
  readonly c: readonly PackedNode[];
  readonly s?: readonly number[];
};
type PackedNode = PackedWindow | PackedSplit;

const MAX_DEPTH = 32;

function weight(size: number): number {
  return Math.max(0.0001, Math.round(size * 10_000) / 10_000);
}

function packWindow(node: WindowGroup): PackedWindow {
  const active = node.tabs.indexOf(node.active);
  return active > 0 ? { t: node.tabs, a: active } : { t: node.tabs };
}

function packSplit(
  node: WindowSplit,
  children: readonly PackedNode[]
): PackedSplit {
  const sizes = node.sizes.map(weight);
  const even = sizes.every((size) => size === sizes[0]);
  return {
    d: node.direction === 'row' ? 'r' : 'c',
    c: children,
    ...(even ? {} : { s: sizes }),
  };
}

function pack(root: WindowNode): PackedNode {
  return foldTree(root, windowChildren, (node, _index, children) =>
    node.type === 'window' ? packWindow(node) : packSplit(node, children)
  );
}

export function serializeWindowLayout(layout: WindowLayout): string {
  const focused = windowById(layout, layout.focused);
  return JSON.stringify({
    r: layout.root === null ? null : pack(layout.root),
    ...(focused === null ? {} : { f: focused.active }),
    ...(layout.maximized === null ? {} : { m: true }),
  });
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function record(value: unknown): Readonly<Record<string, unknown>> | null {
  return isRecord(value) ? value : null;
}

function strings(value: unknown): readonly string[] | null {
  return Array.isArray(value) &&
    value.every((item): item is string => typeof item === 'string')
    ? value
    : null;
}

type Unpacked = {
  readonly spec: WindowLayoutSpec;
  readonly active: readonly string[];
};

type RawEntry = { readonly value: unknown; readonly depth: number };

function unpackChildren(entry: RawEntry): readonly RawEntry[] {
  const node = record(entry.value);
  if (node === null || entry.depth > MAX_DEPTH) return [];
  const children = node['c'];
  if (!Array.isArray(children)) return [];
  return children.map((value: unknown) => ({ value, depth: entry.depth + 1 }));
}

function unpackSplit(
  node: Readonly<Record<string, unknown>>,
  parts: readonly (Unpacked | null)[]
): Unpacked | null {
  const direction = node['d'];
  const children = node['c'];
  if ((direction !== 'r' && direction !== 'c') || !Array.isArray(children))
    return null;
  const kept = parts.flatMap((part) => (part === null ? [] : [part]));
  if (kept.length !== parts.length) return null;
  const sizes = Array.isArray(node['s']) ? node['s'] : [];
  return {
    spec: {
      direction: direction === 'r' ? 'row' : 'column',
      children: kept.map((part) => part.spec),
      sizes: kept.map((_, index) => {
        const size: unknown = sizes[index];
        return typeof size === 'number' ? size : 1;
      }),
    },
    active: kept.flatMap((part) => part.active),
  };
}

function unpackLeaf(
  node: Readonly<Record<string, unknown>>,
  tabs: readonly string[]
): Unpacked {
  const at = node['a'];
  const active = typeof at === 'number' ? tabs[at] : undefined;
  return { spec: tabs, active: active === undefined ? [] : [active] };
}

function unpackEntry(
  entry: RawEntry,
  parts: readonly (Unpacked | null)[]
): Unpacked | null {
  const node = record(entry.value);
  if (node === null || entry.depth > MAX_DEPTH) return null;
  const tabs = strings(node['t']);
  if (tabs === null) return unpackSplit(node, parts);
  return unpackLeaf(node, tabs);
}

export function parseWindowLayout(text: string): WindowLayout | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  const top = record(parsed);
  if (top === null) return null;
  if (top['r'] === null) return createWindowLayout([]);
  const root = foldTree<RawEntry, Unpacked | null>(
    { value: top['r'], depth: 0 },
    unpackChildren,
    (entry, _index, parts) => unpackEntry(entry, parts)
  );
  if (root === null) return null;
  const focused = top['f'];
  const shown = [
    ...root.active,
    ...(typeof focused === 'string' ? [focused] : []),
  ];
  const layout = shown.reduce<WindowLayout>(
    (next, panel) => applyWindowLayoutCommand(next, { type: 'select', panel }),
    createWindowLayout(root.spec)
  );
  return top['m'] === true && layout.focused !== null
    ? applyWindowLayoutCommand(layout, {
        type: 'maximize',
        window: layout.focused,
      })
    : layout;
}
