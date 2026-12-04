import {
  type Loc,
  newIdGenerator,
  parsePhase1fromText,
  type QuintEx,
  type QuintModule,
} from '@informalsystems/quint';
import { unwrapLets } from './expression-tree';
import { inductionGuard } from './induction-guards';

export function inductionSteps(input: {
  readonly source: string;
  readonly module: string;
}): readonly (string | undefined)[] {
  const parsed = parsePhase1fromText(
    newIdGenerator(),
    input.source,
    'induction'
  );
  if (parsed.errors.length > 0) return [undefined];
  const module = parsed.modules.find((module) => module.name === input.module);
  const definition = module?.declarations.find(
    (declaration) => declaration.kind === 'def' && declaration.name === 'step'
  );
  if (module === undefined || definition?.kind !== 'def') return [undefined];
  const { body: choice } = unwrapLets(definition.expr);
  if (choice.kind !== 'app' || choice.opcode !== 'actionAny')
    return [undefined];
  const body = parsed.sourceMap.get(definition.expr.id);
  const span = parsed.sourceMap.get(choice.id);
  if (
    body?.end === undefined ||
    span?.end === undefined ||
    choice.args.length === 0
  )
    return [undefined];
  const prefix = input.source.slice(body.start.index, span.start.index);
  const suffix = input.source.slice(span.end.index + 1, body.end.index + 1);
  return choice.args.flatMap((argument) => {
    const cases = stepCases(
      argument,
      parsed.sourceMap.get(argument.id),
      module,
      input.source
    );
    return cases === undefined
      ? [undefined]
      : cases.map((step) => `{ ${prefix}${step}${suffix} }`);
  });
}

function stepCases(
  argument: QuintEx,
  location: Loc | undefined,
  module: QuintModule,
  source: string
): string[] | undefined {
  if (location?.end === undefined) return undefined;
  const selected = source.slice(location.start.index, location.end.index + 1);
  const guard = inductionGuard(argument, module);
  return guard === undefined
    ? [selected]
    : [`all { ${guard}, ${selected} }`, `all { not(${guard}), ${selected} }`];
}
