import {
  type Loc,
  newIdGenerator,
  parsePhase1fromText,
  type QuintEx,
  type QuintLambda,
  type QuintLambdaParameter,
  type QuintOpDef,
} from '@informalsystems/quint';
import { cacheRecordFields, type SourceEdit } from './cache-record-fields';
import { cacheStateFields } from './cache-state-fields';
import {
  collectTree,
  expressionChildren,
  isRecordFieldOf,
  unshadowedChildren,
  walkTree,
} from './expression-tree';
import { reserveFreshName } from './fresh-name';

export function cacheValueParameters(source: string): string {
  const ids = newIdGenerator();
  const parsed = parsePhase1fromText(ids, source, 'cached-input');
  if (parsed.errors.length > 0)
    throw new Error('Cannot cache parameters of an invalid Quint module.');
  const names = new Set(source.match(/[a-zA-Z_][a-zA-Z0-9_]*/g));
  const edits: SourceEdit[] = [];
  for (const module of parsed.modules) {
    const variables = module.declarations.filter(
      (declaration) => declaration.kind === 'var'
    );
    const lastVariable = variables.at(-1);
    const insertion =
      lastVariable === undefined
        ? undefined
        : parsed.sourceMap.get(lastVariable.id)?.end?.index;
    if (insertion !== undefined)
      cacheStateFields({
        definitions: module.declarations.filter(
          (declaration): declaration is QuintOpDef => declaration.kind === 'def'
        ),
        insertion: insertion + 1,
        variables: variables.map((variable) => variable.name),
        source,
        sourceMap: parsed.sourceMap,
        edits,
        freshName: () =>
          reserveFreshName(names, () => `cached_state_${ids.nextId()}`),
      });
    for (const declaration of module.declarations) {
      if (declaration.kind === 'def') {
        cacheDefinition(declaration, {
          ids,
          names,
          source,
          sourceMap: parsed.sourceMap,
          edits,
        });
      }
    }
  }
  for (const edit of edits.sort((a, b) => b.start - a.start)) {
    source = source.slice(0, edit.start) + edit.text + source.slice(edit.end);
  }
  return source;
}

type CacheInput = {
  readonly ids: ReturnType<typeof newIdGenerator>;
  readonly names: Set<string>;
  readonly source: string;
  readonly sourceMap: ReturnType<typeof parsePhase1fromText>['sourceMap'];
  readonly edits: SourceEdit[];
};

function cacheDefinition(definition: QuintOpDef, args: CacheInput): void {
  if (definition.expr.kind !== 'lambda') return;
  const lambda = definition.expr;
  const body = args.sourceMap.get(lambda.expr.id);
  if (body?.end === undefined) return;
  const bindings = lambda.params.flatMap((parameter) =>
    cacheParameter(definition, lambda, parameter, args)
  );
  if (bindings.length === 0) return;
  args.edits.push({
    start: body.start.index,
    end: body.start.index,
    text: `{ ${bindings.join(' ')} `,
  });
  args.edits.push({
    start: body.end.index + 1,
    end: body.end.index + 1,
    text: ' }',
  });
}

function cacheParameter(
  definition: QuintOpDef,
  lambda: QuintLambda,
  parameter: QuintLambdaParameter,
  args: CacheInput
): string[] {
  if (/^cached_input_\d+$/.test(parameter.name)) return [];
  if (valueReferences(lambda.expr, parameter.name) < 2) return [];
  if (!valueParameter(lambda.expr, parameter)) return [];
  const location = args.sourceMap.get(parameter.id);
  if (location === undefined) return [];
  const original = parameter.name;
  const cached = reserveFreshName(
    args.names,
    () => `cached_input_${args.ids.nextId()}`
  );
  args.edits.push({
    start: location.start.index,
    end: location.start.index + original.length,
    text: cached,
  });
  const qualifier = definition.qualifier === 'puredef' ? 'pure val' : 'val';
  const annotation = parameterAnnotation(location, original, args.source);
  return [
    `${qualifier} ${original}${annotation} = ${cached};`,
    ...cacheRecordFields({
      body: lambda.expr,
      parameter: original,
      source: args.source,
      sourceMap: args.sourceMap,
      qualifier,
      freshName: () =>
        reserveFreshName(args.names, () => `cached_field_${args.ids.nextId()}`),
      edits: args.edits,
    }),
  ];
}

function parameterAnnotation(
  location: Loc,
  original: string,
  source: string
): string {
  return location.end === undefined
    ? ''
    : source.slice(
        location.start.index + original.length,
        location.end.index + 1
      );
}

function valueParameter(
  body: QuintEx,
  parameter: QuintLambdaParameter
): boolean {
  const kind = parameter.typeAnnotation?.kind;
  return kind === undefined
    ? readsRecordField(body, parameter.name)
    : [
        'const',
        'rec',
        'fun',
        'list',
        'int',
        'str',
        'bool',
        'set',
        'tup',
        'sum',
      ].includes(kind);
}

function readsRecordField(expression: QuintEx, name: string): boolean {
  return walkTree(
    expression,
    (node) => unshadowedChildren(node, name),
    (node) => isRecordFieldOf(node, name)
  );
}

function valueReferences(expression: QuintEx, name: string): number {
  return collectTree(expression, expressionChildren, (node) =>
    node.kind === 'name' && node.name === name ? node : undefined
  ).length;
}
