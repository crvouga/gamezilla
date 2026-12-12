import type { DenialView } from '@libs/permissions-client-ts/denial-surface-view';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { MutationModal } from '@pkgs/ui-root-client-ts/mutation-modal';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { Match, Show, Switch } from 'solid-js';
import {
  type MatchedGamesLeftView,
  MatchmakingHomeView,
  type MultiplayerFindChoice,
} from './matchmaking-home-view';
import { MatchmakingPrivateSetupView } from './matchmaking-private-setup-view';
import { MatchmakingStageView } from './matchmaking-stage-view';
import { MultiplayerCommandsView } from './multiplayer-commands-view';
import type {
  MultiplayerConfirm,
  MultiplayerGameCommands,
  MultiplayerGameView,
} from './multiplayer-game-view';
import { MultiplayerGuideView } from './multiplayer-guide-view';
import { MultiplayerMovesView } from './multiplayer-moves-view';
import {
  MultiplayerNotices,
  MultiplayerOfflineLine,
} from './multiplayer-notices';
import type { MultiplayerPlaceFrame } from './multiplayer-place-frame';
import type { MultiplayerPlace, MultiplayerStage } from './multiplayer-places';
import type { MultiplayerRatingView } from './multiplayer-ratings';
import { MultiplayerRatingsView } from './multiplayer-ratings-view';
import type { MultiplayerResultShown } from './multiplayer-result-card';
import { MultiplayerResultView } from './multiplayer-result-view';
import { MultiplayerSearchingView } from './multiplayer-searching-view';
import { MultiplayerStatusView } from './multiplayer-status-view';
import { MultiplayerTimeControlView } from './multiplayer-time-control-view';
import type {
  MultiplayerSearchView,
  MultiplayerSearchYou,
} from './multiplayer-waiting';
import type { UnfinishedGame } from './use-unfinished-game';

export type MultiplayerBoardSlot = (slots: {
  information: JSX.Element;
  setup?: JSX.Element;
  feedback?: JSX.Element;
}) => JSX.Element;

export type MatchmakingScreenViewProps = {
  readonly title: string;
  /** How the game is won, in one sentence, where the game says. */
  readonly goal?: string | undefined;
  /** Where the search and the game stand; see `multiplayerStageOf`. */
  readonly stage: MultiplayerStage;
  /** The small screen this device shows within the stage. */
  readonly place: MultiplayerPlace;
  /** Shows another of the stage's places. */
  readonly onOpen: (place: MultiplayerPlace) => void;
  /** One step back within the stage: to the place behind this one. */
  readonly onBack: () => void;
  /** Leaves finding an opponent for the game's choices. */
  readonly onLeave: () => void;
  /** Set in the `denied` stage: why, and the way forward. */
  readonly denial?: DenialView | undefined;
  /** A command the person may not give, such as finishing their current game first. */
  readonly commandDenial?: DenialView | undefined;
  /** A refused command, in words. */
  readonly error: string | null;
  readonly online: boolean;
  /** What a new search is for, at the time control this device chose. */
  readonly find: MultiplayerFindChoice;
  readonly onChooseTimeControl: (timeControl: string) => void;
  /** Starts a search, at the chosen time control when the game is timed. */
  readonly onFind: (timeControl: string | undefined) => Promise<void>;
  /** The person's unfinished game, offered in place of the search's command. */
  readonly returnTo?: UnfinishedGame | undefined;
  /** Goes back to that game's board. */
  readonly onReturn?: (() => void) | undefined;
  /** Today's matched games left, once few are, with the way to unlimited. */
  readonly gamesLeft?: MatchedGamesLeftView | undefined;
  /** The search under way; set in the `searching` stage. */
  readonly search: MultiplayerSearchView | null;
  readonly onStop: () => Promise<void>;
  /** Who is searching, as their own seat shows them. */
  readonly you?: MultiplayerSearchYou | undefined;
  readonly ratings: readonly MultiplayerRatingView[];
  /** The matched game; set in the `setup`, `playing` and `finished` stages. */
  readonly game: MultiplayerGameView | null;
  readonly commands: MultiplayerGameCommands;
  /** The matched game's seats around its board. */
  readonly board?: MultiplayerBoardSlot | undefined;
  /** The one line that says where the matched game stands. */
  readonly status?: JSX.Element;
  /** The person's own private setup for the matched game. */
  readonly setup?: JSX.Element;
  /** How the matched game ended, for the result card. */
  readonly result?: MultiplayerResultShown | undefined;
  /** The confirmation open now, if any. */
  readonly confirming: MultiplayerConfirm | null;
  /** The game seats more than two: resigning draws the round for everyone. */
  readonly manyPlayers: boolean;
  /** Carries out the confirmed command. */
  readonly onConfirm: () => Promise<void>;
  readonly onCloseConfirm: () => void;
};

