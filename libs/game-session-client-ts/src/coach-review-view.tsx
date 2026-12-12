import { plural, t } from '@lingui/core/macro';
import {
  CoachLine,
  type CoachLineMove,
} from '@pkgs/game-coach-client-ts/coach-line';
import { EvaluationGraph } from '@pkgs/game-coach-client-ts/evaluation-graph';
import { MoveGradeMark } from '@pkgs/game-coach-client-ts/move-grade';
import { ReviewReport } from '@pkgs/game-coach-client-ts/review-report';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import {
  type CoachWords,
  isNotable,
  keyMoments,
  type MoveGrade,
  type MoveVerdict,
  sideReview,
} from '@pkgs/turn-game-shared-ts/game-coach';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { PlayIcon } from '@pkgs/ui-root-client-ts/icons';
import { ProgressBar } from '@pkgs/ui-root-client-ts/progress-bar';
import { ResponsiveSurface } from '@pkgs/ui-root-client-ts/responsive-surface';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import { createMemo, createSignal, Show, untrack } from 'solid-js';
import type { CoachReading } from './use-coach-reading';
import { createRailCommands, RAIL_COACH_LINES } from './use-rail-commands';

export type CoachReviewSide = {
  readonly side: GameSide;
  readonly name: string;
  readonly you: boolean;
};

export type CoachReview = CoachReading & {
  readonly id: string;
  readonly sides: readonly CoachReviewSide[];
  readonly pointed: {
    readonly ply: number;
    readonly label: string;
    readonly reason: string;
  } | null;
  readonly onPoint: (verdict: MoveVerdict | null) => void;
};

type ReviewProps = {
  readonly review: CoachReview;
  readonly ply: number;
  readonly onSeek: (ply: number) => void;
};

export function reviewRead(review: CoachReading): boolean {
  return review.verdicts.length >= review.total;
}

export function notableGrade(
  verdict: MoveVerdict | undefined
): MoveGrade | undefined {
  return verdict !== undefined && isNotable(verdict.grade)
    ? verdict.grade
    : undefined;
}

export function gradeBadge(
  verdict: MoveVerdict | undefined
): (() => JSX.Element) | undefined {
  const grade = notableGrade(verdict);
  return grade === undefined
    ? undefined
    : () => <MoveGradeMark grade={grade} size="sm" />;
}

function ownSide(review: CoachReview): CoachReviewSide | undefined {
  return review.sides.find((side) => side.you);
}

function momentsLine(review: CoachReview): string {
  const count = keyMoments(review.verdicts, ownSide(review)?.side).length;
  if (!reviewRead(review) || count === 0)
    return t`Step through it and I'll tell you what I see.`;
  return plural(count, {
    one: 'Step through it with me. Watch for # key moment.',
    other: 'Step through it with me. Watch for # key moments.',
  });
}

type Words = CoachWords & {
  readonly move: CoachLineMove | null;
  readonly thinking: boolean;
};

const SAID: Pick<Words, 'move' | 'thinking'> = { move: null, thinking: false };

function wordsAt(review: CoachReview, ply: number): Words {
  if (review.pointed?.ply === ply) {
    const { label, reason } = review.pointed;
    const words = t`Here, ${label} was the better move.`;
    return { ...SAID, message: `${words} ${reason}`.trim(), mood: 'curious' };
  }
  if (ply === 0)
    return { ...SAID, message: momentsLine(review), mood: 'pleased' };
  const verdict = review.verdicts[ply - 1];
  return verdict === undefined
    ? { message: '', mood: 'thinking', move: null, thinking: true }
    : { ...verdict, move: verdict, thinking: false };
}

function CoachReviewLine(props: ReviewProps): JSX.Element {
  const words = createMemo(() => wordsAt(props.review, props.ply));
  const rail = createRailCommands();
  return (
    <CoachLine
      numberOfLines={rail.inline() ? RAIL_COACH_LINES : undefined}
      message={words().message}
      mood={words().mood}
      move={words().move}
      thinking={words().thinking}
      contextKey={`${props.review.id}:${props.ply}`}
      dataSet={{ testid: 'coach-review-line' }}
    />
  );
}

function ReviewFigures(
  props: ReviewProps & { readonly grades: 'key' | 'all' }
): JSX.Element {
  const sides = createMemo(() =>
    props.review.sides.map(({ side, name }) => ({
      ...sideReview(props.review.verdicts, side),
      name,
    }))
  );
  return (
    <StackVertical gap="md">
      <EvaluationGraph
        verdicts={props.review.verdicts}
        total={props.review.total}
        ply={props.ply}
        onSeek={props.onSeek}
      />
      <ReviewReport sides={sides()} grades={props.grades} />
      <Show when={!reviewRead(props.review)}>
        <VisuallyHidden>
          <ProgressBar
            progress={props.review.verdicts.length / props.review.total}
            accessibleLabel={t`Reviewing the game`}
          />
        </VisuallyHidden>
      </Show>
    </StackVertical>
  );
}

function CoachReviewFigures(props: ReviewProps): JSX.Element {
  return (
    <StackVertical dataSet={{ 'coach-figures': 'true' }}>
      <ReviewFigures {...props} grades="key" />
    </StackVertical>
  );
}

const REPORT_MAX_HEIGHT_PX = 760;

function ReportWords(props: ReviewProps): JSX.Element {
  return (
    <>
      <CoachLine
        message={props.review.summary.message}
        mood={props.review.summary.mood}
        contextKey={`${props.review.id}:report`}
        about="game"
        dataSet={{ testid: 'coach-review-headline' }}
      />
      <ReviewFigures {...props} grades="all" />
    </>
  );
}

function CoachReviewReport(
  props: ReviewProps & { readonly opened: boolean }
): JSX.Element {
  const [open, setOpen] = createSignal(untrack(() => props.opened));
  return (
    <ResponsiveSurface
      visible={open()}
      onClose={() => setOpen(false)}
      title={<Trans>Game review</Trans>}
      presentation="modal"
      size="small"
      height="full"
      maxHeight={REPORT_MAX_HEIGHT_PX}
      dataSet={{ component: 'CoachReviewReport' }}
    >
      <StackVertical gap="lg">
        <Show
          when={reviewRead(props.review)}
          fallback={<ReportWords {...props} />}
        >
          <ReportWords {...props} />
          <Button
            title={<Trans>Start review</Trans>}
            icon={PlayIcon}
            variant="solid"
            onClick={() => {
              props.onSeek(1);
              setOpen(false);
            }}
            dataSet={{ testid: 'coach-review-start' }}
          />
        </Show>
      </StackVertical>
    </ResponsiveSurface>
  );
}

/** The coach's words, figures and report beside a finished game's board. */
export function CoachReviewPanel(
  props: ReviewProps & { readonly opened: boolean }
): JSX.Element {
  return (
    <>
      <CoachReviewLine {...props} />
      <CoachReviewFigures {...props} />
      <CoachReviewReport {...props} />
    </>
  );
}
