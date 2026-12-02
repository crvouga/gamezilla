import type { Loc, QuintEx } from '@informalsystems/quint';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  collectTree,
  isRecordFieldOf,
  unshadowedChildren,
} from './expression-tree';

export type SourceEdit = {
  readonly start: number;
  readonly end: number;
  readonly text: string;
};

export function cacheRecordFields(input: {
  readonly body: QuintEx;
  readonly parameter: string;
  readonly source: string;
  readonly sourceMap: ReadonlyMap<bigint, Loc>;
  readonly qualifier: 'pure val' | 'val';
  readonly freshName: () => string;
  readonly edits: SourceEdit[];
}): readonly string[] {
  const grouped = new Map<string, QuintEx[]>();
  for (const expression of recordFields(input.body, input.parameter)) {
    if (expression.kind !== 'app' || expression.args[1]?.kind !== 'str')
      continue;
    const field = expression.args[1].value;
    const group = grouped.get(field) ?? [];
    group.push(expression);
    grouped.set(field, group);
  }
  const bindings: string[] = [];
  for (const expressions of grouped.values()) {
    if (expressions.length < 2) continue;
    const locations = expressions.map((expression) =>
      input.sourceMap.get(expression.id)
    );
    if (locations.some((location) => location?.end === undefined)) continue;
    const first = present(locations[0], 'locations[0]');
    const name = input.freshName();
    const field = input.source.slice(
      first.start.index,
      present(first.end, 'first.end').index + 1
    );
    bindings.push(`${input.qualifier} ${name} = ${field};`);
    for (const location of locations)
      input.edits.push({
        start: present(location, 'location').start.index,
        end:
          present(present(location, 'location').end, 'location!.end').index + 1,
        text: name,
      });
  }
  return bindings;
}

function recordFields(expression: QuintEx, name: string): readonly QuintEx[] {
  return collectTree(
    expression,
    (node) =>
      node.kind === 'app' && node.opcode === 'prime'
        ? []
        : unshadowedChildren(node, name),
    (node) => (isRecordFieldOf(node, name) ? node : undefined)
  );
}
