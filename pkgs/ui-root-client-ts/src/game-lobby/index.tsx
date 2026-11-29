/** @jsxImportSource @solidjs/web */

import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { For, Show } from 'solid-js';
import { useScreenFocus } from '../screen-focus/index';
import { createScreenSlot } from '../screen-slot';
import { ScrollView } from '../scroll-view/index';
import { SpeechBubble } from '../speech-bubble/index';
import { useLayoutMode } from '../use-layout-mode';
import styles from './game-lobby.module.css';

/** One thing agreed about the game, as a tile on the mode card. */
export type GameModeFact = {
  id: string;
  /** What the fact is (`Clock`). */
  label: JSX.Element;
  /** What it is set to (`10 min + 5 sec`). */
  value: JSX.Element;
  testId?: string | undefined;
};

export type GameModeCardProps = {
  /** The mode, above the game's name (`Game session`, `Ranked match`). */
  eyebrow: JSX.Element;
  /** The game's name: the screen's `h1`. */
  title: JSX.Element;
  /** One or two plain sentences on what is played and how it is won. */
  summary?: JSX.Element | undefined;
  /** What is agreed, at a glance: up to three tiles in one row. */
  facts?: readonly GameModeFact[] | undefined;
  dataSet?: ComponentDataSet | undefined;
};

/**
 * `GameModeCard` -- what is about to be played, at the head of a lobby or a
 * search: the mode over the game's name, a line on the game, and what is
 * agreed (players, clock, rated or not) as a row of tiles. It is as tall
 * as its words and pictures no board, so the choices under it lead. It
 * only reads; nothing on it is pressed.
 *
 * @example
 * ```tsx
 * <GameModeCard
 *   eyebrow="Game session"
 *   title="Connect Four"
 *   summary="Line up four discs in a row before your opponent does."
 *   facts={[{ id: 'clock', label: 'Clock', value: 'Untimed' }]}
 * />
 * ```
 */
export function GameModeCard(props: GameModeCardProps): JSX.Element {
  const summary = createScreenSlot(() => props.summary);
  return (
    <header
      class={styles['mode']}
      {...dataAttrs({ component: 'GameModeCard', ...props.dataSet })}
    >
      <div class={styles['modeWords']}>
        <p class={`text textCaption ${styles['eyebrow']}`}>{props.eyebrow}</p>
        <h1 class="text textTitle min-w-0 max-w-full break-words">
          {props.title}
        </h1>
        <Show when={summary.present()}>
          <p class={`text textBody ${styles['summary']}`}>
            {summary.content()}
          </p>
        </Show>
      </div>
      <Show when={(props.facts?.length ?? 0) > 0}>
        <dl class={styles['facts']}>
          <For each={props.facts}>
            {(fact) => (
              <div class={styles['fact']} data-fact={fact.id}>
                <dt class="text textCaption">{fact.label}</dt>
                <dd
                  class={`text textLabel ${styles['factValue']}`}
                  data-testid={fact.testId}
                >
                  {fact.value}
                </dd>
              </div>
            )}
          </For>
        </dl>
      </Show>
    </header>
  );
}

export type GameOpponentCardProps = {
  /** The opponent's picture, an `Avatar` at 64px. */
  avatar: JSX.Element;
  /** Who it is (`Bot (medium)`). */
  name: JSX.Element;
  /** Under the name: the side it plays. */
  caption?: JSX.Element | undefined;
  /** What the opponent says, in a bubble beside its picture. */
  line?: string | undefined;
  /** How it plays, chosen right on the card (a `GameChoiceGrid`). */
  children?: JSX.Element | undefined;
  dataSet?: ComponentDataSet | undefined;
};

/**
 * `GameOpponentCard` -- who the person is about to play, in a lobby: the
 * opponent's picture with what it says beside it, its name, and the choice
 * of how it plays under them. The opponent is chosen on the card itself,
 * with no screen of its own to open.
 *
 * @example
 * ```tsx
 * <GameOpponentCard
 *   avatar={<Avatar kind="bot" size={64} />}
 *   name="Bot (medium)"
 *   caption="Plays Black"
 *   line="I play a steady game."
 * >
 *   <GameChoiceGrid label="Strength" … />
 * </GameOpponentCard>
 * ```
 */
