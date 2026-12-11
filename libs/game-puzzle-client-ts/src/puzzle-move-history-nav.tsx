import type { PuzzleNavIntent } from '@libs/game-puzzle-shared-ts/puzzle-nav';
import { PUZZLE_NAV_INTENT } from '@libs/game-puzzle-shared-ts/puzzle-nav';
import { t } from '@lingui/core/macro';
import { Button } from '@pkgs/ui-root-client-ts/button';
import type { IconComponent } from '@pkgs/ui-root-client-ts/create-icon';
import { IconButton } from '@pkgs/ui-root-client-ts/icon-button';
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronsLeftIcon,
  ChevronsRightIcon,
} from '@pkgs/ui-root-client-ts/icons';
import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
import type { JSX } from '@solidjs/web';
import { For } from 'solid-js';

const NAV_SIZE = 'md';

export type PuzzleMoveNavProps = {
  canGoBack: boolean;
  canGoForward: boolean;
  onNavigate: (intent: PuzzleNavIntent) => void;
};

type NavSlot = {
  readonly intent: PuzzleNavIntent;
  readonly icon: IconComponent;
  readonly label: string;
  /** The word under the icon in a command bar, part of `label`. */
  readonly short: string;
  readonly disabled: boolean;
};

function navSlots(props: PuzzleMoveNavProps): readonly NavSlot[] {
  return [
    {
      intent: PUZZLE_NAV_INTENT.start,
      icon: ChevronsLeftIcon,
      label: t`Jump to start`,
      short: t`Start`,
      disabled: !props.canGoBack,
    },
    {
      intent: PUZZLE_NAV_INTENT.back,
      icon: ChevronLeftIcon,
      label: t`Previous move`,
      short: t`Previous`,
      disabled: !props.canGoBack,
    },
    {
      intent: PUZZLE_NAV_INTENT.forward,
      icon: ChevronRightIcon,
      label: t`Next move`,
      short: t`Next`,
      disabled: !props.canGoForward,
    },
    {
      intent: PUZZLE_NAV_INTENT.end,
      icon: ChevronsRightIcon,
      label: t`Jump to end`,
      short: t`End`,
      disabled: !props.canGoForward,
    },
  ];
}

function NavButton(props: {
  slot: NavSlot;
  reviewing: boolean;
  onNavigate: (intent: PuzzleNavIntent) => void;
}): JSX.Element {
  const Icon = props.slot.icon;
  return (
    <IconButton
      label={props.slot.label}
      size={NAV_SIZE}
      background={props.reviewing ? 'surfaceMuted' : undefined}
      disabled={props.slot.disabled}
      dataSet={{ testid: `chess-puzzle-move-nav-${props.slot.intent}` }}
      onClick={() => props.onNavigate(props.slot.intent)}
    >
      <Icon />
    </IconButton>
  );
}

/**
 * §7 move review flanking the move list, the one place to move through the
 * line: jump to the start and step back before it, step forward and jump to
 * the end after it.
 */
export function PuzzleMoveNav(props: {
  side: 'leading' | 'trailing';
  nav: PuzzleMoveNavProps;
}): JSX.Element {
  const slots = (): readonly NavSlot[] => {
    const leading = props.side === 'leading';
    return navSlots(props.nav).filter((slot) => {
      const isLeading =
        slot.intent === PUZZLE_NAV_INTENT.start ||
        slot.intent === PUZZLE_NAV_INTENT.back;
      return isLeading === leading;
    });
  };
  return (
    <StackHorizontal align="center" gap="xs">
      <For each={slots()}>
        {(slot) => (
          <NavButton
            slot={slot}
            reviewing={props.nav.canGoForward}
            onNavigate={props.nav.onNavigate}
          />
        )}
      </For>
    </StackHorizontal>
  );
}

/**
 * The same four steps as equal buttons of a phone's command bar, where the
 * thumb already is, so stepping through a line takes no room from the board.
 */
export function PuzzleMoveNavCommands(props: {
  nav: PuzzleMoveNavProps;
}): JSX.Element {
  return (
    <For each={navSlots(props.nav)}>
      {(slot) => (
        <Button
          title={slot.short}
          aria-label={slot.label}
          icon={slot.icon}
          intent="neutral"
          variant="outline"
          size="sm"
          flex="content"
          disabled={slot.disabled}
          onClick={() => props.nav.onNavigate(slot.intent)}
          dataSet={{ testid: `chess-puzzle-move-nav-${slot.intent}` }}
        />
      )}
    </For>
  );
}
