import type { GameSide, RecordedMove } from './game-rules';

export const MOVE_GRADES = [
  'brilliant',
  'great',
  'best',
  'excellent',
  'good',
  'book',
  'forced',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
] as const;

export type MoveGrade = (typeof MOVE_GRADES)[number];

const TURNING: ReadonlySet<MoveGrade> = new Set<MoveGrade>([
  'brilliant',
  'great',
  'miss',
  'mistake',
  'blunder',
]);

const REGRETTED: ReadonlySet<MoveGrade> = new Set<MoveGrade>([
  'inaccuracy',
  'miss',
  'mistake',
  'blunder',
]);

export function isRegretted(grade: MoveGrade): boolean {
  return REGRETTED.has(grade);
}

export function isNotable(grade: MoveGrade): boolean {
  return TURNING.has(grade) || REGRETTED.has(grade);
}

export const COACH_MOODS = [
  'calm',
  'pleased',
  'delighted',
  'kind',
  'curious',
  'thinking',
  'surprised',
  'concerned',
  'alarmed',
] as const;

export type CoachMood = (typeof COACH_MOODS)[number];

export type CoachWords = {
  readonly message: string;
  readonly mood: CoachMood;
};

export type CoachRemark = {
  /** What it is about: the wording turns over, and habits are counted, by it. */
  readonly topic: string;
  /** Which one of its topic, for one that comes up more than once in a game. */
  readonly subject?: string;
  /** The turns the coach must have been quiet for; `0` may interrupt it. */
  readonly patience: 0 | 1 | 2 | 4;
  readonly tone: 'praise' | 'critique' | 'guide';
  readonly mood: CoachMood;
  readonly lines: readonly string[];
  /** The wording once the topic has come up before in the same game. */
  readonly again?: readonly string[];
  readonly once?: boolean;
};

export type BetterMove = {
  readonly action: string;
  readonly label: string;
};

export type MoveVerdict = CoachWords & {
  readonly ply: number;
  readonly side: GameSide;
  readonly label: string;
  readonly grade: MoveGrade;
  readonly firstSeatShare: number;
  readonly score: string;
  readonly accuracy: number;
  readonly better: (BetterMove & { readonly reason: string }) | null;
  /** What is worth saying about it during the game. */
  readonly remarks: readonly CoachRemark[];
};

export type GameReviewer = {
  readonly total: number;
  readonly think: () => boolean;
  readonly next: () => MoveVerdict | null;
};

/** Help in steps, each giving a little more away; the last names the move. */
export type CoachSuggestion = BetterMove & {
  readonly steps: readonly string[];
};

export type ReviewRequest = {
  readonly moves: readonly RecordedMove[];
  readonly viewer: GameSide | null;
  readonly from?: number;
  readonly quick?: boolean;
};

export type ReviewedOutcome = 'won' | 'lost' | 'drawn';

export type RecapRequest = {
  readonly id: string;
  readonly viewer: GameSide | null;
  readonly outcome: ReviewedOutcome | null;
  readonly verdicts: readonly MoveVerdict[];
};

export type CoachHabits = Readonly<Record<string, number>>;

export type GameCoach = {
  readonly review: (request: ReviewRequest) => GameReviewer;
  readonly suggest: (position: string) => CoachSuggestion | null;
  /** Said before the first move, knowing what went wrong in recent games. */
  readonly greet: (habits: CoachHabits) => CoachRemark;
  /** What the viewer, to move, should know of their opponent's last move. */
  readonly watch: (position: string) => readonly CoachRemark[];
  /** What to aim for, shown while there is nothing to remark on. */
  readonly plan: (position: string, viewer: GameSide) => CoachRemark;
  /** Said while a finished game is being read. */
  readonly reading: (id: string) => CoachWords;
  readonly recap: (request: RecapRequest) => CoachWords;
};

export type SideReview = {
  readonly side: GameSide;
  readonly accuracy: number;
  readonly grades: Readonly<Record<MoveGrade, number>>;
};

function noGrades(): Record<MoveGrade, number> {
  return {
    brilliant: 0,
    great: 0,
    best: 0,
    excellent: 0,
    good: 0,
    book: 0,
    forced: 0,
    inaccuracy: 0,
    mistake: 0,
    miss: 0,
    blunder: 0,
  };
}

function gameAccuracy(values: readonly number[]): number {
  if (values.length === 0) return 100;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const harmonic =
    values.length /
    values.reduce((sum, value) => sum + 1 / Math.max(value, 1), 0);
  return Math.round(((mean + harmonic) / 2) * 10) / 10;
}

export function sideReview(
  verdicts: readonly MoveVerdict[],
  side: GameSide
): SideReview {
  const own = verdicts.filter((verdict) => verdict.side === side);
  const grades = noGrades();
  for (const verdict of own) grades[verdict.grade] += 1;
  return {
    side,
    accuracy: gameAccuracy(own.map((verdict) => verdict.accuracy)),
    grades,
  };
}

export function keyMoments(
  verdicts: readonly MoveVerdict[],
  side?: GameSide
): readonly number[] {
  return verdicts
    .filter(
      (verdict) =>
        TURNING.has(verdict.grade) &&
        (side === undefined || verdict.side === side)
    )
    .map((verdict) => verdict.ply);
}
