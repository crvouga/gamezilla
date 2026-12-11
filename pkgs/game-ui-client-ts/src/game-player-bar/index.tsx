import { Avatar } from '@pkgs/ui-root-client-ts/avatar';
import { createScreenSlot } from '@pkgs/ui-root-client-ts/screen-slot';
import { useUiCue } from '@pkgs/ui-root-client-ts/theme-context';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { Show } from 'solid-js';
import {
  type GamePlayerState,
  GamePlayerStateBadge,
  type GameSeatStat,
  GameSeatStatInline,
  GameSeatStatValue,
} from '../game-player-parts/index';
import { type GameSeatLook, GameSeatSwatch } from '../game-seat-swatch/index';
import styles from '../game-ui.module.css';
import line from './game-player-bar.module.css';
import {
  SeatOptions,
  type SeatOptionsState,
  SeatOptionsToggle,
  useSeatOptions,
} from './seat-options';

export const GAME_PLAYER_AVATAR_SIZE = 'md';

export const GAME_PLAYER_COMPACT_AVATAR_SIZE = 'sm';

export type GamePlayerBarProps = {
  name: JSX.Element;
  /**
   * A short mark after the name that never gives way (`You`): it sits on
   * the name's own line in every placement, and the name is cut short
   * before it moves off that line or hides, so the person's own seat reads
   * as theirs however many facts the seat drops.
   */
  nameTag?: JSX.Element;
  /**
   * The seat's `Avatar`. Defaults to the person placeholder; an open seat
   * passes `<Avatar kind="emptySeat" />`, a bot `<Avatar kind="bot" />`.
   */
  avatar?: JSX.Element;
  /** The seat's look: its player color and / or mark. */
  swatch?: GameSeatLook | undefined;
  /**
   * What the swatch stands for (the side's name), when no visible word says
   * it: the swatch is then an image with this name.
   */
  swatchLabel?: string | undefined;
  /** Facts about the seat, each its own `Badge`: side, rating, readiness. */
  tags?: JSX.Element;
  /**
   * `below` (default): the tags on a line under the name. `inline`: on the
   * name's own line, after it, for a list of strips (the players beside an
   * arena) where a short tag (`You`) must not make one strip taller than
   * the rest: the line never wraps, a long name is cut short instead; on
   * a narrow strip the tags take a line of their own under the name.
   * `line`: one line at every width, even a phone's narrow strip beside
   * its clock, so a seat with a tag is one line like a seat without. The
   * name keeps its room first: the tags, then the turn's words, follow it
   * only while they fit whole, and otherwise give way (the seat's tint
   * and edge still mark the turn, its swatch its side, and a listener
   * still hears both). Only a name longer than the line is cut short.
   */
  tagsPlacement?: 'below' | 'inline' | 'line' | undefined;
  /** The name as plain words: the tooltip when a long name is cut short. */
  plainName?: string | undefined;
  /** The seat's figure at the far edge (score, walls). */
  stat?: GameSeatStat | null | undefined;
  /**
   * `inline`: the figure on one quiet line (`Wins 0`), for a list of every
   * player beside a board whose own score is the thing to watch. Defaults
   * to `figure`, the figure large under its label.
   */
  statStyle?: 'figure' | 'inline' | undefined;
  /** Out of the round, or reconnecting: shown as a word. */
  state?: GamePlayerState | null | undefined;
  /** Far edge of the row, after the figure: typically a `GameClock`. */
  trailing?: JSX.Element;
  /** This seat is to move. */
  active?: boolean;
  /**
   * Words for the active seat, inside the strip ("Your move", "To move"),
   * so the seat itself is the turn signal. Shown only while `active`.
   */
  turnLabel?: JSX.Element;
  /** Makes the identity a button (open the player). */
  onPress?: (() => void) | undefined;
  /** Controls for the seat, under the row. */
  children?: JSX.Element;
  /**
   * `compact`: one tight row (a 32px avatar, `GAME_PLAYER_COMPACT_AVATAR_SIZE`)
   * for a list of seats being set up, so the seats never push the board
   * down. Defaults to `regular`.
   */
  density?: 'regular' | 'compact' | undefined;
  /**
   * Secondary choices for the seat, behind one trailing pill that shows
   * `optionsLabel` beside a chevron and opens them under the row (native
   * button, `aria-expanded`).
   */
  options?: JSX.Element;
  optionsLabel?: JSX.Element;
  /**
   * Where the options toggle sits: `end` (default) at the row's far edge;
   * `below` on a line of its own under the name, before the seat's own
   * controls, so a phone's row keeps the holder's name whole and the
   * toggle can say what it offers in full ("Invite or bot").
   */
  optionsPlacement?: 'end' | 'below' | undefined;
  /** `data-*` for the toggle (its test id). */
  optionsDataSet?: ComponentDataSet | undefined;
  dataSet?: ComponentDataSet;
};

