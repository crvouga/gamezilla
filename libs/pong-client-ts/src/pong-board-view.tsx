import { pongConfig } from '@libs/pong-shared-ts/pong-config';
import { pongPositionCodec } from '@libs/pong-shared-ts/pong-game';
import type { PongSide, PongState } from '@libs/pong-shared-ts/pong-state';
import { t } from '@lingui/core/macro';
import {
  type CourtSide,
  PaddleCourt,
  type PaddleCourtProps,
} from '@pkgs/game-board-ui-client-ts/paddle-court';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import type { GameFrameSeat } from '@pkgs/turn-game-shared-ts/game-frame';
import type {
  GameBoardProps,
  GameSimulationControls,
} from '@pkgs/turn-game-shared-ts/game-presentation';
import {
  type GameSide,
  requireTwoPlayerSide,
} from '@pkgs/turn-game-shared-ts/game-rules';
import { useOptionalRouter } from '@pkgs/ui-root-client-ts/app-router';
import { ErrorState } from '@pkgs/ui-root-client-ts/error-state';
import { H3 } from '@pkgs/ui-root-client-ts/heading';
import {
  createMediaQuery,
  useHoverCapable,
} from '@pkgs/ui-root-client-ts/media-query';
import { RangeControl } from '@pkgs/ui-root-client-ts/range-control';
import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
import { Text } from '@pkgs/ui-root-client-ts/text';
import { useLayoutMode } from '@pkgs/ui-root-client-ts/use-layout-mode';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import {
  createMemo,
  createSignal,
  createUniqueId,
  Match,
  Show,
  Switch,
  untrack,
} from 'solid-js';
import {
  courtNames,
  dragSensitivity,
  reachedTarget,
  serveBanner,
} from './pong-preferences';
import { pongStatus } from './pong-status';
import { useVariantDisplay } from './pong-variant';

const config = pongConfig();

type StatusInput = {
  readonly phase: PongState['phase'];
  readonly winner: PongState['winner'];
  readonly paused: boolean;
  readonly stale: boolean;
  readonly seconds: number;
  readonly left: number;
  readonly right: number;
  readonly servingToward: PongSide;
};
const samePlayState = (a: StatusInput, b: StatusInput): boolean =>
  a.phase === b.phase &&
  a.winner === b.winner &&
  a.paused === b.paused &&
  a.stale === b.stale;
const sameScore = (a: StatusInput, b: StatusInput): boolean =>
  a.seconds === b.seconds &&
  a.left === b.left &&
  a.right === b.right &&
  a.servingToward === b.servingToward;
const sameStatusInput = (
  a: StatusInput | undefined,
  b: StatusInput | undefined
): boolean => {
  if (a === b) return true;
  if (a === undefined || b === undefined) return false;
  return samePlayState(a, b) && sameScore(a, b);
};
const seat = (side: CourtSide) =>
  side === 'first' ? ('white' as const) : ('black' as const);

export type PongBoardViewProps = GameBoardProps & {
  readonly seats?: readonly GameFrameSeat[] | undefined;
};

function PaddleSlider(props: {
  side: GameSide;
  state: PongState;
  enabled: boolean;
  controls: GameSimulationControls | undefined;
  testId: string;
}): JSX.Element {
  const mode = useLayoutMode();
  const paddle = createMemo(
    () =>
      (props.state.paddles[props.side === 'white' ? 'left' : 'right'].y /
        config.height) *
      1000
  );
  const { t } = useLingui();
  const label = createMemo(() =>
    requireTwoPlayerSide(props.side) === 'white'
      ? t`Left paddle`
      : t`Right paddle`
  );

  return (
    <Show
      when={
        mode() !== 'wide' && props.controls?.sides.includes(props.side)
          ? props.controls
          : undefined
      }
    >
      {(controls) => (
        <RangeControl
          orientation="vertical"
          paddle={props.side === 'white' ? 'player1' : 'player2'}
          overlay
          label={label()}
          min={0}
          max={1000}
          step={20}
          value={paddle()}
          disabled={!props.enabled}
          onInput={(target) => {
            controls().onInput(props.side, {
              kind: 'target',
              target: target / 1000,
            });
          }}
          dataSet={{ testid: `${props.testId}-${props.side}-control` }}
        />
      )}
    </Show>
  );
}

