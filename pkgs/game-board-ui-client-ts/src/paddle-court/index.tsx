import { t } from '@lingui/core/macro';
import {
  CourtBall,
  CourtLines,
  CourtPaddle,
} from '@pkgs/game-ui-client-ts/game-tile/puzzle-art';
import type { AvatarSeatColor } from '@pkgs/ui-root-client-ts/avatar';
import { Pressable } from '@pkgs/ui-root-client-ts/pressable';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import {
  type CourtControls,
  type CourtSide,
  CourtSurface,
  paddleCourtInput,
  useCourtInputLifecycle,
} from '../paddle-court-input';
import { suppressPointerClick } from './contact';
import { CourtInspection } from './inspection';
import styles from './paddle-court.module.css';

export type { CourtSide } from '../paddle-court-input';

export type PaddleCourtProps = CourtControls & {
  /** A non-playing state placed where the player watches, without taking input. */
  readonly activity?:
    | { readonly label: () => string; readonly detail: () => string }
    | undefined;
  readonly status?: string | undefined;
  /**
   * What the status says, for readers that must not depend on its words:
   * written as `data-stage` (and `data-winner` when it names one).
   */
  readonly statusData?:
    | { readonly stage: string; readonly winner?: string | undefined }
    | undefined;
  /** Translated touch verb; explicit edge cues avoid unexplained lane shading. */
  readonly touchHint?: string | undefined;
  readonly width: number;
  readonly height: number;
  readonly paddles: readonly {
    readonly side: CourtSide;
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly color?: AvatarSeatColor | undefined;
  }[];
  readonly ball: {
    readonly x: number;
    readonly y: number;
    readonly size: number;
  };
  readonly label: string;
  readonly instructionsId: string;
  readonly testId: string;
  /**
   * Each side's points, drawn large and bright at its own end of a
   * scoreboard over the court, outside the play, so the ball never runs
   * under them. Drawn for the eye only: the host says the score to a
   * listener.
   */
  readonly score?: { readonly first: string; readonly second: string };
  /**
   * When the court shows `score`: always (absent), or only in a short
   * landscape window (`short-landscape`), where its host drops the seat rows
   * that show the points everywhere else, so the court keeps its height.
   */
  readonly scoreboard?: 'short-landscape' | undefined;
  /**
   * Who plays each half, written small beside its points (`You` in a half
   * this device controls, the other player's name in theirs), so both
   * paddles are named in words, not by colour alone.
   */
  readonly sideLabels?:
    | Partial<Record<CourtSide, string | undefined>>
    | undefined;
  /**
   * Each controlled half's own native control (an upright `RangeControl`
   * with `overlay`, or nothing), laid over that half of the court: a finger drags on
   * the court itself, while keys and assistive technology reach the
   * slider, whose focus rings the half it moves.
   */
  readonly halfControl?: ((side: CourtSide) => JSX.Element) | undefined;
};

const SIDES: readonly CourtSide[] = ['first', 'second'];

function Scoreboard(props: PaddleCourtProps): JSX.Element {
  return (
    <Show when={props.score}>
      {(score) => (
        <div
          class={styles['scoreboard']}
          aria-hidden="true"
          data-testid={`${props.testId}-scoreboard`}
        >
          <For each={SIDES}>
            {(side) => (
              <span class={styles['side']} data-side={side}>
                <span
                  class={styles['score']}
                  data-testid={`${props.testId}-court-score-${side}`}
                >
                  {side === 'first' ? score().first : score().second}
                </span>
                <Show when={props.sideLabels?.[side]}>
                  {(label) => (
                    <span
                      class={styles['own']}
                      data-side={side}
                      data-own={String(props.controlled.includes(side))}
                    >
                      {label()}
                    </span>
                  )}
                </Show>
              </span>
            )}
          </For>
        </div>
      )}
    </Show>
  );
}

const LANE_SHARE = 1 / 6;

function DragLanes(props: PaddleCourtProps): JSX.Element {
  const lane = (side: CourtSide): number => {
    const paddle = props.paddles.find((one) => one.side === side);
    if (paddle === undefined) return 0;
    const reach = (paddle.width * PADDLE_DRAWN_SCALE) / 2 + paddle.width;
    const past =
      side === 'first' ? paddle.x + reach : props.width - paddle.x + reach;
    return Math.max(past, props.width * LANE_SHARE);
  };
  return (
    <Show when={props.enabled}>
      <For each={SIDES.filter((side) => props.controlled.includes(side))}>
        {(side) => (
          <rect
            class={styles['lane']}
            data-side={side}
            data-testid={`${props.testId}-${side}-lane`}
            x={side === 'first' ? 0 : props.width - lane(side)}
            y={0}
            width={lane(side)}
            height={props.height}
          />
        )}
      </For>
    </Show>
  );
}

export const BALL_DRAWN_SCALE = 2.4;

export const PADDLE_DRAWN_SCALE = 2;

function HalfControls(props: PaddleCourtProps): JSX.Element {
  return (
    <For each={SIDES}>
      {(side) => (
        <Show when={props.controlled.includes(side) && props.halfControl}>
          {(control) => (
            <div class={styles['half']} data-side={side}>
              {control()(side)}
            </div>
          )}
        </Show>
      )}
    </For>
  );
}

function ServeBall(props: PaddleCourtProps): JSX.Element {
  return (
    <Show when={props.onServe}>
      {(serve) => (
        <div
          ref={(element) =>
            element.addEventListener('click', suppressPointerClick, true)
          }
          data-serve=""
          class={styles['serve']}
        >
          <Pressable
            tint={false}
            cue="none"
            aria-label={t`Serve now`}
            onPress={() => serve()()}
          >
            <span>{t`Tap to serve`}</span>
          </Pressable>
        </div>
      )}
    </Show>
  );
}

