import {
  DenialSurfaceView,
  type DenialView,
} from '@libs/permissions-client-ts/denial-surface-view';
import { useSpaceSessionStatus } from '@pkgs/space-ui-client-ts/space-shell';
import { EmbeddedScreen } from '@pkgs/ui-root-client-ts/embedded-screen';
import type { JSX } from '@solidjs/web';
import {
  createEffect,
  createSignal,
  Match,
  onCleanup,
  Show,
  Switch,
} from 'solid-js';
import { FrameMovesPlace } from './game-frame-moves-view';
import { FrameResultPlace } from './game-frame-result-place-view';
import { createFrameConfirm, FrameConfirmDialog } from './game-frame-shell';
import { withStableTable } from './game-frame-stable-table';
import type { FramePhase, FrameSetup } from './game-frame-view-types';
import type {
  FramePlaceProps,
  FramePlayProps,
  GameSessionScreenViewProps,
} from './game-session-screen-view';

export function SessionDenial(props: {
  mode: FramePlaceProps['mode'];
  title: JSX.Element;
  denial: DenialView;
}): JSX.Element {
  return (
    <EmbeddedScreen
      screenId={
        props.mode === 'vs-bot' ? 'play-bots-denied' : 'play-friend-denied'
      }
      title={props.title}
    >
      <DenialSurfaceView denial={props.denial} />
    </EmbeddedScreen>
  );
}

export type SessionPages = {
  readonly mode: FramePlaceProps['mode'];
  /** Setup before any game. */
  readonly Entry: (props: FramePlaceProps) => JSX.Element;
  /** Setup once a game is being set up. */
  readonly Setup: (
    props: FramePlaceProps & { readonly setup: FrameSetup }
  ) => JSX.Element;
  /** Play while the game is under way. */
  readonly Stage: (props: FramePlayProps) => JSX.Element;
};

export function framePlays(phase: FramePhase): boolean {
  return phase === 'active' || phase === 'completed' || phase === 'cancelled';
}

function SessionSetup(props: FramePlaceProps & SessionPages): JSX.Element {
  return (
    <Show
      when={props.phase === 'configuring' ? props.setup : null}
      fallback={<props.Entry {...props} />}
    >
      {(setup) => <props.Setup {...props} setup={setup()} />}
    </Show>
  );
}

function SessionPlay(
  props: FramePlaceProps & SessionPages & { readonly confirming: boolean }
): JSX.Element {
  const [moves, setMoves] = createSignal(false);
  const showMoves = (shown: boolean): void => {
    setMoves(shown);
    props.onReviewing?.(shown);
  };
  const closeMoves = (): void => {
    showMoves(false);
    props.onReturnLive();
  };
  onCleanup(() => {
    props.onReviewing?.(false);
    props.onReturnLive();
  });
  return (
    <Switch>
      <Match when={moves() ? props.record : null}>
        {(record) => (
          <FrameMovesPlace {...props} record={record()} onClose={closeMoves} />
        )}
      </Match>
      <Match when={props.phase === 'active'}>
        <props.Stage {...props} onOpenMoves={() => showMoves(true)} />
      </Match>
      <Match when={framePlays(props.phase)}>
        <FrameResultPlace
          {...props}
          onOpenMoves={() => showMoves(true)}
          confirming={props.confirming}
        />
      </Match>
    </Switch>
  );
}

/** Setup or Play, from the game's phase alone, with shared denial and confirmation controls. */
export function SessionScreenView(
  props: GameSessionScreenViewProps & SessionPages
): JSX.Element {
  const confirm = props.confirm ?? createFrameConfirm();
  const device = useSpaceSessionStatus();
  createEffect(
    () => device?.readOnly,
    (locked) => {
      if (locked) confirm.close();
    }
  );
  const stable = withStableTable(props);
  return (
    <>
      <Show
        when={props.denial}
        fallback={
          <Show
            when={framePlays(props.phase)}
            fallback={<SessionSetup {...stable} onConfirm={confirm.ask} />}
          >
            <SessionPlay
              {...stable}
              onConfirm={confirm.ask}
              confirming={confirm.asked() !== null}
            />
          </Show>
        }
      >
        {(denial) => (
          <SessionDenial
            mode={props.mode}
            title={props.title}
            denial={denial()}
          />
        )}
      </Show>
      <Show when={props.confirm === undefined}>
        <FrameConfirmDialog
          confirm={confirm}
          onChoose={props.onChoose}
          beforeGame={props.phase === 'configuring'}
          drawnByResigning={props.sides.length > 2}
        />
      </Show>
    </>
  );
}