function CourtSummary(props: {
  state: PongState;
  testId: string;
  controls: GameSimulationControls | undefined;
}): JSX.Element {
  const left = createMemo(() => props.state.score.left);
  const right = createMemo(() => props.state.score.right);
  const live = createMemo(
    () =>
      props.state.phase === 'playing' &&
      (props.controls?.sides.length ?? 0) > 0 &&
      !props.controls?.paused &&
      !props.controls?.stale
  );
  return (
    <VisuallyHidden>
      <Show when={live()}>
        <Text variant="inherit" testId={`${props.testId}-status`}>
          {t`Keep the ball in play.`}
        </Text>
      </Show>
      <Text variant="inherit" testId={`${props.testId}-score-left`}>
        {t`Left ${left()}`}
      </Text>{' '}
      <Text variant="inherit" testId={`${props.testId}-score-right`}>
        {t`Right ${right()}`}
      </Text>
    </VisuallyHidden>
  );
}

function CourtHint(props: {
  id: string;
  state: PongState;
  board: PongBoardViewProps;
}): JSX.Element {
  const target = createMemo(() => props.state.targetScore);
  const deuce = createMemo(() => props.state.variant?.scoring === 'deuce');
  const finished = createMemo(() => props.state.phase === 'completed');
  const mode = useLayoutMode();
  const hoverCapable = useHoverCapable();
  const shared = () => (props.board.simulation?.sides.length ?? 0) > 1;
  return (
    <VisuallyHidden id={props.id}>
      <Text variant="inherit" testId={`${props.board.testId}-target`}>
        {deuce() ? t`Win by two from ${target()}` : t`First to ${target()}`}
      </Text>
      {' · '}
      <Show
        when={!props.board.simulation?.stale && !props.board.simulation?.paused}
        fallback={<Trans>Controls are unavailable until play resumes.</Trans>}
      >
        <Show when={!finished()} fallback={<Trans>Match finished.</Trans>}>
          <Show
            when={(props.board.simulation?.sides.length ?? 0) > 0}
            fallback={<Trans>Watching the rally.</Trans>}
          >
            <Show
              when={mode() === 'wide'}
              fallback={
                <>
                  <Show
                    when={shared()}
                    fallback={
                      <Trans>Drag up and down anywhere on the court.</Trans>
                    }
                  >
                    {t`${playerName(props.board, 'left')}: drag the left half. ${playerName(props.board, 'right')}: drag the right half.`}
                  </Show>
                  <Show when={hoverCapable()}>
                    {' '}
                    <PaddleKeys board={props.board} />
                  </Show>
                </>
              }
            >
              <PaddleKeys board={props.board} />{' '}
              <Trans>You can also drag up and down.</Trans>
            </Show>
          </Show>
        </Show>
      </Show>
    </VisuallyHidden>
  );
}

function ownSide(board: PongBoardViewProps): PongSide | undefined {
  const sides = board.simulation?.sides ?? [];
  if (sides.length !== 1) return undefined;
  return sides[0] === 'white' ? 'left' : 'right';
}

function PaddleKeys(props: { board: GameBoardProps }): JSX.Element {
  return (
    <Switch fallback={<Trans>The arrow keys move your paddle.</Trans>}>
      <Match when={(props.board.simulation?.sides.length ?? 0) > 1}>
        <Trans>
          W and S move the left paddle; the arrow keys move the right paddle.
        </Trans>
      </Match>
      <Match when={props.board.simulation?.sides[0] === 'white'}>
        <Trans>W and S or the arrow keys move your paddle.</Trans>
      </Match>
    </Switch>
  );
}

function playerName(board: PongBoardViewProps, side: PongSide): string {
  const sides = board.simulation?.sides ?? [];
  const gameSide = side === 'left' ? 'white' : 'black';
  if (sides.length === 1 && sides[0] === gameSide) return t`You`;
  return (
    board.seats?.find((one) => one.side === gameSide)?.name ??
    (side === 'left' ? t`Left` : t`Right`)
  );
}

const HALF_NAME_MAX = 16;

function fitHalf(name: string | undefined): string | undefined {
  if (name === undefined || name.length <= HALF_NAME_MAX) return name;
  return `${name.slice(0, HALF_NAME_MAX - 1)}…`;
}

function sideLabels(
  board: PongBoardViewProps,
  controlled: readonly CourtSide[],
  compact: boolean
): Partial<Record<CourtSide, string | undefined>> {
  const label = (side: CourtSide): string | undefined =>
    controlled.length > 1
      ? (fitHalf(board.seats?.find((one) => one.side === seat(side))?.name) ??
        (compact
          ? playerName(board, side === 'first' ? 'left' : 'right')
          : side === 'first'
            ? t`Left player`
            : t`Right player`))
      : controlled.includes(side)
        ? t`You`
        : fitHalf(board.seats?.find((one) => one.side === seat(side))?.name);
  return { first: label('first'), second: label('second') };
}

