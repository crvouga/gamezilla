import { present } from '@pkgs/assert-root-shared-ts/present';
import type {
  JsonPath,
  JsonValueKind,
} from '@pkgs/ui-devtools-shared-ts/json-view-logic';
import {
  classifyValue,
  entriesOf,
  formatLeafPreview,
  formatPathLabel,
  isContainer,
} from '@pkgs/ui-devtools-shared-ts/json-view-logic';
import { preorder } from '@pkgs/ui-devtools-shared-ts/tree-walk';
import type { TreeItemData } from '@ui-sdk/solid/tree';

export type JsonNodeRow = {
  readonly kind: 'node';
  readonly key: string;
  readonly treeValue: string;
  readonly label: string;
  readonly nodeKey: string | number | null;
  readonly content: unknown;
  readonly valueKind: JsonValueKind;
  readonly depth: number;
};

export type JsonCloseRow = {
  readonly kind: 'close';
  readonly key: string;
  readonly depth: number;
  readonly valueKind: JsonValueKind;
};

export type JsonFlatRow = JsonNodeRow | JsonCloseRow;

export type JsonFlatTree = {
  readonly items: TreeItemData[];
  readonly rows: JsonFlatRow[];
};

type Visit = {
  readonly path: JsonPath;
  readonly nodeKey: string | number | null;
  readonly content: unknown;
  readonly depth: number;
  readonly parentValue: string | null;
  readonly closing: boolean;
};

export function treeItemValue(path: JsonPath): string {
  return encodeURI(formatPathLabel(path));
}

function nodeLabel(
  path: JsonPath,
  valueKind: JsonValueKind,
  content: unknown
): string {
  return isContainer(valueKind)
    ? formatPathLabel(path)
    : `${formatPathLabel(path)} = ${formatLeafPreview(content, valueKind)}`;
}

function rootVisit(value: unknown): Visit {
  return {
    path: [],
    nodeKey: null,
    content: value,
    depth: 0,
    parentValue: null,
    closing: false,
  };
}

function childVisits(visit: Visit, expanded: ReadonlySet<string>): Visit[] {
  if (visit.closing) return [];
  const valueKind = classifyValue(visit.content);
  const treeValue = treeItemValue(visit.path);
  if (!isContainer(valueKind) || !expanded.has(treeValue)) return [];
  const children = entriesOf(visit.content, valueKind).map(
    ([key, content]): Visit => ({
      path: [...visit.path, key],
      nodeKey: key,
      content,
      depth: visit.depth + 1,
      parentValue: treeValue,
      closing: false,
    })
  );
  return [...children, { ...visit, depth: visit.depth + 1, closing: true }];
}

function attachItem(
  item: TreeItemData,
  visit: Visit,
  roots: TreeItemData[],
  itemsByValue: ReadonlyMap<string, TreeItemData>
): void {
  if (visit.parentValue === null) {
    roots.push(item);
    return;
  }
  const parent = present(
    itemsByValue.get(visit.parentValue),
    'json tree parent item'
  );
  present(parent.children, 'json tree parent children').push(item);
}

function nodeRow(visit: Visit): JsonNodeRow {
  const valueKind = classifyValue(visit.content);
  const treeValue = treeItemValue(visit.path);
  return {
    kind: 'node',
    key: treeValue,
    treeValue,
    label: nodeLabel(visit.path, valueKind, visit.content),
    nodeKey: visit.nodeKey,
    content: visit.content,
    valueKind,
    depth: visit.depth,
  };
}

function treeItemData(row: JsonNodeRow): TreeItemData {
  return isContainer(row.valueKind)
    ? { value: row.treeValue, label: row.label, children: [] }
    : { value: row.treeValue, label: row.label };
}

function closeRow(visit: Visit): JsonCloseRow {
  return {
    kind: 'close',
    key: `${treeItemValue(visit.path)}#close`,
    depth: visit.depth,
    valueKind: classifyValue(visit.content),
  };
}

export function buildJsonFlatTree(
  value: unknown,
  expandedValues: readonly string[]
): JsonFlatTree {
  const expanded = new Set(expandedValues);
  const visits = preorder([rootVisit(value)], (visit) =>
    childVisits(visit, expanded)
  );
  const roots: TreeItemData[] = [];
  const itemsByValue = new Map<string, TreeItemData>();
  const rows: JsonFlatRow[] = [];
  for (const visit of visits) {
    if (visit.closing) {
      rows.push(closeRow(visit));
      continue;
    }
    const row = nodeRow(visit);
    const item = treeItemData(row);
    attachItem(item, visit, roots, itemsByValue);
    itemsByValue.set(row.treeValue, item);
    rows.push(row);
  }
  return { items: roots, rows };
}
