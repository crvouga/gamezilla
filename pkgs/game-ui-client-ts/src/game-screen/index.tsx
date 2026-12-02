import {
  EmbeddedScreen,
  type EmbeddedScreenProps,
} from '@pkgs/ui-root-client-ts/embedded-screen';
import { ScreenIntro } from '@pkgs/ui-root-client-ts/screen-intro';
import { createScreenSlot } from '@pkgs/ui-root-client-ts/screen-slot';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Show } from 'solid-js';
import styles from '../game-ui.module.css';
import componentStyles from './game-screen.module.css';

/**
 * A game inside its host's chrome. The host's one top bar carries the back
 * control and the space; the game names itself once in the body and then
 * gets out of the way of the board. Never a second bar. With `facts` (a
 * game in play) a phone shows only the facts: its top bar already names
 * the game, and the title stays for a listener.
 *
 * Every game screen is one column centered in the frame, its title block
 * at the column's start edge: as wide as the board and its rail together
 * when there is a rail (`GameLayout`), as wide as a game menu when there is
 * no board beside a rail (a search, a choice), and the whole frame for
 * anything else. The title therefore lines up with what is under it.
 */
export type GameScreenProps = {
  screenId: string;
  title: JSX.Element;
  compactInset?: EmbeddedScreenProps['compactInset'];
  subtitle?: JSX.Element | undefined;
  /**
   * The game's facts on the title's own line, after it (`Unrated`, the
   * clock, how many watch), so they cost the board no row of their own;
   * they wrap under the title only when the line is too short.
   */
  facts?: JSX.Element | undefined;
  /**
   * The title names what the host's bar does not (a puzzle by its own
   * name, under a bar that names its game): a phone keeps it beside the
   * facts instead of leaving it for a listener only.
   */
  keepTitle?: boolean | undefined;
  /**
   * The screen's own next command (a builder's next step), at the title's
   * end where it fits and under it where it does not: in the flow, so it
   * never covers the stage, and in the first screen without a card of its
   * own over the board.
   */
  actions?: JSX.Element | undefined;
  dataSet?: ComponentDataSet | undefined;
  children: JSX.Element;
};

export function GameScreen(props: GameScreenProps): JSX.Element {
  const facts = createScreenSlot(() => props.facts);
  return (
    <EmbeddedScreen
      screenId={props.screenId}
      width="full"
      compactInset={props.compactInset}
      dataSet={{ ...props.dataSet, component: 'GameScreen' }}
    >
      <div
        class={`${styles['column']} ${componentStyles['column']}`}
        data-game-column
        {...dataAttrs({ component: 'GameColumn' })}
      >
        <Show
          when={facts.present()}
          fallback={
            <ScreenIntro
              title={props.title}
              subtitle={props.subtitle}
              actions={props.actions}
            />
          }
        >
          <div
            class={componentStyles['heading']}
            data-game-heading
            data-keep-title={String(props.keepTitle === true)}
            {...dataAttrs({ component: 'GameHeading' })}
          >
            <div
              class={componentStyles['headingTitle']}
              {...dataAttrs({ component: 'GameHeadingTitle' })}
            >
              <ScreenIntro
                title={props.title}
                subtitle={props.subtitle}
                actions={props.actions}
              />
            </div>
            <div class={componentStyles['facts']}>{facts.content()}</div>
          </div>
        </Show>
        {props.children}
      </div>
    </EmbeddedScreen>
  );
}

/**
 * The board column and its supporting rail. On phones everything stacks in
 * reading order: setup, the stage, the controls, then the rail. On wide
 * screens the stage is one board-wide column with setup, the controls and
 * the rail beside it, top to bottom, in one narrow column, so none of them
 * pushes the board down and the play commands stay in view beside it. An
 * empty slot takes no room, and toggling the rail, setup or controls never
 * remounts the play surface.
 */
