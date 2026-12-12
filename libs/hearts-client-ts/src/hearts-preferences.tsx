import { gamePreferences } from '@libs/game-menu-client-ts/game-preferences';
import { t } from '@lingui/core/macro';

const hearts = gamePreferences('hearts');

export const heartsPreferences = {
  penaltyMarks: hearts.toggle('penalty-marks', {
    title: () => t`Penalty points on cards`,
    caption: () => t`Mark each heart and the queen of spades with its points.`,
    default: true,
  }),
  dealPoints: hearts.toggle('deal-points', {
    title: () => t`Deal points at each seat`,
    caption: () => t`Show the points each player has taken this deal.`,
    default: true,
  }),
  playableFirst: hearts.toggle('playable-first', {
    title: () => t`Playable cards first`,
    caption: () => t`Move the cards you cannot play to the end of your hand.`,
    default: true,
  }),
  confirmPlay: hearts.toggle('confirm-play', {
    title: () => t`Confirm before playing a card`,
    caption: () => t`Tap a card to pick it, then tap its place on the table.`,
    default: false,
  }),
};
