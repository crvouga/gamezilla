export type PuzzleIssue = {
  readonly code: string;
  readonly message: string;
};

export type PuzzleValidation =
  | { readonly valid: true }
  | { readonly valid: false; readonly issues: readonly PuzzleIssue[] };

export type PuzzleChange =
  | { readonly accepted: true; readonly state: string }
  | { readonly accepted: false; readonly issues: readonly PuzzleIssue[] };

export type PuzzleRules = {
  readonly validateDefinition: (definition: string) => PuzzleValidation;
  readonly initial: (definition: string) => PuzzleChange;
  readonly validateState: (
    definition: string,
    state: string
  ) => PuzzleValidation;
  readonly apply: (
    definition: string,
    state: string,
    action: string
  ) => PuzzleChange;
  readonly complete: (definition: string, state: string) => boolean;
};

export type PuzzleSolution =
  | {
      readonly status: 'solved';
      readonly state: string;
      readonly uniqueness: 'unique' | 'multiple' | 'unknown';
    }
  | { readonly status: 'unsolvable' | 'inconclusive' }
  | { readonly status: 'invalid'; readonly issues: readonly PuzzleIssue[] };

export type PuzzleSolver = {
  readonly solve: (definition: string) => PuzzleSolution;
};

export type PuzzleStatistics = Readonly<
  Record<string, number | string | boolean>
>;

export const PUZZLE_EVIDENCE_ACTION_LIMIT = 10_000;

export type PuzzleEvidence = {
  readonly actions: readonly string[];
  readonly state: string;
};

export type PuzzleReplay =
  | { readonly valid: true; readonly evidence: PuzzleEvidence }
  | { readonly valid: false; readonly issues: readonly PuzzleIssue[] };

export function replayPuzzleEvidence(
  rules: PuzzleRules,
  definition: string,
  actions: readonly string[]
): PuzzleReplay {
  if (actions.length > PUZZLE_EVIDENCE_ACTION_LIMIT)
    return {
      valid: false,
      issues: [
        {
          code: 'PUZZLE_EVIDENCE_TOO_LONG',
          message:
            'This record has too many moves. Complete a shorter playtest.',
        },
      ],
    };
  let change = rules.initial(definition);
  for (const action of actions) {
    if (!change.accepted) break;
    change = rules.apply(definition, change.state, action);
  }
  return change.accepted
    ? { valid: true, evidence: { actions, state: change.state } }
    : { valid: false, issues: change.issues };
}

/** One immutable puzzle edition the platform publishes rather than an author. */
export type BundledPuzzle = {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly difficulty: string;
  readonly definition: string;
  readonly witness: readonly string[];
};

/** An ordered pack edition the platform publishes for a game, written to the database by the pack seeder. */
export type BundledPuzzlePack = {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly puzzles: readonly BundledPuzzle[];
};

export type PuzzleContent = {
  readonly rules: PuzzleRules;
  readonly rulesVersion: number;
  readonly history?: 'snapshots';
  readonly solver?: PuzzleSolver;
  readonly validatePublication?: (
    definition: string,
    evidence?: PuzzleEvidence
  ) => PuzzleValidation;
  readonly statistics?: (definition: string, state: string) => PuzzleStatistics;
  /** Original puzzles published once by the platform at database preparation. */
  readonly starter?: BundledPuzzlePack;
};

function assertPackIds(id: string, packs: readonly BundledPuzzlePack[]): void {
  const ids = new Set<string>();
  const claim = (entry: string): void => {
    if (ids.has(entry))
      throw new Error(`${id}: seeded content id ${entry} is used twice`);
    ids.add(entry);
  };
  for (const pack of packs) {
    claim(pack.id);
    if (pack.puzzles.length === 0)
      throw new Error(`${id}: seeded pack ${pack.id} has no puzzles`);
    for (const puzzle of pack.puzzles) claim(puzzle.id);
  }
}

/**
 * Verify the packs the database seeder writes for a game before release,
 * outside application startup: every id is used once and every witness
 * completes its puzzle under the game's rules.
 */
export function assertPuzzleContent(
  id: string,
  content: PuzzleContent,
  packs: readonly BundledPuzzlePack[] = []
): void {
  assertPuzzleContentRegistration(id, content);
  assertPackIds(id, packs);
  for (const pack of packs) {
    for (const puzzle of pack.puzzles) {
      const replay = replayPuzzleEvidence(
        content.rules,
        puzzle.definition,
        puzzle.witness
      );
      if (
        !replay.valid ||
        !content.rules.complete(puzzle.definition, replay.evidence.state)
      )
        throw new Error(
          `${id}: seeded puzzle ${puzzle.id} needs a witness that completes it`
        );
    }
  }
}

export function assertPuzzleContentRegistration(
  id: string,
  content: PuzzleContent
): void {
  const methods: Readonly<Record<string, unknown>> = {
    'rules.validateDefinition': content.rules?.validateDefinition,
    'rules.initial': content.rules?.initial,
    'rules.validateState': content.rules?.validateState,
    'rules.apply': content.rules?.apply,
    'rules.complete': content.rules?.complete,
    ...(content.solver === undefined
      ? {}
      : { 'solver.solve': content.solver?.solve }),
    ...(content.validatePublication === undefined
      ? {}
      : { validatePublication: content.validatePublication }),
    ...(content.statistics === undefined
      ? {}
      : { statistics: content.statistics }),
  };
  for (const [name, implementation] of Object.entries(methods))
    if (typeof implementation !== 'function')
      throw new Error(`${id}: puzzle content needs ${name}`);
  if (content.history !== undefined && content.history !== 'snapshots')
    throw new Error(`${id}: puzzle history must use snapshots`);
  if (!Number.isInteger(content.rulesVersion) || content.rulesVersion < 1)
    throw new Error(`${id}: puzzle rulesVersion must be a positive integer`);
  assertStarterContent(id, content);
}

function assertStarterContent(id: string, content: PuzzleContent): void {
  const starter = content.starter;
  if (starter === undefined) return;
  if (content.validatePublication === undefined)
    throw new Error(
      `${id}: starter puzzles need validatePublication to prove them`
    );
  const slug = /^[a-z][a-z0-9-]{0,63}$/;
  const ids = [starter.id, ...starter.puzzles.map((puzzle) => puzzle.id)];
  if (starter.puzzles.length === 0 || ids.some((each) => !slug.test(each)))
    throw new Error(`${id}: starter content names a pack and puzzles by slug`);
  if (new Set(ids).size !== ids.length)
    throw new Error(`${id}: starter content names each pack and puzzle once`);
}
