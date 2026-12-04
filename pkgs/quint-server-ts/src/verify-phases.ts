import { preservationTargets } from './induction-frame';
import { inductionSteps } from './induction-steps';
import { inductionTargets } from './induction-targets';

export type PhaseSelection = {
  readonly indexes: readonly number[];
  readonly count: number;
};

export function selectVerifyPhase(
  phases: readonly VerifyPhase[],
  selection: PhaseSelection | undefined
): { readonly phases: readonly VerifyPhase[] } | { readonly error: string } {
  if (selection === undefined) return { phases };
  if (phases.length !== selection.count) {
    return {
      error: `this model has ${String(phases.length)} proof phases, and the task asked for ${String(selection.count)} — update the package's phase split`,
    };
  }
  return pickPhases(phases, selection.indexes);
}

function pickPhases(
  phases: readonly VerifyPhase[],
  indexes: readonly number[]
): { readonly phases: readonly VerifyPhase[] } | { readonly error: string } {
  if (indexes.length === 0) {
    return { error: 'the task asked for no proof phase' };
  }
  const picked: VerifyPhase[] = [];
  const seen = new Set<number>();
  for (const index of indexes) {
    if (seen.has(index)) {
      return { error: `proof phase ${String(index)} is listed twice` };
    }
    seen.add(index);
    const phase = phases[index];
    if (phase === undefined) {
      return {
        error: `proof phase ${String(index)} is not among ${String(phases.length)}`,
      };
    }
    picked.push(phase);
  }
  return { phases: picked };
}

export type VerifyPhase = {
  readonly name:
    | 'bounded'
    | 'induction'
    | 'initial'
    | 'preservation'
    | 'implication';
  readonly invariants: readonly string[];
  readonly maxSteps: number;
  readonly init?: string;
  readonly inductiveInvariant?: string;
  readonly step?: string;
  readonly case?: number;
};

export function verifyPhases(input: {
  readonly source: string;
  readonly module: string;
  readonly invariants: readonly string[];
  readonly maxSteps: number;
  readonly inductiveInvariant?: string;
  readonly separateInduction?: boolean;
  readonly inductionCaseGroupSize?: number;
  readonly boundedInvariantGroupSize?: number;
}): readonly VerifyPhase[] {
  const candidate = input.inductiveInvariant;
  if (candidate === undefined) return boundedPhases(input);
  const targets = inductionTargets({
    source: input.source,
    module: input.module,
    candidate,
    invariants: input.invariants,
  });
  if (input.separateInduction !== true)
    return [
      {
        name: 'induction',
        invariants: targets,
        maxSteps: input.maxSteps,
        inductiveInvariant: candidate,
      },
    ];
  return [
    { name: 'initial', invariants: [candidate], maxSteps: 0 },
    ...separatedPreservationPhases(input, candidate),
    ...implicationPhases(targets, candidate),
  ];
}

function separatedPreservationPhases(
  input: {
    readonly source: string;
    readonly module: string;
    readonly inductionCaseGroupSize?: number;
  },
  candidate: string
): VerifyPhase[] {
  return groupSteps(
    inductionSteps(input),
    input.inductionCaseGroupSize
  ).flatMap((step, index) => preservationPhase(input, candidate, step, index));
}

function preservationPhase(
  input: { readonly source: string; readonly module: string },
  candidate: string,
  step: string | undefined,
  index: number
): VerifyPhase[] {
  const invariants =
    step === undefined
      ? [candidate]
      : preservationTargets({ ...input, candidate, step });
  if (invariants.length === 0) return [];
  return [
    {
      name: 'preservation' as const,
      invariants,
      maxSteps: 1,
      init: candidate,
      ...(step === undefined ? {} : { step }),
      case: index,
    },
  ];
}

function implicationPhases(
  targets: readonly string[],
  candidate: string
): VerifyPhase[] {
  if (targets.length === 0) return [];
  return [
    {
      name: 'implication' as const,
      invariants: targets,
      maxSteps: 0,
      init: candidate,
    },
  ];
}

function boundedPhases(input: {
  readonly invariants: readonly string[];
  readonly maxSteps: number;
  readonly boundedInvariantGroupSize?: number;
}): readonly VerifyPhase[] {
  const phase = {
    name: 'bounded' as const,
    invariants: input.invariants,
    maxSteps: input.maxSteps,
  };
  const requested = input.boundedInvariantGroupSize;
  if (requested === undefined || !Number.isFinite(requested) || requested <= 0)
    return [phase];
  const size = Math.max(1, Math.floor(requested));
  if (size >= input.invariants.length) return [phase];
  return groupsOf(input.invariants, size).map((invariants, index) => ({
    ...phase,
    invariants,
    case: index,
  }));
}

function groupSteps(
  steps: readonly (string | undefined)[],
  requestedSize: number | undefined
): readonly (string | undefined)[] {
  const size = Math.max(1, Math.floor(requestedSize ?? 1));
  if (
    !Number.isFinite(size) ||
    size === 1 ||
    steps.some((step) => step === undefined)
  )
    return steps;
  return groupsOf(steps, size).map((group) => `any { ${group.join(', ')} }`);
}

function groupsOf<T>(items: readonly T[], size: number): T[][] {
  const count = Math.ceil(items.length / size);
  const groups: T[][] = [];
  for (let group = 0; group < count; group++)
    groups.push(items.slice(group * size, (group + 1) * size));
  return groups;
}