type PongSceneProps = {
  readonly state: PongState;
  readonly board: PongBoardViewProps;
};

function hidesServeBanner(
  input: StatusInput,
  banner: 'full' | 'count' | 'off'
): boolean {
  return (
    banner === 'off' &&
    input.phase === 'countdown' &&
    !input.paused &&
    !input.stale
  );
}

function useCourtStatus(props: PongSceneProps): () => string | undefined {
  const banner = serveBanner.use();
  const statusInput = createMemo(
    (): StatusInput | undefined => {
      const controls = props.board.simulation;
      if (
        props.state.phase === 'playing' &&
        !controls?.paused &&
        !controls?.stale
      )
        return undefined;
      return {
        phase: props.state.phase,
        winner: props.state.winner,
        paused: controls?.paused === true,
        stale: controls?.stale === true,
        seconds: Math.ceil(props.state.countdown / config.tickRate),
        left: props.state.score.left,
        right: props.state.score.right,
        servingToward: props.state.servingToward,
      };
    },
    { equals: sameStatusInput }
  );
  return createMemo(() => {
    const input = statusInput();
    const detail = banner();
    if (input === undefined || hidesServeBanner(input, detail))
      return undefined;
    return untrack(() =>
      pongStatus(props.state, props.board.simulation, {
        name: (side) => playerName(props.board, side),
        own: ownSide(props.board),
        banner: detail === 'off' ? 'full' : detail,
      })
    );
  });
}

function canMovePaddles(
  controls: GameSimulationControls | undefined,
  phase: PongState['phase']
): boolean {
  return (
    controls !== undefined &&
    !controls.paused &&
    !controls.stale &&
    phase !== 'completed'
  );
}

function courtPaddles(props: PongSceneProps) {
  return (['first', 'second'] as const).map((side) => ({
    side,
    x:
      side === 'first' ? config.paddleInset : config.width - config.paddleInset,
    get y() {
      return props.state.paddles[side === 'first' ? 'left' : 'right'].y;
    },
    width: config.paddleWidth,
    height: config.paddleHeight,
    color: side === 'first' ? ('player1' as const) : ('player2' as const),
  }));
}

function courtBall(props: PongSceneProps) {
  return {
    get x() {
      return props.state.ball.x;
    },
    get y() {
      return props.state.ball.y;
    },
    size: config.ballRadius * 2,
  };
}

function halfSlider(
  props: PongSceneProps,
  enabled: () => boolean
): (side: CourtSide) => JSX.Element {
  return (side) => (
    <PaddleSlider
      side={seat(side)}
      state={props.state}
      enabled={enabled()}
      controls={props.board.simulation}
      testId={props.board.testId}
    />
  );
}

function courtInput(
  board: PongBoardViewProps,
  sensitivity: () => string
): Pick<PaddleCourtProps, 'onDirection' | 'onTarget' | 'onRelease'> {
  return {
    onDirection: (side, direction) =>
      board.simulation?.onInput(seat(side), { kind: 'direction', direction }),
    onTarget: (side, target, anchor) =>
      board.simulation?.onInput(seat(side), {
        kind: 'target',
        target: reachedTarget(target, sensitivity(), anchor),
      }),
    onRelease: () => board.simulation?.onRelease(),
  };
}

function Scoreline(props: {
  score: PongState['score'];
  testId: string;
}): JSX.Element {
  return (
    <StackHorizontal
      gap="md"
      align="center"
      justify="center"
      paddingY="md"
      aria-hidden
      testId={`${props.testId}-scoreline`}
    >
      <H3 size="displayXl" numeral>
        {props.score.left}
      </H3>
      <Text variant="rowTitle" tone="secondary">
        –
      </Text>
      <H3 size="displayXl" numeral>
        {props.score.right}
      </H3>
    </StackHorizontal>
  );
}

function controlledSides(board: PongBoardViewProps): CourtSide[] {
  return (board.simulation?.sides ?? []).map((side) =>
    side === 'white' ? 'first' : 'second'
  );
}

