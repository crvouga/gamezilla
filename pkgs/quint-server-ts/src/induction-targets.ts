import {
  newIdGenerator,
  parsePhase1fromText,
  type QuintEx,
} from '@informalsystems/quint';

const CONJUNCTION_OPCODES: ReadonlySet<string> = new Set(['and', 'actionAll']);

function conjuncts(expression: QuintEx): readonly string[] {
  const names: string[] = [];
  const pending: QuintEx[] = [expression];
  for (const next of pending) {
    if (next.kind === 'name') names.push(next.name);
    else if (next.kind === 'app' && CONJUNCTION_OPCODES.has(next.opcode))
      pending.push(...next.args);
  }
  return names;
}

export function inductionTargets(input: {
  readonly source: string;
  readonly module: string;
  readonly candidate: string;
  readonly invariants: readonly string[];
}): readonly string[] {
  const parsed = parsePhase1fromText(
    newIdGenerator(),
    input.source,
    'induction'
  );
  if (parsed.errors.length > 0) return input.invariants;
  const module = parsed.modules.find((module) => module.name === input.module);
  const definition = module?.declarations.find(
    (declaration) =>
      declaration.kind === 'def' && declaration.name === input.candidate
  );
  if (definition?.kind !== 'def' || definition.qualifier !== 'val')
    return input.invariants;
  const covered = new Set(conjuncts(definition.expr));
  return input.invariants.filter((name) => !covered.has(name));
}