function PlayerTurn(props: { label: JSX.Element }): JSX.Element {
  return (
    <span
      class={`${styles['playerTurn']} text textLabel rounded-full shrink-0`}
      {...dataAttrs({ component: 'GamePlayerTurn' })}
    >
      {props.label}
    </span>
  );
}

function PlayerAvatarMark(props: {
  avatar: JSX.Element;
  state: GamePlayerState | null | undefined;
}): JSX.Element {
  return (
    <span
      class={[
        styles['playerAvatar'],
        { 'opacity-disabled': props.state?.kind === 'out' },
      ]}
      aria-hidden="true"
    >
      <Show
        when={props.avatar}
        fallback={<Avatar size={GAME_PLAYER_AVATAR_SIZE} />}
      >
        {props.avatar}
      </Show>
    </span>
  );
}

function PlayerTagRow(props: {
  state: GamePlayerState | null | undefined;
  tags: ReturnType<typeof createScreenSlot>;
  inline: boolean;
}): JSX.Element {
  return (
    <span
      class={[
        styles['playerTags'],
        { 'shrink-0': props.inline, [line['tags'] ?? '']: props.inline },
      ]}
      style={props.inline ? { '--player-tags-wrap': 'nowrap' } : undefined}
    >
      <Show when={props.state}>
        {(state) => <GamePlayerStateBadge state={state()} />}
      </Show>
      {props.tags.content()}
    </span>
  );
}

function PlayerTurnSlot(props: {
  label: GamePlayerBarProps['turnLabel'];
  keep: boolean;
  present: boolean;
}): JSX.Element {
  return (
    <Show when={props.present}>
      <Show
        when={props.keep}
        fallback={
          <span class={line['turn']}>
            <PlayerTurn label={props.label} />
          </span>
        }
      >
        <PlayerTurn label={props.label} />
      </Show>
    </Show>
  );
}

function PlayerWho(
  props: GamePlayerBarProps & {
    readonly nameTagSlot: ReturnType<typeof createScreenSlot>;
  }
): JSX.Element {
  return (
    <span class={line['who']}>
      <Show when={props.swatch}>
        {(look) => <GameSeatSwatch look={look()} label={props.swatchLabel} />}
      </Show>
      <span
        class={[
          `text textLabel ${styles['playerName']} ${line['name']}`,
          { 'text-on-primary-soft': props.active === true },
        ]}
        title={props.plainName}
      >
        {props.name}
      </span>
      <Show when={props.nameTagSlot.present()}>
        <span class="shrink-0 box flex-row">{props.nameTagSlot.content()}</span>
      </Show>
    </span>
  );
}

function PlayerIdentity(props: GamePlayerBarProps): JSX.Element {
  const tags = createScreenSlot(() => props.tags);
  const turnLabel = createScreenSlot(() => props.turnLabel);
  const nameTag = createScreenSlot(() => props.nameTag);
  const turn = (): boolean => props.active === true && turnLabel.present();
  const keep = (): boolean => props.tagsPlacement === 'line';
  const inline = (): boolean =>
    props.tagsPlacement === 'inline' ||
    props.tagsPlacement === 'line' ||
    (!tags.present() && props.state !== undefined && props.state !== null);
  const facts = (): boolean =>
    tags.present() || (props.state !== undefined && props.state !== null);
  const tagRow = (): JSX.Element => (
    <PlayerTagRow state={props.state} tags={tags} inline={inline()} />
  );
  return (
    <>
      <PlayerAvatarMark avatar={props.avatar} state={props.state} />
      <span
        class={[
          styles['playerIdentity'],
          { [line['identity'] ?? '']: inline() },
        ]}
      >
        <span class={[line['line'], { [line['keep'] ?? '']: keep() }]}>
          <PlayerWho {...props} nameTagSlot={nameTag} />
          <Show when={inline() && facts()}>{tagRow()}</Show>
          <PlayerTurnSlot
            label={props.turnLabel}
            keep={keep()}
            present={turn()}
          />
        </span>
        <Show when={!inline() && facts()}>{tagRow()}</Show>
      </span>
    </>
  );
}

function PlayerPress(props: GamePlayerBarProps): JSX.Element {
  const cue = useUiCue();
  return (
    <Show
      when={props.onPress}
      fallback={
        <div class={styles['playerPress']}>
          <PlayerIdentity {...props} />
        </div>
      }
    >
      {(press) => (
        <SdkButton
          type="button"
          class={`clickable clickableTint rounded-control ${styles['playerPress']}`}
          onClick={() => {
            cue('press');
            press()();
          }}
        >
          <PlayerIdentity {...props} />
        </SdkButton>
      )}
    </Show>
  );
}