function useCourtSides(props: PongSceneProps) {
  const names = courtNames.use();
  const compact = createMemo(() => props.state.variant !== undefined);
  const controlled = createMemo(() => controlledSides(props.board));
  const labels = createMemo(() =>
    names() ? sideLabels(props.board, controlled(), compact()) : undefined
  );
  return { controlled, labels };
}

function useServe(props: PongSceneProps, enabled: () => boolean) {
  const server = createMemo(() => {
    if (
      !props.state.variant?.spin ||
      props.state.phase !== 'countdown' ||
      !enabled()
    )
      return undefined;
    const side = props.state.servingToward === 'left' ? 'black' : 'white';
    return props.board.simulation?.sides.includes(side) ? side : undefined;
  });
  const serve = () => {
    const side = server();
    if (side)
      props.board.simulation?.onInput(side, {
        kind: 'serve',
        point: props.state.feedback.points,
      });
  };
  return () => (server() ? serve : undefined);
}

function PongScene(props: PongSceneProps): JSX.Element {
  const instructionsId = createUniqueId();
  const mode = useLayoutMode();
  const { controlled, labels } = useCourtSides(props);
  const enabled = createMemo(() =>
    canMovePaddles(props.board.simulation, props.state.phase)
  );
  const status = useCourtStatus(props);
  const display = useVariantDisplay(() => props.state);
  const paddles = courtPaddles(props);
  const ball = courtBall(props);
  const portrait = createMediaQuery('(orientation: portrait)');
  const sensitivity = dragSensitivity.use();
  const serve = useServe(props, enabled);
  return (
    <>
      <CourtSummary
        state={props.state}
        testId={props.board.testId}
        controls={props.board.simulation}
      />
      <Show when={mode() !== 'wide' && portrait()}>
        <Scoreline score={props.state.score} testId={props.board.testId} />
      </Show>
      <PaddleCourt
        onServe={serve()}
        activity={display()}
        status={status()}
        statusData={
          status()
            ? pongStatusStage(props.state, props.board.simulation)
            : undefined
        }
        touchHint={
          mode() !== 'wide' && props.state.phase === 'countdown'
            ? t`Drag`
            : undefined
        }
        score={{
          first: String(props.state.score.left),
          second: String(props.state.score.right),
        }}
        scoreboard="short-landscape"
        sideLabels={labels()}
        halfControl={halfSlider(props, enabled)}
        width={config.width}
        height={config.height}
        testId={props.board.testId}
        label={t`Pong court`}
        instructionsId={instructionsId}
        paddles={paddles}
        ball={ball}
        controlled={controlled()}
        enabled={enabled()}
        {...courtInput(props.board, sensitivity)}
      />
      <CourtHint id={instructionsId} state={props.state} board={props.board} />
    </>
  );
}

export function pongStatusStage(
  state: PongState,
  controls: GameSimulationControls | undefined
): { stage: string; winner?: string | undefined } {
  if (state.phase === 'completed')
    return { stage: 'finished', winner: state.winner ?? undefined };
  if (controls?.stale) return { stage: 'reconnecting' };
  if (controls?.paused) return { stage: 'paused' };
  return { stage: state.phase };
}

/**
 * The Pong court as a person sees it: the court with its paddles and ball,
 * its status over the play (the serve's count, a pause, the final score),
 * and a paddle slider per side this device controls. The stage around it
 * names the players with their points, the points that win and how to play.
 * `PongBoard` releases the controls when the court closes.
 */
export function PongBoardView(props: PongBoardViewProps): JSX.Element {
  const [reading, setReading] = createSignal(0);
  const state = createMemo(() => {
    reading();
    return pongPositionCodec.decode(props.position);
  });
  return (
    <Show
      when={state()}
      fallback={<PongUnreadable retry={() => setReading((n) => n + 1)} />}
    >
      {(game) => <PongScene state={game()} board={props} />}
    </Show>
  );
}

function PongUnreadable(props: { readonly retry: () => void }): JSX.Element {
  const router = useOptionalRouter();
  return (
    <ErrorState
      variant="compact"
      title={t`Pong could not be opened`}
      body={t`Return to your spaces to choose a game. If you're playing, resigning ends this one.`}
      retry={{
        label: t`Try again`,
        onClick: props.retry,
        dataSet: { testid: 'pong-unreadable-retry' },
      }}
      secondary={
        router === undefined
          ? undefined
          : {
              label: t`Back to Spaces`,
              onClick: () => router.push('/'),
              dataSet: { testid: 'pong-unreadable-back' },
            }
      }
    />
  );
}
