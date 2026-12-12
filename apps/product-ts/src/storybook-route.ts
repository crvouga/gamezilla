export type StoryRoute = {
  readonly pathname: string;
  readonly tab: boolean;
  readonly spaceBody: false | 'shell' | 'story';
  readonly spaceTitle?: string | undefined;
};

const STORY_GAME_TITLES: readonly (readonly [string, string])[] = [
  ['battleship', 'Battleship'],
  ['chess', 'Chess'],
  ['connect-four', 'Connect Four'],
  ['hearts', 'Hearts'],
  ['light-cycles', 'Light Cycles'],
  ['numberlink', 'Numberlink'],
  ['pong', 'Pong'],
  ['quoridor', 'Quoridor'],
  ['sokoban', 'Sokoban'],
  ['word-tiles', 'Word Tiles'],
];

function storySpaceTitle(family: string): string {
  if (family.startsWith('screens-puzzles')) return 'Chess';
  if (family.startsWith('screens-puzzle-packs')) return 'Puzzle packs';
  if (family === 'screens-game-home-how-to-play') return 'Quoridor';
  const game = STORY_GAME_TITLES.find(([slug]) =>
    family.startsWith(`screens-games-${slug}`)
  );
  return game?.[1] ?? 'Connect Four';
}

const TAB_ROUTES: Readonly<Record<string, string>> = {
  'screens-spaces-home': '/',
  'screens-search-people': '/search',
  'screens-notifications-inbox': '/notifications',
  'screens-profile-tab': '/profile',
  'screens-profile-friends-tab': '/profile',
  'screens-profile-dashboard': '/profile',
  'profile-match-activity': '/profile',
  'profile-match-leaderboard': '/profile',
  'screens-space-live-spaces': '/',
  'screens-shell-signed-out-notice': '/',
};

const STACK_ROUTES: Readonly<Record<string, string>> = {
  'screens-settings-index': '/more',
  'screens-settings-performance': '/more/performance',
  'screens-settings-about': '/more/about',
  'screens-settings-sync': '/more/sync',
  'screens-settings-connection': '/more/troubleshooting',
  'screens-settings-client-config': '/more/client-config',
  'screens-account': '/more/account',
  'screens-account-devices': '/more/account/devices',
  'screens-account-device-detail': '/more/account/device/story-device',
  'screens-privacy': '/profile/privacy',
  'screens-billing': '/more/billing',
  'screens-profile-edit': '/profile/edit',
  'screens-profile-details': '/profile/details',
  'screens-profile-social-privacy': '/profile/social-privacy',
  'screens-settings-legal': '/privacy',
  'screens-account-sign-in': '/more/account',
  'screens-account-email-sign-in': '/more/account',
  'screens-account-sign-out': '/more/account',
  'screens-shell-performance-monitor': '/more/performance',
  'screens-profile-handle': '/profile/handle',
  'screens-profile-avatar': '/profile/avatar',
  'screens-friends-list': '/profile/friends',
  'screens-friends-user': '/profile/user/story-person',
  'screens-notifications-friends': '/notifications',
  'screens-inspector-client-events': '/client/events',
  'screens-inspector-client-sql': '/client/sql',
  'screens-shell-sso-callback': '/sso-callback',
  'screens-matchmaking-link': '/chess/multiplayer',
  'screens-puzzles-link': '/chess/puzzle/story-puzzle',
  'screens-space-join': '/space/story-room',
  'screens-space-stopped': '/space/story-room',
  'screens-space-unreachable': '/space/story-room',
  'screens-space-stop': '/space/story-room',
  'screens-space-leave': '/space/story-room',
  'screens-spaces-members': '/space/story-room',
  'screens-spaces-members-viewpoint': '/space/story-room',
  'screens-space-activity': '/space/story-room',
  'screens-spaces-remove-person': '/space/story-room',
  'screens-spaces-rename': '/space/story-room',
  'screens-spaces-share': '/space/story-room',
};

const SPACE_BODY_PREFIX = 'screens-games-';
const SPACE_BODIES = new Set([
  'screens-matchmaking-stage-menu',
  'screens-matchmaking-home',
  'screens-matchmaking-guide',
  'screens-matchmaking-stage-moves',
  'screens-matchmaking-stage',
  'screens-matchmaking-private-setup',
  'screens-matchmaking-ratings',
  'screens-matchmaking-result',
  'screens-matchmaking-searching',
  'screens-matchmaking-status',
  'screens-matchmaking-time-control',
  'screens-game-home',
  'screens-game-home-how-to-play',
  'screens-game-home-settings',
  'screens-game-sessions-home',
  'screens-game-sessions-setup',
  'screens-game-sessions-setup-seat',
  'screens-game-sessions-setup-invite',
  'screens-game-sessions-setup-options',
  'screens-game-sessions-setup-clock',
  'screens-game-sessions-private-setup',
  'screens-game-sessions-stage',
  'screens-game-sessions-stage-board-priority',
  'screens-game-sessions-stage-menu',
  'screens-game-sessions-stage-moves',
  'screens-game-sessions-result',
  'screens-history-home',
  'screens-history-games',
  'screens-history-replay',
  'screens-puzzles-import',
  'screens-puzzles-import-source',
  'screens-puzzles-import-status',
  'screens-puzzles-stage',
  'screens-puzzles-stage-line',
  'screens-puzzles-stage-status',
  'screens-puzzles-result',
  'screens-puzzles-home',
  'screens-puzzles-home-advance',
  'screens-puzzles-home-history',
  'screens-puzzles-home-target',
  'screens-puzzles-home-themes',
  'screens-puzzle-packs-stage',
  'screens-puzzle-packs-stage-progress',
  'screens-puzzle-packs-builder',
  'screens-puzzle-packs-builder-board',
  'screens-puzzle-packs-builder-copies',
  'screens-puzzle-packs-builder-details',
  'screens-puzzle-packs-builder-pack-editor',
  'screens-puzzle-packs-builder-pack-preview',
  'screens-puzzle-packs-builder-preview',
  'screens-puzzle-packs-builder-publish',
  'screens-puzzle-packs-edition',
  'screens-puzzle-packs-home',
  'screens-puzzle-packs-home-creations',
  'screens-puzzle-packs-home-history',
  'screens-puzzle-packs-home-playtests',
  'screens-puzzles-review',
  'screens-puzzles-stats',
  'screens-puzzles-stats-log',
  'screens-puzzles-stats-trend',
]);

const SELF_FRAMED_SPACE_BODIES = new Set(['screens-space-home']);

export function storyRoute(id: string, override?: StoryRoute): StoryRoute {
  if (override) return override;
  const family = id.split('--')[0] ?? id;
  const tab = TAB_ROUTES[family];
  if (tab !== undefined) return { pathname: tab, tab: true, spaceBody: false };
  if (SELF_FRAMED_SPACE_BODIES.has(family))
    return { pathname: '/space/story-room', tab: false, spaceBody: 'story' };
  if (SPACE_BODIES.has(family) || family.startsWith(SPACE_BODY_PREFIX))
    return {
      pathname: '/space/story-room',
      tab: false,
      spaceBody: 'shell',
      spaceTitle: storySpaceTitle(family),
    };
  return {
    pathname: STACK_ROUTES[family] ?? '/not-found',
    tab: false,
    spaceBody: false,
  };
}