export type GameLayoutProps = {
  children: JSX.Element;
  /** Setup, invitation or waiting controls; beside the stage when wide. */
  setup?: JSX.Element | undefined;
  /**
   * What is said and done about the game in play (its status, its
   * commands): right under the stage on phones; under setup, heading the
   * rail, when wide.
   */
  controls?: JSX.Element | undefined;
  aside?: JSX.Element | undefined;
  /**
   * The stage is only a preview (a game still being set up): on wide
   * screens setup takes the main column and the stage sits beside it, at
   * its top, at a preview's size.
   */
  stagePreview?: boolean | undefined;
  /**
   * The stage is a real-time game's arena, wider than it is tall: on wide
   * screens it takes the column's room beside a narrow rail (the players),
   * instead of a square board's measure beside a wide one.
   */
  arena?: boolean | undefined;
  /**
   * The stage is an editor's workspace: the stage takes the column's whole
   * width, as wide as a board and its rail, with nothing beside it.
   */
  workspace?: boolean | undefined;
  /**
   * Where the stage sits when everything stacks in one column: `start`
   * (the default) at the column's start edge; `center` in the middle, for a
   * board that stops short of the column so no strip opens on one side.
   */
  stageAlign?: 'start' | 'center' | undefined;
};

type ScreenSlot = ReturnType<typeof createScreenSlot>;

function LayoutStage(props: {
  slot: ScreenSlot;
  centred: boolean;
}): JSX.Element {
  return (
    <div
      class={[
        `${styles['stage']} ${componentStyles['stage']}`,
        {
          [componentStyles['centred'] ?? '']: props.centred,
        },
      ]}
      data-game-slot="stage"
    >
      {props.slot.content()}
    </div>
  );
}

function LayoutControls(props: {
  slot: ScreenSlot;
  centred: boolean;
}): JSX.Element {
  return (
    <Show when={props.slot.present()}>
      <div
        class={[
          styles['controls'],
          {
            [componentStyles['centred'] ?? '']: props.centred,
          },
        ]}
        data-game-slot="controls"
        {...dataAttrs({ component: 'GameControls' })}
      >
        {props.slot.content()}
      </div>
    </Show>
  );
}

function LayoutRail(props: {
  slot: ScreenSlot;
  centred: boolean;
}): JSX.Element {
  return (
    <Show when={props.slot.present()}>
      <div
        class={[
          styles['rail'],
          {
            [componentStyles['centred'] ?? '']: props.centred,
          },
        ]}
        data-game-slot="rail"
      >
        {props.slot.content()}
      </div>
    </Show>
  );
}

export function GameLayout(props: GameLayoutProps): JSX.Element {
  const stage = createScreenSlot(() => props.children);
  const setup = createScreenSlot(() => props.setup);
  const controls = createScreenSlot(() => props.controls);
  const aside = createScreenSlot(() => props.aside);
  const railRows = (): number =>
    [setup.present(), controls.present(), aside.present()].filter(Boolean)
      .length;
  const centred = (): boolean => props.stageAlign === 'center';
  return (
    <Show
      when={
        stage.present() ||
        setup.present() ||
        controls.present() ||
        aside.present()
      }
    >
      <div
        class={styles['layout']}
        style={{ '--game-rail-rows': String(Math.max(1, railRows())) }}
        data-has-stage={String(stage.present())}
        data-has-setup={String(setup.present())}
        data-has-aside={String(aside.present())}
        data-stage-preview={String(props.stagePreview === true)}
        data-arena={String(props.arena === true)}
        data-workspace={String(props.workspace === true)}
        data-stage-align={props.stageAlign ?? 'start'}
        {...dataAttrs({ component: 'GameLayout' })}
      >
        <Show when={setup.present()}>
          <div class={styles['setup']}>{setup.content()}</div>
        </Show>
        <LayoutStage slot={stage} centred={centred()} />
        <LayoutControls slot={controls} centred={centred()} />
        <LayoutRail slot={aside} centred={centred()} />
      </div>
    </Show>
  );
}