type Props = MatchmakingScreenViewProps;

function ConfirmModal(props: Props): JSX.Element {
  return (
    <MutationModal
      visible={props.confirming !== null}
      onClose={() => props.onCloseConfirm()}
      title={
        <Show
          when={props.confirming === 'abort'}
          fallback={<Trans>Resign multiplayer game?</Trans>}
        >
          <Trans>Abort the multiplayer game?</Trans>
        </Show>
      }
      message={
        <Switch fallback={<Trans>Your opponent will win this game.</Trans>}>
          <Match when={props.confirming === 'abort'}>
            <Trans>The game ends with no result and no rating change.</Trans>
          </Match>
          <Match when={props.manyPlayers}>
            <Trans>The round will end in a draw for all players.</Trans>
          </Match>
        </Switch>
      }
      operation={() => props.onConfirm()}
      submitLabel={<Trans>Confirm</Trans>}
      cancelLabel={<Trans>Keep playing</Trans>}
      successTitle={
        <Show
          when={props.confirming === 'abort'}
          fallback={<Trans>Game resigned</Trans>}
        >
          <Trans>Game aborted</Trans>
        </Show>
      }
      variant="destructive"
      submitDataSet={{ testid: 'multiplayer-confirm' }}
      dismissDataSet={{ testid: 'multiplayer-dismiss' }}
      cancelDataSet={{ testid: 'multiplayer-cancel' }}
      errorDataSet={{ testid: 'multiplayer-confirm-error' }}
    />
  );
}

const SCREENS_WITH_THEIR_OWN_ALERT_STACK: ReadonlySet<
  MultiplayerPlace['screen']
> = new Set<MultiplayerPlace['screen']>([
  'private-setup',
  'stage',
  'commands',
  'moves',
  'result',
]);

function frameOf(props: Props): MultiplayerPlaceFrame {
  return {
    get stage() {
      return props.stage;
    },
    get place() {
      return props.place;
    },
    get clock() {
      return props.game?.timeControl;
    },
    get target() {
      return props.game?.target;
    },
    get notices() {
      const onBoard =
        props.stage === 'playing' &&
        (props.place.screen === 'stage' || props.place.screen === 'commands');
      return (
        <MultiplayerNotices
          denial={props.commandDenial}
          error={onBoard ? null : props.error}
          online={props.online}
          searching={props.stage === 'searching'}
          docked={props.place.screen === 'home' && props.returnTo === undefined}
          playing={
            props.stage === 'playing' &&
            (props.place.screen === 'stage' ||
              props.place.screen === 'commands')
          }
          inGame={SCREENS_WITH_THEIR_OWN_ALERT_STACK.has(props.place.screen)}
        />
      );
    },
  };
}

function StatusPlace(props: Props): JSX.Element {
  return (
    <MultiplayerStatusView
      {...frameOf(props)}
      title={props.title}
      denial={props.denial}
      onLeave={props.onLeave}
    />
  );
}

function FindPlace(props: Props): JSX.Element {
  return (
    <MatchmakingHomeView
      {...frameOf(props)}
      title={props.title}
      goal={props.goal}
      find={props.find}
      findRefused={props.commandDenial !== undefined || !props.online}
      offline={!props.online}
      forward={props.online ? props.commandDenial?.action : undefined}
      denial={props.returnTo === undefined ? props.commandDenial : undefined}
      ratings={props.ratings}
      onOpen={props.onOpen}
      onFind={props.onFind}
      returnTo={props.returnTo}
      onReturn={props.onReturn}
      gamesLeft={props.gamesLeft}
    />
  );
}

function TimeControlPlace(props: Props): JSX.Element {
  return (
    <MultiplayerTimeControlView
      {...frameOf(props)}
      timeControl={props.find.timeControl}
      ratings={props.ratings}
      onChoose={(timeControl) => {
        props.onChooseTimeControl(timeControl);
        props.onBack();
      }}
    />
  );
}

function SearchingPlace(props: Props): JSX.Element {
  return (
    <Show when={props.search}>
      {(search) => (
        <MultiplayerSearchingView
          {...frameOf(props)}
          search={search()}
          you={props.you}
          onStop={props.onStop}
          offline={!props.online}
        />
      )}
    </Show>
  );
}

function PrivateSetupPlace(props: Props): JSX.Element {
  return (
    <Show when={props.game}>
      {(game) => (
        <MatchmakingPrivateSetupView
          {...frameOf(props)}
          title={props.title}
          setup={props.setup}
          board={props.board}
          status={props.status}
          game={game()}
          onOpen={props.onOpen}
        />
      )}
    </Show>
  );
}

