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

export type CoachReviewSide = {
  readonly side: GameSide;
  readonly name: string;
  readonly you: boolean;
};

export type CoachReview = CoachReading & {
  readonly id: string;
  readonly sides: readonly CoachReviewSide[];
  readonly pointed: { readonly ply: number; readonly label: string } | null;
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

function openingWords(accuracy: number): string {
  const shown = String(Math.round(accuracy));
  if (accuracy >= 90) return t`Superb! You played with ${shown}% accuracy.`;
  if (accuracy >= 75) return t`Well played: ${shown}% accuracy.`;
  if (accuracy >= 60) return t`A real fight, with ${shown}% accuracy.`;
  return t`A tough one, and a good one to learn from.`;
}

export function reviewHeadline(review: CoachReview): string {
  if (!reviewRead(review)) return t`Give me a moment to look at your game.`;
  const own = ownSide(review);
  const count = keyMoments(review.verdicts, own?.side).length;
  const moments =
    count === 0
      ? t`No big swings to worry about.`
      : plural(count, {
          one: "Let's look at # key moment.",
          other: "Let's look at # key moments.",
        });
  if (own === undefined) return moments;
  const words = openingWords(sideReview(review.verdicts, own.side).accuracy);
  return `${words} ${moments}`;
}

type Words = {
  readonly message: string;
  readonly move: CoachLineMove | null;
  readonly thinking: boolean;
};

function wordsAt(review: CoachReview, ply: number): Words {
  if (review.pointed?.ply === ply)
    return {
      message: t`Here, ${review.pointed.label} was the better move.`,
      move: null,
      thinking: false,
    };
  if (ply === 0)
    return {
      message: t`Let's go through it move by move.`,
      move: null,
      thinking: false,
    };
  const verdict = review.verdicts[ply - 1];
  return verdict === undefined
    ? { message: '', move: null, thinking: true }
    : { message: verdict.comment, move: verdict, thinking: false };
}

function CoachReviewLine(props: ReviewProps): JSX.Element {
  const words = createMemo(() => wordsAt(props.review, props.ply));
  return (
    <CoachLine
      message={words().message}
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
        message={reviewHeadline(props.review)}
        contextKey={`${props.review.id}:report`}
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
