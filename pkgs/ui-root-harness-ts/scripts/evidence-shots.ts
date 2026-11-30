import type { Page } from '@playwright/test';

export const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
  ultrawide: { width: 2560, height: 1440 },
} as const;

export type Viewport = keyof typeof VIEWPORTS;

export type EvidenceShot = {
  /** File stem; the before and after captures of one screen share it. */
  readonly name: string;
  /** The Storybook story id. */
  readonly story: string;
  readonly viewports: readonly Viewport[];
  /** Scan the captured state with axe. */
  readonly axe?: boolean;
  /** Bring the story to the state worth capturing. */
  readonly prepare?: (page: Page) => Promise<void>;
};

const BOTH: readonly Viewport[] = ['desktop', 'mobile'];
const WIDE: readonly Viewport[] = ['desktop', 'mobile', 'ultrawide'];

/** Every screen and state the change is judged on. */
export const EVIDENCE_SHOTS: readonly EvidenceShot[] = [
  // a. The app's own screens.
  {
    name: 'lobby',
    story: 'screens-spaces-home--populated',
    viewports: WIDE,
    axe: true,
  },
  {
    name: 'lobby-hosting',
    story: 'screens-spaces-home--hosting-several',
    viewports: BOTH,
  },
  {
    name: 'search',
    story: 'screens-search-people--results',
    viewports: BOTH,
    axe: true,
  },
  {
    name: 'notifications',
    story: 'screens-notifications-inbox--populated',
    viewports: BOTH,
    axe: true,
  },
  {
    name: 'profile',
    story: 'screens-profile-tab--ready',
    viewports: BOTH,
    axe: true,
  },
  {
    name: 'account-menu',
    story: 'screens-shell-account-menu--open',
    viewports: BOTH,
  },
  // b. A space open on each game, mid-game.
  {
    name: 'game-chess',
    story: 'screens-games-chess-board--early-game',
    viewports: WIDE,
    axe: true,
  },
  {
    name: 'game-chess-check',
    story: 'screens-games-chess-board--in-check',
    viewports: BOTH,
  },
  {
    name: 'game-sokoban',
    story: 'screens-games-sokoban-puzzle--in-progress',
    viewports: BOTH,
    axe: true,
  },
  {
    name: 'game-battleship',
    story: 'screens-games-battleship-board--your-turn',
    viewports: BOTH,
    axe: true,
  },
  {
    name: 'game-numberlink',
    story: 'screens-games-numberlink-puzzle--in-progress',
    viewports: BOTH,
    axe: true,
  },
  {
    name: 'game-connect-four',
    story: 'screens-games-connect-four-board--your-turn',
    viewports: BOTH,
  },
  {
    name: 'game-hearts',
    story: 'screens-games-hearts-board--your-turn-to-play',
    viewports: BOTH,
  },
  {
    name: 'game-quoridor',
    story: 'screens-games-quoridor-classic--both-pawns-advanced',
    viewports: BOTH,
  },
  {
    name: 'game-word-tiles',
    story: 'screens-games-word-tiles-board--your-turn',
    viewports: BOTH,
  },
  {
    name: 'game-pong',
    story: 'screens-games-pong-stage--rally',
    viewports: BOTH,
  },
  {
    name: 'game-light-cycles',
    story: 'screens-games-light-cycles-stage--riding',
    viewports: BOTH,
  },
  // c. The shell's three states.
  {
    name: 'shell-a-app-bar',
    story: 'screens-shell-app-bar--spaces-current',
    viewports: BOTH,
  },
  {
    name: 'shell-a-app-bar',
    story: 'screens-shell-header-island--sidebar-spaces-current',
    viewports: BOTH,
  },
  {
    name: 'shell-b-space-bar',
    story: 'screens-games-chess-board--your-turn',
    viewports: BOTH,
  },
  {
    name: 'shell-c-live-pill',
    story: 'screens-shell-app-bar--live-space',
    viewports: BOTH,
  },
  {
    name: 'shell-c-live-pill',
    story: 'layouts-miniplayerdock--states',
    viewports: BOTH,
  },
  {
    name: 'shell-c-minimized-from-chess',
    story: 'screens-games-chess-board--your-turn',
    viewports: BOTH,
    axe: true,
    prepare: async (page) => {
      await page
        .getByRole('button', { name: 'Minimize space' })
        .first()
        .click();
      await page.waitForTimeout(800);
    },
  },
  // d. Empty, loading, error and offline.
  { name: 'lobby-empty', story: 'screens-spaces-home--empty', viewports: BOTH },
  {
    name: 'lobby-loading',
    story: 'screens-spaces-home--loading',
    viewports: BOTH,
  },
  {
    name: 'lobby-error',
    story: 'screens-spaces-home--with-refused-change',
    viewports: BOTH,
  },
  {
    name: 'search-offline',
    story: 'screens-search-people--offline',
    viewports: BOTH,
  },
  {
    name: 'search-failed',
    story: 'screens-search-people--failed',
    viewports: BOTH,
  },
  {
    name: 'notifications-empty',
    story: 'screens-notifications-inbox--empty',
    viewports: BOTH,
  },
  {
    name: 'game-offline',
    story: 'screens-games-chess-board--connection-needed',
    viewports: BOTH,
  },
  {
    name: 'game-waiting',
    story: 'screens-games-chess-board--waiting-for-opponent',
    viewports: BOTH,
  },
  // e. The style guide.
  {
    name: 'style-tokens',
    story: 'foundations-theme-tokens--states',
    viewports: ['desktop'],
  },
  {
    name: 'style-bar-surface',
    story: 'foundations-bar-surface--states',
    viewports: ['desktop'],
  },
  {
    name: 'style-buttons',
    story: 'components-inputs-button--states',
    viewports: ['desktop'],
  },
  {
    name: 'style-switch',
    story: 'components-inputs-switch--states',
    viewports: ['desktop'],
  },
  {
    name: 'style-select',
    story: 'components-inputs-select--states',
    viewports: ['desktop'],
  },
  {
    name: 'style-badges',
    story: 'components-data-display-badge--states',
    viewports: ['desktop'],
  },
  {
    name: 'style-avatar',
    story: 'components-data-display-avatar--states',
    viewports: ['desktop'],
  },
  {
    name: 'style-tabs',
    story: 'components-disclosure-tabs--states',
    viewports: ['desktop'],
  },
  {
    name: 'style-progress',
    story: 'components-feedback-progressbar--states',
    viewports: ['desktop'],
  },
  {
    name: 'style-skeleton',
    story: 'components-feedback-skeleton--states',
    viewports: ['desktop'],
  },
  {
    name: 'style-modal',
    story: 'components-overlay-modal--states',
    viewports: ['desktop'],
  },
  {
    name: 'style-boards',
    story: 'components-data-previewcardgrid--boards',
    viewports: ['desktop'],
  },
];
