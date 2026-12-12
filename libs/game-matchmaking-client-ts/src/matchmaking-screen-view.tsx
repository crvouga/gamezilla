import type { DenialView } from '@libs/permissions-client-ts/denial-surface-view';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { MutationModal } from '@pkgs/ui-root-client-ts/mutation-modal';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { createSignal, Match, Show, Switch } from 'solid-js';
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
import { MultiplayerMovesView } from './multiplayer-moves-view';
import {
  MultiplayerNotices,
  MultiplayerOfflineLine,
} from './multiplayer-notices';
import type { MultiplayerPlaceFrame } from './multiplayer-place-frame';
import type { MultiplayerRatingView } from './multiplayer-ratings';
import type { MultiplayerResultShown } from './multiplayer-result-card';
import { MultiplayerResultView } from './multiplayer-result-view';
import { MultiplayerSearchingView } from './multiplayer-searching-view';
import { MultiplayerStatusView } from './multiplayer-status-view';
import type {
  MultiplayerSearchView,
  MultiplayerSearchYou,
} from './multiplayer-waiting';
import {
  type MultiplayerStage,
  multiplayerPlaying,
} from './use-multiplayer-stage';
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
  /** That confirmation was asked by Back, on the way off the game. */
  readonly leaving?: boolean | undefined;
  /** The game seats more than two: resigning draws the round for everyone. */
  readonly manyPlayers: boolean;
  /** Carries out the confirmed command. */
  readonly onConfirm: () => Promise<void>;
  readonly onCloseConfirm: () => void;
};

type Props = MatchmakingScreenViewProps;

/** The resign and abort confirmation, which outlives the screen under it. */
export function MatchmakingConfirmView(props: Props): JSX.Element {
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
      submitLabel={
        <Show when={props.leaving} fallback={<Trans>Confirm</Trans>}>
          <Show
            when={props.confirming === 'abort'}
            fallback={<Trans>Resign game</Trans>}
          >
            <Trans>Abort game</Trans>
          </Show>
        </Show>
      }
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
      submitDataSet={{
        testid: props.leaving ? 'game-back-confirm' : 'multiplayer-confirm',
      }}
      dismissDataSet={{ testid: 'multiplayer-dismiss' }}
      cancelDataSet={{
        testid: props.leaving ? 'game-back-stay' : 'multiplayer-cancel',
      }}
      errorDataSet={{ testid: 'multiplayer-confirm-error' }}
    />
  );
}

const STAGES_WITH_THEIR_OWN_ALERT_STACK: ReadonlySet<MultiplayerStage> =
  new Set<MultiplayerStage>(['setup', 'playing', 'finished']);

