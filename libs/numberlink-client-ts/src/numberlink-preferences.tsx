import {
  gamePreferences,
  preferencesGroup,
} from '@libs/game-menu-client-ts/game-preferences';
import type { GameSettings } from '@libs/game-menu-client-ts/game-settings';
import { t } from '@lingui/core/macro';

const numberlink = gamePreferences('numberlink');

export const finishAtEndPreference = numberlink.toggle('finish-at-end', {
  title: () => t`Finish a path at its end`,
  caption: () =>
    t`Lock a path in as soon as it reaches its matching number, without lifting your finger.`,
  default: false,
});

export const confirmRemovalPreference = numberlink.toggle('confirm-removal', {
  title: () => t`Confirm before removing a path`,
  caption: () => t`Ask first when you use Remove a path.`,
  default: false,
});

export const showCutPathsPreference = numberlink.toggle('show-cut-paths', {
  title: () => t`Show paths a stroke would cut`,
  caption: () =>
    t`A faint ghost marks the part of another path that your stroke would cut off.`,
  default: true,
});

export const flashBlockedPreference = numberlink.toggle('flash-blocked', {
  title: () => t`Flash blocked cells`,
  caption: () => t`A cell flashes when your stroke cannot enter it.`,
  default: true,
});

export const numberlinkSettings: GameSettings = {
  caption: () => t`Drawing and feedback`,
  rows: [
    {
      key: 'drawing',
      title: () => t`Drawing`,
      caption: () => t`How a path finishes and how it is removed`,
      opens: preferencesGroup([
        finishAtEndPreference,
        confirmRemovalPreference,
      ]),
    },
    {
      key: 'feedback',
      title: () => t`Feedback`,
      caption: () => t`What the board shows while you draw`,
      opens: preferencesGroup([showCutPathsPreference, flashBlockedPreference]),
    },
  ],
};
