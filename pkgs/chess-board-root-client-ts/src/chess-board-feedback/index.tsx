import { chessBoardLayerTestId } from '@pkgs/chess-board-core-shared-ts/probe';
import type {
  BoardOrientation,
  BoardTheme,
  CellFeedback,
  Square,
} from '@pkgs/chess-board-core-shared-ts/types';
import {
  BOARD_VIEW_BOX,
  CELL_UNITS,
  fmtUnits,
  squareOrigin,
} from '@pkgs/chess-board-root-shared-ts/board-units';
import type { FeedbackBadge } from '@pkgs/chess-board-root-shared-ts/feedback-badge';
import {
  BADGE_FONT_SIZE,
  BADGE_RADIUS,
  BADGE_RING_WIDTH,
  feedbackBadges,
  GLYPH_PATHS_100,
  glyphStyle,
  TEXT_GLYPH,
} from '@pkgs/chess-board-root-shared-ts/feedback-badge';
import type { JSX } from '@solidjs/web';
import { createMemo, For, Show } from 'solid-js';
import styles from '../chess-board/chess-board.module.css';
import { PaintToken } from '../paint-token/index';
import { FeedbackOutline } from './outline';

export type ChessBoardFeedbackProps = {
  readonly boardTestId: string;
  readonly orientation: BoardOrientation;
  readonly theme: BoardTheme;
  readonly cellFeedback: Partial<Record<Square, CellFeedback>> | undefined;
};

type MarkProps = {
  readonly badge: FeedbackBadge;
  readonly theme: BoardTheme;
};

/** The glyph inside a badge: a path icon, or none when the badge carries its own label. */
function FeedbackGlyph(props: MarkProps): JSX.Element {
  const scale = (BADGE_RADIUS * 2) / 100;
  const path = () =>
    props.badge.feedback.label === undefined
      ? GLYPH_PATHS_100[props.badge.feedback.kind]
      : undefined;
  const fill = () =>
    glyphStyle(props.badge.feedback.kind) === 'fill'
      ? props.theme.lightSquare
      : 'none';
  const stroke = () =>
    glyphStyle(props.badge.feedback.kind) === 'stroke'
      ? props.theme.lightSquare
      : 'none';
  return (
    <Show when={path()}>
      {(d) => (
        <path
          d={d()}
          transform={`translate(${-BADGE_RADIUS} ${-BADGE_RADIUS}) scale(${scale})`}
          fill={fill()}
          stroke={stroke()}
          stroke-width={10}
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      )}
    </Show>
  );
}

/** The text inside a badge: the feedback's own label, or the kind's text glyph. */
function FeedbackLabel(props: MarkProps): JSX.Element {
  const text = () =>
    props.badge.feedback.label ?? TEXT_GLYPH[props.badge.feedback.kind];
  return (
    <Show when={text()}>
      {(label) => (
        <text
          text-anchor="middle"
          dominant-baseline="central"
          fill={props.theme.lightSquare}
          font-size={String(BADGE_FONT_SIZE)}
          font-weight={700}
          textLength={
            props.badge.feedback.label === undefined
              ? undefined
              : BADGE_RADIUS * 1.6
          }
          lengthAdjust="spacingAndGlyphs"
        >
          {label()}
        </text>
      )}
    </Show>
  );
}

function FeedbackMark(props: MarkProps): JSX.Element {
  const color = () =>
    props.badge.feedback.color ??
    props.theme.feedback[props.badge.feedback.kind];
  const opacity = () => props.badge.feedback.opacity ?? 1;
  return (
    <g
      opacity={opacity()}
      transform={`translate(${fmtUnits(props.badge.cx)} ${fmtUnits(props.badge.cy)})`}
    >
      <g class={styles['badgeMotion']} data-kind={props.badge.feedback.kind}>
        <PaintToken
          kind="feedback"
          detail={props.badge.feedback.kind}
          at={props.badge.square}
        />
        <circle
          r={BADGE_RADIUS}
          fill={color()}
          stroke={props.theme.lightSquare}
          stroke-width={BADGE_RING_WIDTH}
        />
        <FeedbackGlyph badge={props.badge} theme={props.theme} />
        <FeedbackLabel badge={props.badge} theme={props.theme} />
      </g>
    </g>
  );
}

/**
 * Cell-feedback badges (checks, x marks, annotation glyphs) drawn in the
 * board-unit SVG layer.
 */
export function ChessBoardFeedback(
  props: ChessBoardFeedbackProps
): JSX.Element {
  const badges = createMemo(() =>
    feedbackBadges(props.cellFeedback, props.orientation)
  );
  return (
    <Show when={badges().length > 0}>
      <svg
        class={`${styles['layer']} ${styles['svgLayer']} ${styles['feedback']}`}
        viewBox={BOARD_VIEW_BOX}
        aria-hidden="true"
        data-testid={chessBoardLayerTestId(props.boardTestId, 'feedback')}
      >
        <For each={[...badges()]}>
          {(badge) => (
            <Show
              when={badge.feedback.shape === 'outline'}
              fallback={<FeedbackMark badge={badge} theme={props.theme} />}
            >
              <FeedbackOutline
                badge={badge}
                theme={props.theme}
                origin={squareOrigin(badge.square, props.orientation)}
                size={CELL_UNITS}
              />
            </Show>
          )}
        </For>
      </svg>
    </Show>
  );
}