function PlayPlace(props: Props): JSX.Element {
  return (
    <Show when={props.game}>
      {(game) => (
        <MatchmakingStageView
          menuOpen={props.place.screen === 'commands'}
          onBrowse={props.onLeave}
          {...frameOf(props)}
          title={props.title}
          board={props.board}
          actionFeedback={
            <Show when={props.error}>
              {(reason) => (
                <P
                  variant="caption"
                  tone="secondary"
                  role="status"
                  testId="multiplayer-error"
                >
                  <Trans>That didn't go through.</Trans> {reason()}
                </P>
              )}
            </Show>
          }
          status={
            <Show when={props.online} fallback={<MultiplayerOfflineLine />}>
              {props.status}
            </Show>
          }
          game={game()}
          commands={props.commands}
          onOpen={props.onOpen}
          offline={!props.online}
        />
      )}
    </Show>
  );
}

function CommandsPlace(props: Props): JSX.Element {
  return (
    <Show when={props.game}>
      {(game) => (
        <MultiplayerCommandsView
          {...frameOf(props)}
          game={game()}
          commands={props.commands}
          onOpen={props.onOpen}
          onBack={props.onBack}
          onBrowse={props.onLeave}
          offline={!props.online}
        />
      )}
    </Show>
  );
}

function MovesPlace(props: Props): JSX.Element {
  return (
    <Show when={props.game}>
      {(game) => (
        <MultiplayerMovesView
          {...frameOf(props)}
          title={props.title}
          board={props.board}
          status={props.status}
          game={game()}
          commands={props.commands}
        />
      )}
    </Show>
  );
}

function ResultPlace(props: Props): JSX.Element {
  return (
    <Show when={props.game}>
      {(game) => (
        <MultiplayerResultView
          {...frameOf(props)}
          title={props.title}
          board={props.board}
          result={props.confirming === null ? props.result : undefined}
          game={game()}
          commands={props.commands}
          online={props.online}
          onOpen={props.onOpen}
          onLeave={props.onLeave}
        />
      )}
    </Show>
  );
}

function Places(props: Props): JSX.Element {
  return (
    <Switch>
      <Match when={props.place.screen === 'status'}>
        <StatusPlace {...props} />
      </Match>
      <Match when={props.place.screen === 'home'}>
        <FindPlace {...props} />
      </Match>
      <Match when={props.place.screen === 'time-control'}>
        <TimeControlPlace {...props} />
      </Match>
      <Match when={props.place.screen === 'ratings'}>
        <MultiplayerRatingsView {...frameOf(props)} ratings={props.ratings} />
      </Match>
      <Match when={props.place.screen === 'guide'}>
        <MultiplayerGuideView {...frameOf(props)} />
      </Match>
      <Match when={props.place.screen === 'searching'}>
        <SearchingPlace {...props} />
      </Match>
      <Match
        when={
          props.place.screen === 'private-setup' ||
          (props.stage === 'setup' && props.place.screen === 'commands')
        }
      >
        <PrivateSetupPlace {...props} />
        <Show when={props.place.screen === 'commands'}>
          <CommandsPlace {...props} />
        </Show>
      </Match>
      <Match
        when={
          props.place.screen === 'stage' || props.place.screen === 'commands'
        }
      >
        <PlayPlace {...props} />
        <Show when={props.place.screen === 'commands'}>
          <CommandsPlace {...props} />
        </Show>
      </Match>
      <Match when={props.place.screen === 'moves'}>
        <MovesPlace {...props} />
      </Match>
      <Match when={props.place.screen === 'result'}>
        <ResultPlace {...props} />
      </Match>
    </Switch>
  );
}

/**
 * Finding an opponent for a game and playing the matched game,
 * presentational: one small screen at a time, chosen by the `stage` the
 * search and the game stand in and the `place` this device opened within
 * it (`MULTIPLAYER_PLACES`). Before a game: why there is nothing to do,
 * the search's hub with its clock, ratings and guide one row away, and the
 * wait. With a game: its private setup, play on the live position, its
 * commands, its moves and its result. The connection and refusal notices show on every
 * place, and the resign and abort confirmation belongs to this shell, so
 * both outlive the place under them. The board, its status line and the
 * private setup are slots; `MultiplayerScreen` wires it all to matchmaking.
 */
export function MatchmakingScreenView(props: Props): JSX.Element {
  return (
    <>
      <Places {...props} />
      <ConfirmModal {...props} />
    </>
  );
}
