import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Avatar } from '@pkgs/ui-root-client-ts/avatar';
import { Icon } from '@pkgs/ui-root-client-ts/icon';
import { IconButton } from '@pkgs/ui-root-client-ts/icon-button';
import {
  Maximize2Icon,
  Minimize2Icon,
  UserIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { createScreenSlot } from '@pkgs/ui-root-client-ts/screen-slot';
import { useUiCue } from '@pkgs/ui-root-client-ts/theme-context';
import type { ComponentDataSet } from '@pkgs/ui-root-shared-ts/component-id';
import { dataAttrs } from '@pkgs/ui-root-shared-ts/component-id';
import type { JSX } from '@solidjs/web';
import { Button as SdkButton } from '@ui-sdk/solid/button';
import { createSignal, Show } from 'solid-js';
import {
  type GamePlayerState,
  GamePlayerStateBadge,
  type GameSeatStat,
  GameSeatStatInline,
} from '../game-player-parts/index';
import { type GameSeatLook, GameSeatSwatch } from '../game-seat-swatch/index';
import styles from './game-player-rail.module.css';

export const GAME_PLAYER_CHIP_AVATAR_SIZE = 'sm';

export type GamePlayerRailProps = {
  /** Names the list of players (`Players`). */
  'aria-label': string;
  /** `GamePlayerChip`s, in seat order. */
  children: JSX.Element;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
};

/**
 * `GamePlayerRail` + `GamePlayerChip` -- everyone at the table, as one list
 * of equal seats: paired above the board on a phone, one
 * under another in the panel beside a wide board. The band's height follows
 * the table's size only, so the board never moves with a state of the game.
 * The name has its own line. The swatch, viewer badge, clock and facts
 * share the next line. Narrow timed seats make room by hiding avatars. The
 * facts line keeps, in order, the figure, the out / reconnecting word, then
 * the tags: one that does not fit whole is hidden whole, never cut.
 *
 * The active chip (the player to move) is the soft tint (`tintSubtle` fill,
 * `primaryStrong` border) and `aria-current="step"`. With `onPress` a chip is
 * a button named by its contents.
 *
 * @example
 * ```tsx
 * <GamePlayerRail aria-label="Players">
 *   <GamePlayerChip name="Erin" swatch={{ color: 'player2' }} active />
 *   <GamePlayerChip name="Sam" state={{ kind: 'out', label: 'Out' }} />
 * </GamePlayerRail>
 * ```
 */
export function GamePlayerRail(props: GamePlayerRailProps): JSX.Element {
  return (
    <div
      class={styles['playerRail']}
      role="list"
      aria-label={props['aria-label']}
      {...dataAttrs({ ...props.dataSet, component: 'GamePlayerRail' })}
    >
      {props.children}
    </div>
  );
}

export function createPlayerFocus() {
  const [active, setActive] = createSignal(false);
  return { active, toggle: () => setActive((value) => !value) };
}
export type PlayerFocus = ReturnType<typeof createPlayerFocus>;

export type GamePlayerChipProps = {
  focus?: PlayerFocus | undefined;
  /** The player's name; long names are truncated. */
  name: string;
  /**
   * The name as shown, when it reads richer than the plain `name` (a live
   * username, a reader's test id); `name` still titles it.
   */
  nameContent?: JSX.Element;
  /**
   * A short mark after the name that never gives way (`You`): the name is
   * cut short first, so who the person is reads on every chip however many
   * facts its second line drops.
   */
  nameTag?: JSX.Element;
  /** The player's `Avatar` (32px). Defaults to the person placeholder. */
  avatar?: JSX.Element;
  swatch?: GameSeatLook | undefined;
  /** What the swatch stands for (the side's name), when no word says it. */
  swatchLabel?: string | undefined;
  stat?: GameSeatStat | null | undefined;
  state?: GamePlayerState | null | undefined;
  /** Short facts about the player, each its own `Badge` (`Passed`, `5 cards`). */
  tags?: JSX.Element;
  /** At the chip's far edge: the player's `GameClock`. */
  trailing?: JSX.Element;
  /** This player is to move. */
  active?: boolean | undefined;
  /** Makes the chip a button (open the player). */
  onPress?: (() => void) | undefined;
  /**
   * Rendered as `data-testid` on the chip's place in the rail, around the
   * chip, for a reader that finds a seat by where it sits (the viewer's
   * own seat).
   */
  placeTestId?: string | undefined;
  /** DOM `data-*` identifiers (`data-component`, `data-src`, …). */
  dataSet?: ComponentDataSet | undefined;
};

function ChipAvatar(props: { avatar: JSX.Element; out: boolean }): JSX.Element {
  return (
    <span
      class={[
        `box shrink-0 ${styles['chipAvatar']}`,
        { 'opacity-disabled': props.out },
      ]}
      aria-hidden="true"
    >
      <Show
        when={props.avatar}
        fallback={<Avatar size={GAME_PLAYER_CHIP_AVATAR_SIZE} />}
      >
        {props.avatar}
      </Show>
    </span>
  );
}

function ChipFace(props: GamePlayerChipProps): JSX.Element {
  const out = (): boolean => props.state?.kind === 'out';
  const tags = createScreenSlot(() => props.tags);
  const nameTag = createScreenSlot(() => props.nameTag);
  const trailing = createScreenSlot(() => props.trailing);
  return (
    <>
      <ChipAvatar avatar={props.avatar} out={out()} />
      <span class={`box flex-1 min-w-0 items-start ${styles['chipLines']}`}>
        <span
          class={`box flex-row items-center gap-1 min-w-0 max-w-full ${styles['chipNameLine']}`}
        >
          <Show when={props.swatch}>
            {(look) => (
              <GameSeatSwatch look={look()} label={props.swatchLabel} />
            )}
          </Show>
          <span
            class={[
              `text textLabel min-w-0 max-w-full ${styles['chipName']}`,
              { 'text-on-primary-soft': props.active === true },
            ]}
            title={props.name === '' ? undefined : props.name}
          >
            {props.nameContent ?? props.name}
          </span>
          {nameTag.content()}
        </span>
        <span
          class={`box flex-row flex-wrap items-center gap-1 min-w-0 ${styles['chipFacts']}`}
        >
          <Show when={props.stat}>
            {(stat) => (
              <>
                {' '}
                <GameSeatStatInline
                  stat={stat()}
                  active={props.active === true}
                />
              </>
            )}
          </Show>
          <Show when={props.state}>
            {(state) => <GamePlayerStateBadge state={state()} />}
          </Show>
          {tags.content()}
        </span>
      </span>
      <Show when={trailing.present()}>
        <span class={`box shrink-0 ${styles['chipTrailing']}`}>
          {trailing.content()}
        </span>
      </Show>
    </>
  );
}

const CHIP_FRAME =
  'flex-row items-center gap-2 rounded-control border px-2 py-1 min-h-11 w-full min-w-0 flex-1';

function FocusMark(props: GamePlayerChipProps): JSX.Element {
  return (
    <Show when={props.focus}>
      {(focus) => (
        <span class={styles['focusMark']}>
          <Icon
            icon={focus().active() ? Minimize2Icon : Maximize2Icon}
            size="sm"
          />
          <span class="sr-only">
            <Trans>Focus board</Trans>
          </span>
        </span>
      )}
    </Show>
  );
}
function ProfileAccess(props: GamePlayerChipProps): JSX.Element {
  return (
    <Show when={props.focus?.active() && props.onPress}>
      {(open) => (
        <IconButton
          label={<Trans>Open profile for {props.name}</Trans>}
          onClick={open()}
        >
          <UserIcon />
        </IconButton>
      )}
    </Show>
  );
}
function focusProps(props: GamePlayerChipProps) {
  if (!props.focus) return {};
  return {
    'aria-pressed': props.focus.active()
      ? ('true' as const)
      : ('false' as const),
  };
}

export function GamePlayerChip(props: GamePlayerChipProps): JSX.Element {
  const cue = useUiCue();
  const active = (): boolean => props.active === true;
  const look = () => ({
    'bg-surface border-border': !active(),
    'bg-tint-subtle border-primary-strong': active(),
  });
  const chip = (): JSX.Element => (
    <div
      class={['box min-w-0 flex-1', { 'flex-row items-center': !!props.focus }]}
      role={props.placeTestId === undefined ? 'listitem' : undefined}
      aria-current={active() ? 'step' : undefined}
      data-active={active() ? 'true' : 'false'}
      data-state={props.state?.kind}
      {...dataAttrs({ component: 'GamePlayerChip', ...props.dataSet })}
    >
      <Show
        when={props.focus?.toggle ?? props.onPress}
        fallback={
          <div class={[`box ${CHIP_FRAME} ${styles['chipFrame']}`, look()]}>
            <ChipFace {...props} />
          </div>
        }
      >
        {(press) => (
          <SdkButton
            type="button"
            data-player-focus={props.focus ? 'true' : undefined}
            {...focusProps(props)}
            class={[
              `clickable clickableTint ${CHIP_FRAME} ${styles['chipFrame']}`,
              look(),
            ]}
            onClick={() => {
              cue('press');
              press()();
            }}
          >
            <ChipFace {...props} />
            <FocusMark {...props} />
          </SdkButton>
        )}
      </Show>
      <ProfileAccess {...props} />
    </div>
  );
  return (
    <Show when={props.placeTestId} fallback={chip()}>
      {(place) => (
        <div class="box min-w-0" role="listitem" data-testid={place()}>
          {chip()}
        </div>
      )}
    </Show>
  );
}