function PlayerFigure(props: {
  stat: GameSeatStat | null | undefined;
  statStyle: 'figure' | 'inline' | undefined;
  active: boolean;
}): JSX.Element {
  return (
    <Show when={props.stat}>
      {(stat) => (
        <Show
          when={props.statStyle === 'inline'}
          fallback={<GameSeatStatValue stat={stat()} active={props.active} />}
        >
          <GameSeatStatInline stat={stat()} active={props.active} />
        </Show>
      )}
    </Show>
  );
}

function PlayerControls(props: {
  controls: ReturnType<typeof createScreenSlot>;
}): JSX.Element {
  return (
    <Show when={props.controls.present()}>
      <div class="box gap-3">{props.controls.content()}</div>
    </Show>
  );
}

function PlayerBelow(props: {
  options: SeatOptionsState;
  optionsLabel: JSX.Element;
  optionsDataSet: ComponentDataSet | undefined;
  controls: ReturnType<typeof createScreenSlot>;
}): JSX.Element {
  return (
    <div class={styles['playerBelow']}>
      <SeatOptionsToggle
        state={props.options}
        label={props.optionsLabel}
        dataSet={props.optionsDataSet}
      />
      <Show when={props.controls.present()}>
        <div class={styles['playerBelowControls']}>
          {props.controls.content()}
        </div>
      </Show>
    </div>
  );
}

/**
 * `GamePlayerBar` -- one seat at the table, as a full-width strip: who sits
 * there, how their seat looks, a row of facts about them, their figure and
 * what belongs at the far edge (their clock). Sits above or below the board
 * in a `GameBoardStage`, or heads a seat's controls while a game is set up.
 *
 * - `swatch`: the seat's look (player color and / or mark) before the name.
 * - `stat`: one figure (score, walls) in the `stat` style at the far edge.
 * - `state`: out or reconnecting, as a word in a tag; an out seat is dimmed.
 * - `active`: the seat to move, in the soft tint (`tintSubtle`) with an
 *   accent edge and `aria-current="step"`, never color alone; `turnLabel`
 *   says it in words on the name's line ("Your move"). Every other seat sits
 *   on the same panel in the surface tone, so the seats around a board match.
 * - `onPress`: the identity becomes a real button (named by the seat's
 *   name and facts), for opening the player.
 * - `density="compact"` + `options`: a seat being set up, as one tight row
 *   whose secondary choices wait behind a single trailing toggle.
 *
 * @example
 * ```tsx
 * <GamePlayerBar
 *   name="Erin"
 *   swatch={{ color: 'player2', mark: '◆' }}
 *   stat={{ label: 'Score', value: '12' }}
 *   state={{ kind: 'reconnecting', label: 'Reconnecting' }}
 *   active
 *   onPress={openErin}
 * />
 * ```
 */
export function GamePlayerBar(props: GamePlayerBarProps): JSX.Element {
  const active = (): boolean => props.active === true;
  const controls = createScreenSlot(() => props.children);
  const options = useSeatOptions(() => props.options);
  const compact = (): boolean => props.density === 'compact';
  const below = (): boolean =>
    options.present() && props.optionsPlacement === 'below';
  return (
    <section
      class={[
        `${styles['player']} rounded-card py-1`,
        {
          'bg-surface': !active(),
          'bg-tint-subtle': active(),
          'px-3': !compact(),
          'px-1': compact(),
        },
      ]}
      data-density={compact() ? 'compact' : 'regular'}
      aria-current={active() ? 'step' : undefined}
      data-active={String(active())}
      data-state={props.state?.kind}
      {...dataAttrs({ component: 'GamePlayerBar', ...props.dataSet })}
    >
      <div class={styles['playerRow']}>
        <PlayerPress {...props} />
        <PlayerFigure
          stat={props.stat}
          statStyle={props.statStyle}
          active={active()}
        />
        <Show when={props.trailing}>
          <div class={styles['playerTrailing']}>{props.trailing}</div>
        </Show>
        <Show when={options.present() && !below()}>
          <SeatOptionsToggle
            state={options}
            label={props.optionsLabel}
            dataSet={props.optionsDataSet}
          />
        </Show>
      </div>
      <Show when={below()} fallback={<PlayerControls controls={controls} />}>
        <PlayerBelow
          options={options}
          optionsLabel={props.optionsLabel}
          optionsDataSet={props.optionsDataSet}
          controls={controls}
        />
      </Show>
      <SeatOptions state={options} />
    </section>
  );
}
