import type { GameSessionInput } from '@libs/game-session-shared-ts/game-session-choice';
import {
  GameLobbyDock,
  GameLobbyScreen,
} from '@pkgs/game-ui-client-ts/game-lobby';
import { GameActions } from '@pkgs/game-ui-client-ts/game-section';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { EmbeddedScreen } from '@pkgs/ui-root-client-ts/embedded-screen';
import { MutationModal } from '@pkgs/ui-root-client-ts/mutation-modal';
import { ScreenIntro } from '@pkgs/ui-root-client-ts/screen-intro';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { ToastStack } from '@pkgs/ui-root-client-ts/toast-stack';
import type { JSX } from '@solidjs/web';
import { type Accessor, createSignal, Show } from 'solid-js';
import {
  FrameConnectionView,
  FrameErrorView,
  FrameStatusView,
} from './game-frame-status-view';
import type { GameSessionScreenViewProps } from './game-session-screen-view';

type Choose = (input: GameSessionInput) => Promise<void>;

export type FrameConfirmOperation = 'cancel' | 'resign';

export type FrameConfirm = {
  readonly asked: Accessor<AskedConfirm | null>;
  readonly ask: (operation: FrameConfirmOperation) => void;
  readonly close: () => void;
};

export function createFrameConfirm(): FrameConfirm {
  const [asked, setAsked] = createSignal<AskedConfirm | null>(null);
  let presses = 0;
  return {
    asked,
    ask: (operation) => {
      presses += 1;
      setAsked({ operation, session: presses });
    },
    close: () => setAsked(null),
  };
}

type AskedConfirm = {
  readonly operation: FrameConfirmOperation;
  readonly session: number;
};

function ConfirmTitle(props: {
  readonly operation: FrameConfirmOperation;
}): JSX.Element {
  return (
    <Show
      when={props.operation === 'cancel'}
      fallback={<Trans>Resign game</Trans>}
    >
      <Trans>Cancel game</Trans>
    </Show>
  );
}

function ResignMessage(props: {
  readonly drawnByResigning: boolean | undefined;
}): JSX.Element {
  return (
    <Show
      when={props.drawnByResigning === true}
      fallback={
        <Trans>
          You lose this game. Its moves stay in the space's history.
        </Trans>
      }
    >
      <Trans>The round will end in a draw for all players.</Trans>
    </Show>
  );
}

function CancelMessage(props: {
  readonly beforeGame: boolean | undefined;
}): JSX.Element {
  return (
    <Show
      when={props.beforeGame === true}
      fallback={<Trans>The game ends for everyone, with no result.</Trans>}
    >
      <Trans>Nobody has played yet. The game is called off for everyone.</Trans>
    </Show>
  );
}

function ConfirmModal(props: {
  readonly confirm: FrameConfirm;
  readonly asked: AskedConfirm;
  readonly onChoose: Choose;
  readonly beforeGame: boolean | undefined;
  readonly drawnByResigning: boolean | undefined;
}): JSX.Element {
  const cancelling = (): boolean => props.asked.operation === 'cancel';
  return (
    <MutationModal
      visible
      onClose={() => props.confirm.close()}
      title={<ConfirmTitle operation={props.asked.operation} />}
      message={
        <Show
          when={cancelling()}
          fallback={<ResignMessage drawnByResigning={props.drawnByResigning} />}
        >
          <CancelMessage beforeGame={props.beforeGame} />
        </Show>
      }
      cancelLabel={
        <Show when={cancelling()} fallback={<Trans>Keep playing</Trans>}>
          <Trans>Keep the game</Trans>
        </Show>
      }
      operation={() => props.onChoose({ operation: props.asked.operation })}
      submitLabel={<ConfirmTitle operation={props.asked.operation} />}
      variant="destructive"
      successTitle={<Trans>Game finished</Trans>}
      submitDataSet={{
        testid: `game-session-${props.asked.operation}-confirm`,
      }}
      dismissDataSet={{
        testid: `game-session-${props.asked.operation}-done`,
      }}
    />
  );
}

/** Resigning or cancelling, confirmed: over whichever place is shown. */
export function FrameConfirmDialog(props: {
  readonly confirm: FrameConfirm;
  readonly onChoose: Choose;
  /** Still set up, nobody has played: cancelling says so, not "no result". */
  readonly beforeGame?: boolean | undefined;
  /** More than two sides: a resignation ends the game as a draw, with no loser. */
  readonly drawnByResigning?: boolean | undefined;
}): JSX.Element {
  return (
    <Show when={props.confirm.asked()} keyed>
      {(asked) => (
        <ConfirmModal
          confirm={props.confirm}
          asked={asked}
          onChoose={props.onChoose}
          beforeGame={props.beforeGame}
          drawnByResigning={props.drawnByResigning}
        />
      )}
    </Show>
  );
}

/** What every place says first: the connection, then a refused choice. */
export function FrameNoticesView(
  props: Pick<GameSessionScreenViewProps, 'connection' | 'error'> & {
    /** Before any game: the notice speaks of starting one, not of moves. */
    readonly beforeGame?: boolean | undefined;
  }
): JSX.Element {
  return (
    <>
      <FrameConnectionView
        connection={props.connection}
        beforeGame={props.beforeGame}
      />
      <FrameErrorView text={props.error} />
    </>
  );
}