function frameOf(props: Props): MultiplayerPlaceFrame {
  return {
    get stage() {
      return props.stage;
    },
    get clock() {
      return props.game?.timeControl;
    },
    get target() {
      return props.game?.target;
    },
    get notices() {
      return (
        <MultiplayerNotices
          denial={props.commandDenial}
          error={props.stage === 'playing' ? null : props.error}
          online={props.online}
          searching={props.stage === 'searching'}
          docked={props.stage === 'idle' && props.returnTo === undefined}
          playing={props.stage === 'playing'}
          inGame={STAGES_WITH_THEIR_OWN_ALERT_STACK.has(props.stage)}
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
      onChooseTimeControl={props.onChooseTimeControl}
      onFind={props.onFind}
      returnTo={props.returnTo}
      onReturn={props.onReturn}
      gamesLeft={props.gamesLeft}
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

type Sheet = 'commands' | 'moves' | null;

function GameSheets(
  props: Props & {
    readonly game: MultiplayerGameView;
    readonly sheet: Sheet;
    readonly onSheet: (sheet: Sheet) => void;
  }
): JSX.Element {
  return (
    <Switch>
      <Match when={props.sheet === 'commands'}>
        <MultiplayerCommandsView
          {...frameOf(props)}
          game={props.game}
          commands={props.commands}
          onMoves={() => props.onSheet('moves')}
          onClose={() => props.onSheet(null)}
          onBrowse={props.onLeave}
          offline={!props.online}
        />
      </Match>
      <Match when={props.sheet === 'moves'}>
        <MultiplayerMovesView
          game={props.game}
          commands={props.commands}
          onClose={() => props.onSheet(null)}
        />
      </Match>
    </Switch>
  );
}

function PrivateSetupPlace(
  props: Props & { readonly game: MultiplayerGameView }
): JSX.Element {
  const [sheet, setSheet] = createSignal<Sheet>(null);
  return (
    <>
      <MatchmakingPrivateSetupView
        {...frameOf(props)}
        title={props.title}
        setup={props.setup}
        board={props.board}
        status={props.status}
        game={props.game}
        onMenu={() => setSheet('commands')}
      />
      <GameSheets {...props} sheet={sheet()} onSheet={setSheet} />
    </>
  );
}

function PlayPlace(
  props: Props & { readonly game: MultiplayerGameView }
): JSX.Element {
  const [sheet, setSheet] = createSignal<Sheet>(null);
  return (
    <>
      <MatchmakingStageView
        menuOpen={sheet() === 'commands'}
        movesOpen={sheet() === 'moves'}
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
        game={props.game}
        commands={props.commands}
        onMenu={() => setSheet('commands')}
        onMoves={() => setSheet('moves')}
        offline={!props.online}
      />
      <GameSheets {...props} sheet={sheet()} onSheet={setSheet} />
    </>
  );
}

function ResultPlace(
  props: Props & { readonly game: MultiplayerGameView }
): JSX.Element {
  const [sheet, setSheet] = createSignal<Sheet>(null);
  return (
    <>
      <MultiplayerResultView
        {...frameOf(props)}
        title={props.title}
        board={props.board}
        result={
          props.confirming === null && sheet() === null
            ? props.result
            : undefined
        }
        game={props.game}
        commands={props.commands}
        online={props.online}
        onMoves={() => setSheet('moves')}
        movesOpen={sheet() === 'moves'}
      />
      <GameSheets {...props} sheet={sheet()} onSheet={setSheet} />
    </>
  );
}

/**
 * The setup of finding an opponent: why there is nothing to do yet
 * (loading, unavailable, denied), or the search's own setup.
 */
export function MatchmakingSetupView(props: Props): JSX.Element {
  return (
    <Show when={props.stage === 'idle'} fallback={<StatusPlace {...props} />}>
      <FindPlace {...props} />
    </Show>
  );
}

/**
 * Playing: the search under way, the matched game's private setup, play,
 * or how it ended. The commands and the moves are sheets over the board,
 * forgotten once closed.
 */
export function MatchmakingPlayView(props: Props): JSX.Element {
  return (
    <Switch>
      <Match when={props.stage === 'searching'}>
        <SearchingPlace {...props} />
      </Match>
      <Match when={props.game}>
        {(game) => (
          <Switch>
            <Match when={props.stage === 'setup'}>
              <PrivateSetupPlace {...props} game={game()} />
            </Match>
            <Match when={props.stage === 'playing'}>
              <PlayPlace {...props} game={game()} />
            </Match>
            <Match when={props.stage === 'finished'}>
              <ResultPlace {...props} game={game()} />
            </Match>
          </Switch>
        )}
      </Match>
    </Switch>
  );
}

/** Setup or Play, as the stage says, with the confirmation: for stories and tests. */
export function MatchmakingScreenView(props: Props): JSX.Element {
  return (
    <>
      <Show
        when={multiplayerPlaying(props.stage)}
        fallback={<MatchmakingSetupView {...props} />}
      >
        <MatchmakingPlayView {...props} />
      </Show>
      <MatchmakingConfirmView {...props} />
    </>
  );
}