export function GameOpponentCard(props: GameOpponentCardProps): JSX.Element {
  const caption = createScreenSlot(() => props.caption);
  const choices = createScreenSlot(() => props.children);
  // Under what it says, the name and the side share one line.
  const identity = (): JSX.Element => (
    <div
      class={styles['opponentWords']}
      data-inline={String(props.line !== undefined)}
    >
      <div class="text textLabel min-w-0 break-words">{props.name}</div>
      <Show when={caption.present()}>
        <div class={`text textCaption ${styles['opponentCaption']}`}>
          {caption.content()}
        </div>
      </Show>
    </div>
  );
  return (
    <section
      class={styles['opponent']}
      {...dataAttrs({ component: 'GameOpponentCard', ...props.dataSet })}
    >
      <div class={styles['opponentHead']}>
        <div class={styles['opponentFace']}>{props.avatar}</div>
        <Show when={props.line} fallback={identity()}>
          {(line) => <SpeechBubble text={line()} numberOfLines={1} />}
        </Show>
      </div>
      <Show when={props.line !== undefined}>{identity()}</Show>
      <Show when={choices.present()}>{choices.content()}</Show>
    </section>
  );
}

export type GameLobbyDockProps = {
  /** Where the lobby stands, in one line (`Ready to start.`). */
  status?: JSX.Element | undefined;
  /** The one thing to do next, then at most one quiet alternative. */
  children: JSX.Element;
  dataSet?: ComponentDataSet | undefined;
};

/**
 * `GameLobbyDock` -- the lobby's command, pinned to the foot of the screen
 * (`GameLobbyScreen`'s `dock`): where the lobby stands, then the one thing
 * to do next as a full-width command under the thumb.
 */
export function GameLobbyDock(props: GameLobbyDockProps): JSX.Element {
  const status = createScreenSlot(() => props.status);
  return (
    <div
      class={styles['dockColumn']}
      {...dataAttrs({ component: 'GameLobbyDock', ...props.dataSet })}
    >
      <Show when={status.present()}>
        <div class={styles['dockStatus']}>{status.content()}</div>
      </Show>
      <div class={styles['dockActions']}>{props.children}</div>
    </div>
  );
}

export type GameLobbyScreenProps = {
  /** Stable screen identifier rendered as `data-screen`. */
  screenId: string;
  /** The mode card, then the lobby's sections. They scroll under the dock. */
  children: JSX.Element;
  /** A `GameLobbyDock`: stays at the foot of the screen. */
  dock?: JSX.Element | undefined;
  dataSet?: ComponentDataSet | undefined;
};

/**
 * `GameLobbyScreen` -- a game's lobby inside a host's chrome: one column at
 * a menu's measure that scrolls, over a dock that never does. The command
 * that moves the lobby on (get ready, start, find an opponent) is always in
 * the same place, however long the roster above it grows. On a wide host
 * the dock closes the column instead, right under the lobby, so the
 * command is never a pane's height away from what it acts on.
 *
 * @example
 * ```tsx
 * <GameLobbyScreen
 *   screenId="game-session-setup"
 *   dock={<GameLobbyDock status="Ready to start.">…</GameLobbyDock>}
 * >
 *   <GameModeCard … />
 *   <MenuSection title="Players">…</MenuSection>
 * </GameLobbyScreen>
 * ```
 */
export function GameLobbyScreen(props: GameLobbyScreenProps): JSX.Element {
  const mode = useLayoutMode();
  const dock = createScreenSlot(() => props.dock);
  let root: HTMLDivElement | undefined;
  useScreenFocus(
    () => root,
    () => props.screenId
  );
  return (
    <div
      ref={(el) => {
        root = el;
      }}
      class={styles['screen']}
      data-wide={String(mode() === 'wide')}
      {...dataAttrs({
        component: 'GameLobbyScreen',
        ...props.dataSet,
        screen: props.screenId,
      })}
    >
      <ScrollView
        grow
        self="stretch"
        width="full"
        paddingX={mode() === 'wide' ? undefined : 'lg'}
        paddingTop="sm"
        paddingBottom="xl"
        gap="lg"
        measure="menu"
        // On desktop the lobby starts on the frame column's edge, where
        // every screen's content starts; a phone or tablet centres it.
        measureAlign={mode() === 'wide' ? 'start' : 'center'}
      >
        {props.children}
      </ScrollView>
      <Show when={dock.present()}>
        <footer class={styles['dock']} data-inset={String(mode() !== 'wide')}>
          {dock.content()}
        </footer>
      </Show>
    </div>
  );
}