function FramePageNoticesView(
  props: Pick<GameSessionScreenViewProps, 'connection' | 'error'> & {
    readonly beforeGame?: boolean | undefined;
  }
): JSX.Element {
  return (
    <>
      <FrameConnectionView
        connection={props.connection}
        beforeGame={props.beforeGame}
      />
      <ToastStack placement="above-actions">
        <FrameErrorView text={props.error} />
      </ToastStack>
    </>
  );
}

function PlaceContent(
  props: Pick<
    GameSessionScreenViewProps,
    'connection' | 'error' | 'status' | 'phase' | 'place'
  > & { readonly children: JSX.Element }
): JSX.Element {
  return (
    <StackVertical
      gap="lg"
      testId="game-session-content"
      dataSet={{
        component: 'GameSessionContent',
        phase: props.phase,
        place: props.place.screen,
      }}
    >
      <FramePageNoticesView connection={props.connection} error={props.error} />
      {props.children}
      <FrameStatusView status={props.status} spokenOnly />
    </StackVertical>
  );
}

function PlaceBackDock(props: {
  readonly back: JSX.Element;
  readonly onClose?: (() => void) | undefined;
}): JSX.Element {
  return (
    <GameLobbyDock>
      <Button
        title={props.back}
        variant="outline"
        intent="neutral"
        onClick={() => props.onClose?.()}
        dataSet={{ testid: 'game-session-place-back' }}
      />
    </GameLobbyDock>
  );
}

/**
 * A place of the game session with no board: a hub, a choice or a form, one
 * column at a menu's measure. It opens with the frame's notices and ends
 * with the game's line for a listener, so every place says where the game
 * stands.
 */
export function FramePlacePage(
  props: Pick<
    GameSessionScreenViewProps,
    'connection' | 'error' | 'status' | 'phase' | 'place'
  > & {
    /** `game-session-${place}`. */
    readonly screenId: string;
    /** Omit when the place opens with its own title (a mode card). */
    readonly title?: JSX.Element | undefined;
    readonly subtitle?: JSX.Element | undefined;
    /**
     * The words of the way back to where this place was opened from
     * (`Back to setup`), at the page's foot: the host's bar names the
     * space, not the game, so the page says it itself.
     */
    readonly back?: JSX.Element | undefined;
    readonly onClose?: (() => void) | undefined;
    readonly children: JSX.Element;
  }
): JSX.Element {
  return (
    <Show
      when={props.back}
      fallback={
        <EmbeddedScreen
          screenId={props.screenId}
          title={props.title}
          subtitle={props.subtitle}
        >
          <PlaceContent {...props} />
        </EmbeddedScreen>
      }
    >
      {(back) => (
        <GameLobbyScreen
          screenId={props.screenId}
          dock={<PlaceBackDock back={back()} onClose={props.onClose} />}
        >
          <PlaceContent
            connection={props.connection}
            error={props.error}
            status={props.status}
            phase={props.phase}
            place={props.place}
          >
            <ScreenIntro title={props.title} subtitle={props.subtitle} />
            {props.children}
          </PlaceContent>
        </GameLobbyScreen>
      )}
    </Show>
  );
}

/**
 * The lobby's page: the same column as any place, its body opening with the
 * game's mode card, over a dock that keeps the lobby's one command at the
 * foot of the screen however long the roster grows.
 */
export function FrameLobbyPage(
  props: Pick<
    GameSessionScreenViewProps,
    'connection' | 'error' | 'status' | 'phase' | 'place'
  > & {
    /** `game-session-${place}`. */
    readonly screenId: string;
    /** Omit for a lobby with no one command (before any game). */
    readonly dock?: JSX.Element | undefined;
    /** As a place's (`FramePlacePage`): the way back, at the page's foot. */
    readonly back?: JSX.Element | undefined;
    readonly onClose?: (() => void) | undefined;
    readonly children: JSX.Element;
  }
): JSX.Element {
  return (
    <GameLobbyScreen
      screenId={props.screenId}
      dock={props.dock}
      measure={props.place.screen === 'private-setup' ? 'full' : 'menu'}
    >
      <StackVertical
        gap="lg"
        testId="game-session-content"
        dataSet={{
          component: 'GameSessionContent',
          phase: props.phase,
          place: props.place.screen,
        }}
      >
        <FramePageNoticesView
          connection={props.connection}
          error={props.error}
          beforeGame={props.phase === 'none' || props.phase === 'configuring'}
        />
        {props.children}
        <Show when={props.back}>
          {(back) => (
            <GameActions sizing="fill">
              <Button
                title={back()}
                variant="outline"
                intent="neutral"
                onClick={() => props.onClose?.()}
                dataSet={{ testid: 'game-session-place-back' }}
              />
            </GameActions>
          )}
        </Show>
        <FrameStatusView status={props.status} spokenOnly />
      </StackVertical>
    </GameLobbyScreen>
  );
}