function CourtFeedback(props: PaddleCourtProps): JSX.Element {
  return (
    <>
      <ServeBall {...props} />
      <Show when={props.status}>
        <div
          class={styles['status']}
          role="status"
          data-testid={`${props.testId}-status`}
          data-stage={props.statusData?.stage}
          data-winner={props.statusData?.winner}
        >
          {props.onServe ? props.status?.replaceAll('\n', ' · ') : props.status}
        </div>
      </Show>
      <Show
        when={
          props.enabled &&
          (props.touchHint !== undefined ||
            props.statusData?.stage === 'countdown')
        }
      >
        <For each={props.controlled}>
          {(side) => (
            <span
              class={styles['gesture']}
              data-side={side}
              aria-hidden="true"
              data-testid={`${props.testId}-${side}-gesture`}
            >
              <Show when={props.statusData?.stage === 'countdown'}>
                {side === 'first' ? t`Left paddle` : t`Right paddle`}
                <br />
              </Show>
              {props.touchHint
                ? `↕ ${props.touchHint}`
                : side === 'first' && props.controlled.length === 2
                  ? 'W / S'
                  : '↑ / ↓'}
            </span>
          )}
        </For>
      </Show>
    </>
  );
}

function CourtHeader(props: PaddleCourtProps): JSX.Element {
  return (
    <>
      <Scoreboard {...props} />
      <Show when={props.activity}>
        {(activity) => (
          <div
            class={styles['activity']}
            data-testid={`${props.testId}-activity`}
          >
            <span>{activity().label()}</span>
            <strong>{activity().detail()}</strong>
          </div>
        )}
      </Show>
    </>
  );
}

function CourtDrawing(props: PaddleCourtProps): JSX.Element {
  return (
    <svg
      class={styles['drawing']}
      data-testid={`${props.testId}-drawing`}
      viewBox={`0 0 ${props.width} ${props.height}`}
      aria-hidden="true"
    >
      <CourtLines />
      <DragLanes {...props} />
      <For keyed={false} each={props.paddles}>
        {(paddle) => (
          <CourtPaddle
            class={styles['paddle']}
            color={paddle().color}
            side={paddle().side}
            testId={`${props.testId}-${paddle().side}-paddle`}
            controlled={props.controlled.includes(paddle().side)}
            x={paddle().x}
            y={paddle().y}
            width={paddle().width * PADDLE_DRAWN_SCALE}
            height={paddle().height}
          />
        )}
      </For>
      <CourtBall
        testId={`${props.testId}-ball`}
        x={props.ball.x}
        y={props.ball.y}
        size={props.ball.size}
        radius={(props.ball.size * BALL_DRAWN_SCALE) / 2}
      />
    </svg>
  );
}

function CourtPlay(props: PaddleCourtProps): JSX.Element {
  return (
    <Show
      when={props.controlled.length === 0 || !props.enabled}
      fallback={<CourtDrawing {...props} />}
    >
      <CourtInspection
        paddles={props.paddles}
        width={props.width}
        height={props.height}
      >
        <CourtDrawing {...props} />
      </CourtInspection>
    </Show>
  );
}

/**
 * Geometric play surface under its scoreboard (each side's points large
 * at its own end, `score`, with who plays it beside them, `sideLabels`):
 * the centre line and circle, a thumb-wide drag lane along the outer edge
 * of each half this device controls while it can move, the paddles and the
 * ball, and over each such half its own slider (`halfControl`).
 * Resizing changes its viewBox projection, never the court coordinates.
 */
export function PaddleCourt(props: PaddleCourtProps): JSX.Element {
  const input = paddleCourtInput(props);
  let court: HTMLDivElement | undefined;
  useCourtInputLifecycle(props, input.release, () => court);
  return (
    <div
      class={styles['frame']}
      data-activity={props.activity !== undefined ? 'true' : undefined}
      data-scoreboard={
        props.score === undefined ? 'false' : (props.scoreboard ?? 'true')
      }
      data-board-scores={
        props.score === undefined ? undefined : props.scoreboard
      }
      style={{ '--paddle-court-aspect': `${props.width} / ${props.height}` }}
    >
      <CourtHeader {...props} />
      <div class={styles['stage']}>
        <CourtSurface
          controlled={props.controlled}
          enabled={props.enabled}
          onTarget={props.onTarget}
          onDirection={props.onDirection}
          ref={(element) => {
            court = element;
          }}
          class={styles['court']}
          data-game-surface="pong"
          data-interactive={String(
            props.enabled && props.controlled.length > 0
          )}
          {...dataAttrs({ component: 'PaddleCourt', testid: props.testId })}
          role="application"
          aria-label={props.label}
          aria-describedby={props.instructionsId}
          tabindex={props.enabled && props.controlled.length > 0 ? 0 : -1}
          onKeyDown={input.keyDown}
          onKeyUp={input.keyUp}
          onBlur={() => input.release()}
          onPointerDown={input.pointerDown}
          onPointerMove={input.pointerMove}
          onPointerUp={input.pointerUp}
          onPointerCancel={input.pointerUp}
          onLostPointerCapture={input.pointerUp}
        >
          <CourtPlay {...props} />
          <CourtFeedback {...props} />
        </CourtSurface>
        <HalfControls {...props} />
      </div>
    </div>
  );
}
