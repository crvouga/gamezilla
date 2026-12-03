import type { Card, Suit } from '@libs/hearts-shared-ts/hearts-cards';
import { suitOf } from '@libs/hearts-shared-ts/hearts-cards';
import type { PassDirection } from '@libs/hearts-shared-ts/hearts-position';
import { t } from '@lingui/core/macro';
import type { CardSuit } from '@pkgs/game-board-ui-client-ts/card-table';
import type { GameSide } from '@pkgs/turn-game-shared-ts/game-rules';

export function heartsSeatName(side: GameSide): string {
  const names: Readonly<Record<GameSide, string>> = {
    white: t`South`,
    black: t`West`,
    red: t`North`,
    blue: t`East`,
  };
  return names[side];
}

export const SUIT_NAMES: Readonly<Record<Suit, CardSuit>> = {
  C: 'clubs',
  D: 'diamonds',
  S: 'spades',
  H: 'hearts',
};

export function suitName(suit: Suit): string {
  const names: Readonly<Record<Suit, string>> = {
    C: t`clubs`,
    D: t`diamonds`,
    S: t`spades`,
    H: t`hearts`,
  };
  return names[suit];
}

export function rankText(card: Card): string {
  return card.startsWith('T') ? '10' : card.charAt(0);
}

function rankName(card: Card): string {
  const names: Readonly<Record<string, string>> = {
    '2': t`Two`,
    '3': t`Three`,
    '4': t`Four`,
    '5': t`Five`,
    '6': t`Six`,
    '7': t`Seven`,
    '8': t`Eight`,
    '9': t`Nine`,
    T: t`Ten`,
    J: t`Jack`,
    Q: t`Queen`,
    K: t`King`,
    A: t`Ace`,
  };
  return names[card.charAt(0)] ?? card.charAt(0);
}

export function cardName(card: Card): string {
  const rank = rankName(card);
  const suits: Readonly<Record<Suit, string>> = {
    C: t`${rank} of clubs`,
    D: t`${rank} of diamonds`,
    S: t`${rank} of spades`,
    H: t`${rank} of hearts`,
  };
  return suits[suitOf(card)];
}

export function passInstruction(direction: PassDirection): string {
  const instructions: Readonly<Record<PassDirection, string>> = {
    left: t`Pass three cards to the left.`,
    right: t`Pass three cards to the right.`,
    across: t`Pass three cards across.`,
    hold: t`No passing this deal.`,
  };
  return instructions[direction];
}

export function passWaiting(): string {
  return t`Your cards are chosen. Waiting for every player to pass.`;
}

export function heartsRefusal(reason: string): string | undefined {
  const refusals: Readonly<Record<string, string>> = {
    'not your turn': t`It is not your turn to play.`,
    'not your card': t`You do not hold that card.`,
    'lead the two of clubs': t`The first trick begins with the two of clubs.`,
    'follow suit': t`You must follow suit with a card of the suit led.`,
    'no points on the first trick': t`Hearts and the queen of spades cannot be played on the first trick.`,
    'hearts not broken': t`Hearts are not broken yet. Lead another suit.`,
    'pass three different cards': t`A pass is exactly three different cards.`,
    'no passing now': t`There is no passing now.`,
  };
  return refusals[reason];
}

function passSide(direction: PassDirection): string {
  const sides: Readonly<Record<PassDirection, string>> = {
    left: t`on your left`,
    right: t`on your right`,
    across: t`across from you`,
    hold: '',
  };
  return sides[direction];
}

export function passActionTo(
  direction: PassDirection,
  recipient: string | null
): string {
  if (recipient === null || direction === 'hold') return passAction(direction);
  return t`Pass to ${recipient}`;
}

export function passHeadingTo(
  direction: PassDirection,
  passed: boolean,
  recipient: string | null
): string {
  if (recipient === null || direction === 'hold')
    return passHeading(direction, passed);
  const side = passSide(direction);
  return passed
    ? t`Passed to ${recipient}, ${side}`
    : t`Passing to ${recipient}, ${side}`;
}

export function passInstructionTo(
  direction: PassDirection,
  recipient: string | null
): string {
  if (recipient === null || direction === 'hold')
    return passInstruction(direction);
  const instructions: Readonly<Record<PassDirection, string>> = {
    left: t`Pass three cards to the left, to ${recipient}.`,
    right: t`Pass three cards to the right, to ${recipient}.`,
    across: t`Pass three cards across, to ${recipient}.`,
    hold: '',
  };
  return instructions[direction];
}

export function passAction(direction: PassDirection): string {
  const actions: Readonly<Record<PassDirection, string>> = {
    left: t`Pass left`,
    right: t`Pass right`,
    across: t`Pass across`,
    hold: t`Keep your cards`,
  };
  return actions[direction];
}

export function passHeading(direction: PassDirection, passed: boolean): string {
  const choosing: Readonly<Record<PassDirection, string>> = {
    left: t`Passing to the left`,
    right: t`Passing to the right`,
    across: t`Passing across`,
    hold: t`No passing this deal`,
  };
  const sent: Readonly<Record<PassDirection, string>> = {
    left: t`Passed to the left`,
    right: t`Passed to the right`,
    across: t`Passed across`,
    hold: t`No passing this deal`,
  };
  return (passed ? sent : choosing)[direction];
}

export function passPlan(direction: PassDirection): string {
  const plans: Readonly<Record<PassDirection, string>> = {
    left: t`Pass left`,
    right: t`Pass right`,
    across: t`Pass across`,
    hold: t`No passing`,
  };
  return plans[direction];
}
