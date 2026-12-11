import type { MultiplayerGame } from '@libs/game-matchmaking-shared-ts/game-state';
import {
  awaitingSetups,
  bothHaveMoved,
  setupReadySides,
} from '@libs/game-matchmaking-shared-ts/game-state';
import { multiplayerDeadlineMs } from '@libs/game-matchmaking-shared-ts/multiplayer-clock';
import { multiplayerOfferStatus } from '@libs/game-matchmaking-shared-ts/multiplayer-offer';
import {
  MULTIPLAYER_SIDES,
  multiplayerOwner,
  multiplayerSideOf,
  multiplayerSides,
} from '@libs/game-matchmaking-shared-ts/multiplayer-roster';
import {
  isDailyTimeControl,
  timeControlOf,
} from '@libs/game-matchmaking-shared-ts/time-control';
import { GameCountdown } from '@pkgs/game-ui-client-ts/game-countdown';
import type {
  GameTurnPillEmphasis,
  GameTurnPillTone,
} from '@pkgs/game-ui-client-ts/game-turn-pill';
import { GameTurnPill } from '@pkgs/game-ui-client-ts/game-turn-pill';
import { Trans, useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { countdownCue } from '@pkgs/turn-game-client-ts/game-cue-moments';
import { useGameCuePort } from '@pkgs/turn-game-client-ts/game-cue-port';
import { useGamePresentation } from '@pkgs/turn-game-client-ts/turn-games-context';
import { useGameSideLabel } from '@pkgs/turn-game-client-ts/use-game-side-label';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { Text } from '@pkgs/ui-root-client-ts/text';
import { VisuallyHidden } from '@pkgs/ui-root-client-ts/visually-hidden';
import type { JSX } from '@solidjs/web';
import { createMemo, Match, Show, Switch } from 'solid-js';
import type { MultiplayerViewer } from './multiplayer-seat';
import { timeLeftWords } from './multiplayer-time-left';
import { timeControlText } from './time-control-name';
import type { LowOnTime } from './use-low-on-time';
import { useOfflineSince } from './use-offline-since';
import { useShownName } from './use-shown-name';

export type MultiplayerStatusProps = {
  readonly game: MultiplayerGame;
  readonly viewer: MultiplayerViewer;
  /** The winner's name, for a watcher or another participant. */
  readonly winnerName: string;
  /** The clock that is low on time, if one is. */
  readonly lowOnTime: LowOnTime | null;
  /**
   * The board's own words about live play (`GameFrameBoardSession.line`:
   * Light Cycles' round and who rides), said here in place of the game's
   * turn words, so nothing is written around the board that could move it.
   */
  readonly boardLine?: string | null | undefined;
};

type StatusProps = MultiplayerStatusProps;

const ownSide = (props: StatusProps) =>
  multiplayerSideOf(props.game, props.viewer.myId) ?? 'white';

function useFrameTurnStatus(props: StatusProps): () => string | null {
  const presentation = useGamePresentation();
  const names = new Map(
    MULTIPLAYER_SIDES.map((side) => [
      side,
      useShownName(() => multiplayerOwner(props.game, side)),
    ])
  );
  return () =>
    props.game.outcome === 'ongoing' && !awaitingSetups(props.game)
      ? (props.boardLine ?? null) ||
        presentation(props.game.fen).frame.turnStatus(
          props.game.fen,
          multiplayerSideOf(props.game, props.viewer.myId),
          [],
          (side) =>
            multiplayerOwner(props.game, side)
              ? names.get(side)?.() || null
              : null
        )
      : null;
}

function PlayerResult(props: StatusProps): JSX.Element {
  const won = () => props.game.outcome === ownSide(props);
  return (
    <Switch>
      <Match when={props.game.outcome === 'aborted'}>
        <Trans>
          The <VisuallyHidden>multiplayer </VisuallyHidden>game was aborted
          <VisuallyHidden>.</VisuallyHidden>
        </Trans>
      </Match>
      <Match when={props.game.outcome === 'draw'}>
        <Trans>
          The <VisuallyHidden>multiplayer </VisuallyHidden>game was drawn
          <VisuallyHidden>.</VisuallyHidden>
        </Trans>
      </Match>
      <Match when={won()}>
        <Trans>
          You won<VisuallyHidden> the multiplayer game.</VisuallyHidden>
        </Trans>
      </Match>
      <Match when={multiplayerSides(props.game).length > 2}>
        <Trans>
          {props.winnerName} won
          <VisuallyHidden> the multiplayer game.</VisuallyHidden>
        </Trans>
      </Match>
      <Match when={!won()}>
        <Trans>
          You lost<VisuallyHidden> the multiplayer game.</VisuallyHidden>
        </Trans>
      </Match>
    </Switch>
  );
}

type TurnWords = {
  readonly turnStatus: () => string | null;
  readonly turnName: () => string;
};

type TurnStatusProps = StatusProps & TurnWords;

function PlayerSeatWords(props: StatusProps): JSX.Element {
  const gameSideLabel = useGameSideLabel();
  const count = () => multiplayerSides(props.game).length;
  const timed = () => timeControlOf(props.game.time_control) !== null;
  return (
    <>
      <Show
        when={count() > 2}
        fallback={
          <>
            <Trans>
              Matched with {props.viewer.opponentName}, rated{' '}
              {props.viewer.opponentRating}.
            </Trans>{' '}
            <Show when={timed()}>
              <Trans>
                Time control: {timeControlText(props.game.time_control)}.
              </Trans>{' '}
            </Show>
          </>
        }
      >
        <Show
          when={timed()}
          fallback={<Trans>A multiplayer game for {count()} players.</Trans>}
        >
          <Trans>
            A multiplayer game for {count()} players at{' '}
            {timeControlText(props.game.time_control)}.
          </Trans>
        </Show>{' '}
      </Show>
      <Trans>
        You are {gameSideLabel(props.game.fen, ownSide(props))}.
      </Trans>{' '}
    </>
  );
}

function PlayerTurnWords(props: TurnStatusProps): JSX.Element {
  const count = () => multiplayerSides(props.game).length;
  return (
    <>
      <Show
        when={count() === 2 && props.game.turn !== '' && props.turnStatus()}
      >
        <Show
          when={props.game.turn === props.viewer.myId}
          fallback={<Trans>Your opponent's turn.</Trans>}
        >
          <Trans>Your turn.</Trans>
        </Show>{' '}
      </Show>
      <Show when={count() > 2 && props.game.turn !== '' && props.turnStatus()}>
        <Show when={props.turnName()}>
          <Trans>{props.turnName()}'s turn.</Trans>
        </Show>{' '}
      </Show>
    </>
  );
}

function PlayerSetupLine(props: StatusProps): JSX.Element {
  const ready = () => setupReadySides(props.game).includes(ownSide(props));
  const many = () => multiplayerSides(props.game).length > 2;
  return (
    <Show when={ready()} fallback={<Trans>Choose your private setup.</Trans>}>
      <Show
        when={many()}
        fallback={<Trans>Waiting for the other player's setup.</Trans>}
      >
        <Trans>Waiting for the other players' setups.</Trans>
      </Show>
    </Show>
  );
}

function PlayerTurnFallback(props: TurnStatusProps): JSX.Element {
  const count = () => multiplayerSides(props.game).length;
  return (
    <Show
      when={!awaitingSetups(props.game)}
      fallback={<PlayerSetupLine {...props} />}
    >
      <Show
        when={props.game.turn !== ''}
        fallback={<Trans>Game in progress.</Trans>}
      >
        <Show
          when={props.game.turn === props.viewer.myId}
          fallback={
            <Show
              when={count() > 2}
              fallback={<Trans>Your opponent's turn.</Trans>}
            >
              <Show when={props.turnName()}>
                <Trans>{props.turnName()}'s turn.</Trans>
              </Show>
            </Show>
          }
        >
          <Trans>Your turn.</Trans>
        </Show>
      </Show>
    </Show>
  );
}

function PlayerTurnLine(props: TurnStatusProps): JSX.Element {
  return (
    <Show
      when={props.turnStatus()}
      fallback={<PlayerTurnFallback {...props} />}
    >
      {(status) => <>{status()}</>}
    </Show>
  );
}

function PlayerHeadline(props: StatusProps): JSX.Element {
  const turnStatus = useFrameTurnStatus(props);
  const turnName = useShownName(() => props.game.turn);
  return (
    <Show
      when={props.game.outcome === 'ongoing'}
      fallback={<PlayerResult {...props} />}
    >
      <VisuallyHidden>
        <PlayerSeatWords {...props} />
        <PlayerTurnWords
          {...props}
          turnStatus={turnStatus}
          turnName={turnName}
        />
      </VisuallyHidden>
      <PlayerTurnLine {...props} turnStatus={turnStatus} turnName={turnName} />
    </Show>
  );
}

function WatcherLead(props: StatusProps): JSX.Element {
  const presentation = useGamePresentation();
  return (
    <Show
      when={props.game.outcome === 'ongoing'}
      fallback={
        <VisuallyHidden>
          <Trans>
            Watching multiplayer {presentation(props.game.fen).name()}.
          </Trans>
        </VisuallyHidden>
      }
    >
      <Trans>Watching multiplayer {presentation(props.game.fen).name()}.</Trans>
    </Show>
  );
}

function WatcherTurn(props: TurnStatusProps): JSX.Element {
  return (
    <Show
      when={props.turnStatus()}
      fallback={
        <Show
          when={
            props.game.outcome === 'ongoing' &&
            multiplayerSides(props.game).length > 2
          }
        >
          {' '}
          <Show when={props.turnName()}>
            <Trans>{props.turnName()}'s turn.</Trans>
          </Show>
        </Show>
      }
    >
      {(status) => (
        <>
          <Show
            when={
              multiplayerSides(props.game).length > 2 && props.game.turn !== ''
            }
          >
            <VisuallyHidden>
              {' '}
              <Show when={props.turnName()}>
                <Trans>{props.turnName()}'s turn.</Trans>
              </Show>
            </VisuallyHidden>
          </Show>{' '}
          {status()}
        </>
      )}
    </Show>
  );
}

function WatcherOutcome(props: StatusProps): JSX.Element {
  return (
    <>
      <Show
        when={multiplayerSides(props.game).some(
          (side) => side === props.game.outcome
        )}
      >
        {' '}
        <Trans>
          {props.winnerName} won
          <VisuallyHidden> the multiplayer game.</VisuallyHidden>
        </Trans>
      </Show>
      <Show when={props.game.outcome === 'draw'}>
        {' '}
        <Trans>
          The<VisuallyHidden> multiplayer</VisuallyHidden> game was drawn
          <VisuallyHidden>.</VisuallyHidden>
        </Trans>
      </Show>
    </>
  );
}

function WatcherHeadline(props: StatusProps): JSX.Element {
  const turnStatus = useFrameTurnStatus(props);
  const turnName = useShownName(() => props.game.turn);
  return (
    <>
      <WatcherLead {...props} />
      <WatcherTurn {...props} turnStatus={turnStatus} turnName={turnName} />
      <WatcherOutcome {...props} />
    </>
  );
}

function LowOnTimeWords(props: StatusProps): JSX.Element {
  const gameSideLabel = useGameSideLabel();
  return (
    <Show when={props.lowOnTime}>
      {(low) => (
        <VisuallyHidden>
          {' '}
          <Trans>
            {gameSideLabel(props.game.fen, low().side)} is low on time, with{' '}
            {timeLeftWords(low().leftMs)} left.
          </Trans>
        </VisuallyHidden>
      )}
    </Show>
  );
}

function Reason(props: { readonly game: MultiplayerGame }): JSX.Element {
  const gameSideLabel = useGameSideLabel();
  const presentation = useGamePresentation();
  const flagged = () =>
    gameSideLabel(
      props.game.fen,
      multiplayerSides(props.game).find(
        (side) => props.game[`${side}_ms`] === 0
      ) ?? 'white'
    );
  return (
    <Switch>
      <Match when={props.game.reason === 'participant withdrew'}>
        <Trans>A player left the round.</Trans>
      </Match>
      <Match when={props.game.reason === 'resignation'}>
        <Trans>By resignation.</Trans>
      </Match>
      <Match when={props.game.reason === 'timeout'}>
        <Trans>{flagged()} ran out of time.</Trans>
      </Match>
      <Match when={props.game.reason === 'timeout vs insufficient material'}>
        {presentation(props.game.fen).timeoutDrawDescription?.(
          multiplayerSides(props.game).find(
            (side) => props.game[`${side}_ms`] === 0
          ) ?? 'white'
        )}
      </Match>
      <Match when={props.game.reason === 'agreement'}>
        <Trans>Drawn by agreement.</Trans>
      </Match>
      <Match when={props.game.reason === 'abort'}>
        <Trans>Nobody won; the game was stopped before it was under way.</Trans>
      </Match>
      <Match when={props.game.reason === 'first move missed'}>
        <Trans>The first move wasn't made in time.</Trans>
      </Match>
      <Match when={props.game.reason === 'setup missed'}>
        <Trans>Private setup wasn't finished in time.</Trans>
      </Match>
      <Match when={props.game.reason === 'account deletion'}>
        <Trans>An account was deleted.</Trans>
      </Match>
      <Match when={props.game.reason !== null}>
        {presentation(props.game.fen).endingDescription(
          props.game.reason ?? ''
        )}
      </Match>
    </Switch>
  );
}

function RatingChange(props: StatusProps): JSX.Element {
  const diff = () => props.game[`${ownSide(props)}_rating_diff`] ?? null;
  const nextRating = (): number | null => {
    const delta = diff();
    if (delta === null) return null;
    const prior = Number.parseInt(
      props.game[`${ownSide(props)}_rating`] ?? '',
      10
    );
    return Number.isFinite(prior) ? prior + delta : null;
  };
  return (
    <Show when={props.viewer.participant && diff() !== null}>
      <Badge
        intent={
          (diff() ?? 0) > 0
            ? 'success'
            : (diff() ?? 0) < 0
              ? 'destructive'
              : 'neutral'
        }
        label={
          <Show
            when={(diff() ?? 0) !== 0}
            fallback={
              <Trans>
                <VisuallyHidden>Your </VisuallyHidden>Rating unchanged
                <VisuallyHidden>.</VisuallyHidden>
              </Trans>
            }
          >
            <Trans>
              <VisuallyHidden>Your </VisuallyHidden>Rating
              <VisuallyHidden> changed by</VisuallyHidden>{' '}
              {(diff() ?? 0) > 0 ? '+' : ''}
              {diff() ?? 0}
              <Show when={nextRating() !== null}> ({nextRating()})</Show>
              <VisuallyHidden>.</VisuallyHidden>
            </Trans>
          </Show>
        }
        tone="subtle"
        dataSet={{ testid: 'multiplayer-rating-change' }}
      />
    </Show>
  );
}

function drawStatusOf(props: StatusProps) {
  return multiplayerOfferStatus({
    game: props.game,
    open: props.game.outcome === 'ongoing',
    actorId: props.viewer.myId,
    offerBy: props.game.draw_offer_by,
    votes: props.game.draw_votes,
  });
}

function rematchStatusOf(props: StatusProps) {
  return multiplayerOfferStatus({
    game: props.game,
    open: props.game.outcome !== 'ongoing' && props.game.outcome !== 'aborted',
    actorId: props.viewer.myId,
    offerBy: props.game.rematch_offer_by,
    votes: props.game.rematch_votes,
  });
}

function DrawOfferWords(props: StatusProps): JSX.Element {
  const drawName = useShownName(() => props.game.draw_offer_by ?? '');
  const status = () => drawStatusOf(props);
  return (
    <>
      <Show when={status().state === 'answer' && drawName()}>
        <Trans>
          {drawName()} offered you a
          <VisuallyHidden> multiplayer</VisuallyHidden> draw.
        </Trans>
        <Show when={status().total > 2}>
          {' '}
          <Trans>
            ({status().agreed} of {status().total} agreed)
          </Trans>
        </Show>{' '}
      </Show>
      <Show when={status().state === 'offered'}>
        <Show
          when={status().total > 2}
          fallback={<Trans>You offered a draw.</Trans>}
        >
          <Trans>
            Draw offered ({status().agreed} of {status().total} agreed).
          </Trans>
        </Show>{' '}
      </Show>
    </>
  );
}

function RematchOfferWords(props: StatusProps): JSX.Element {
  const rematchName = useShownName(() => props.game.rematch_offer_by ?? '');
  const status = () => rematchStatusOf(props);
  return (
    <>
      <Show when={status().state === 'answer' && rematchName()}>
        <Trans>
          {rematchName()} offered you a
          <VisuallyHidden> multiplayer</VisuallyHidden> rematch.
        </Trans>
        <Show when={status().total > 2}>
          {' '}
          <Trans>
            ({status().agreed} of {status().total} agreed)
          </Trans>
        </Show>{' '}
      </Show>
      <Show when={status().state === 'offered'}>
        <Show
          when={status().total > 2}
          fallback={<Trans>Rematch offered. Waiting for your opponent.</Trans>}
        >
          <Trans>
            Rematch offered ({status().agreed} of {status().total} agreed).
          </Trans>
        </Show>{' '}
      </Show>
    </>
  );
}

function Offers(props: StatusProps): JSX.Element {
  return (
    <>
      <DrawOfferWords {...props} />
      <RematchOfferWords {...props} />
    </>
  );
}

/** After the headline: why a finished game ended, offers, the rating change. */
export function MultiplayerStatusDetail(
  props: StatusProps & {
    /** The rating change is said elsewhere (the result card's own row). */
    readonly withoutRating?: boolean | undefined;
  }
): JSX.Element {
  return (
    <>
      <Show when={props.game.outcome !== 'ongoing'}>
        <Reason game={props.game} />{' '}
      </Show>
      <Offers {...props} />
      <Show when={props.withoutRating !== true}>
        <RatingChange {...props} />
      </Show>
    </>
  );
}

/** What the game did to the person's rating, as its own badge. */
export function MultiplayerRatingChange(props: StatusProps): JSX.Element {
  return <RatingChange {...props} />;
}

export function multiplayerStatusHasDetail(props: StatusProps): boolean {
  const game = props.game;
  if (game.outcome !== 'ongoing') return true;
  if (!props.viewer.participant) return false;
  const draw = drawStatusOf(props).state;
  const rematch = rematchStatusOf(props).state;
  return (
    draw === 'answer' ||
    draw === 'offered' ||
    rematch === 'answer' ||
    rematch === 'offered' ||
    game[`${ownSide(props)}_rating_diff`] != null
  );
}

function drawOfferedToMe(props: StatusProps): boolean {
  return props.viewer.participant && drawStatusOf(props).state === 'answer';
}

const ownClockLow = (props: StatusProps): boolean =>
  props.lowOnTime !== null &&
  props.viewer.participant &&
  props.lowOnTime.side === ownSide(props);

function tone(props: StatusProps): GameTurnPillTone {
  const game = props.game;
  if (ownClockLow(props)) return 'warning';
  if (game.outcome === 'ongoing') return 'neutral';
  const won = props.viewer.participant && game.outcome === ownSide(props);
  return won ? 'success' : 'neutral';
}

function emphasis(props: StatusProps): GameTurnPillEmphasis {
  if (props.game.outcome !== 'ongoing' || !props.viewer.participant)
    return 'neutral';
  if (props.game.turn === props.viewer.myId) return 'yours';
  return awaitingFirstMoves(props) ? 'neutral' : 'thinking';
}

function FirstMoveCountdown(props: StatusProps): JSX.Element {
  const { t } = useLingui();
  const offlineSince = useOfflineSince();
  const cues = useGameCuePort();
  const setupPhase = () => awaitingSetups(props.game);
  const needsMyAction = () =>
    setupPhase()
      ? props.viewer.participant &&
        !setupReadySides(props.game).includes(ownSide(props))
      : props.game.turn === props.viewer.myId;
  return (
    <GameCountdown
      deadline={multiplayerDeadlineMs(props.game)}
      pausedAt={offlineSince()}
      onSecond={(left) => {
        const cue = countdownCue(left);
        if (needsMyAction() && cue !== null) cues.play(cue);
      }}
      label={
        <Show
          when={setupPhase()}
          fallback={
            <Show
              when={props.game.turn === props.viewer.myId}
              fallback={<Trans>Waiting for the first move</Trans>}
            >
              <Trans>Make your first move</Trans>
            </Show>
          }
        >
          <Show
            when={needsMyAction()}
            fallback={<Trans>Waiting for private setup</Trans>}
          >
            <Trans>Finish your setup</Trans>
          </Show>
        </Show>
      }
      labelRoom={[
        t`Waiting for the first move`,
        t`Make your first move`,
        t`Waiting for private setup`,
        t`Finish your setup`,
      ]}
      dataSet={{ testid: 'multiplayer-first-move-countdown' }}
    />
  );
}

const awaitingFirstMoves = (props: StatusProps): boolean =>
  props.game.outcome === 'ongoing' &&
  props.game.clock_at_ms !== null &&
  props.game.paused_at_ms === null &&
  !bothHaveMoved(props.game) &&
  !isDailyTimeControl(props.game.time_control);

/**
 * The headline: a paused game says so first, then whose turn it is or how
 * the game ended, and for a listener a clock that became low on time.
 */
export function MultiplayerStatusTitle(props: StatusProps): JSX.Element {
  return (
    <>
      <Show
        when={
          props.game.outcome === 'ongoing' && props.game.paused_at_ms !== null
        }
      >
        <Text variant="inherit" testId="multiplayer-paused">
          <Show
            when={timeControlOf(props.game.time_control) !== null}
            fallback={<Trans>Multiplayer game is paused.</Trans>}
          >
            <Trans>Multiplayer clocks are paused.</Trans>
          </Show>{' '}
        </Text>
      </Show>
      <Show
        when={props.viewer.participant}
        fallback={<WatcherHeadline {...props} />}
      >
        <PlayerHeadline {...props} />
      </Show>
      <LowOnTimeWords {...props} />
    </>
  );
}

function createTitleWords(props: StatusProps): () => string {
  const turnStatus = useFrameTurnStatus(props);
  const turnName = useShownName(() => props.game.turn);
  return createMemo(() =>
    [
      props.game.outcome,
      String(props.game.paused_at_ms !== null),
      props.game.turn,
      turnName(),
      turnStatus() ?? '',
      props.winnerName,
      props.viewer.participant ? props.viewer.opponentName : '',
      props.lowOnTime?.side ?? '',
    ].join('|')
  );
}

/**
 * Where the game stands, in one line under the board: whose turn, or how it
 * ended and why. It is the screen's live announcement, so a listener hears
 * colour, turn, offers and the result as they change.
 */
export function MultiplayerStatus(props: StatusProps): JSX.Element {
  const titleWords = createTitleWords(props);
  return (
    <GameTurnPill
      live
      emphasis={drawOfferedToMe(props) ? 'yours' : emphasis(props)}
      tone={tone(props)}
      look={
        tone(props) === 'neutral' && !drawOfferedToMe(props) ? 'plain' : 'pill'
      }
      dataSet={{ testid: 'multiplayer-announcement' }}
      title={
        <Show
          when={drawOfferedToMe(props)}
          fallback={
            <Show
              when={awaitingFirstMoves(props)}
              fallback={
                <Show when={titleWords()} keyed>
                  {(_words) => <MultiplayerStatusTitle {...props} />}
                </Show>
              }
            >
              <VisuallyHidden>
                <MultiplayerStatusTitle {...props} />
              </VisuallyHidden>
            </Show>
          }
        >
          <VisuallyHidden>
            <MultiplayerStatusTitle {...props} />{' '}
          </VisuallyHidden>
          <Offers {...props} />
        </Show>
      }
      detail={
        multiplayerStatusHasDetail(props) && !drawOfferedToMe(props) ? (
          <MultiplayerStatusDetail {...props} />
        ) : undefined
      }
      note={
        awaitingFirstMoves(props) ? (
          <FirstMoveCountdown {...props} />
        ) : undefined
      }
    />
  );
}
