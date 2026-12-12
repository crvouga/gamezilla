export type CompetitorScreen = {
  readonly screenshot: string;
  readonly label: string;
  readonly story: string;
  readonly storyTitle: string;
};

export const COMPETITOR_CATALOG = 'docs/competitor-ui-catalog';

export const COMPARISON_VIEWPORT = { width: 390, height: 844 } as const;

export const competitorScreens: readonly CompetitorScreen[] = [
  {
    screenshot: 'chess-com-main-menu-1.png',
    label: 'Chess.com play menu',
    story: 'screens-game-home--with-puzzles-and-settings',
    storyTitle: 'Screens/Space/Game home/Home · With puzzles and settings',
  },
  {
    screenshot: 'chess-com-main-menu-2.png',
    label: 'Chess.com play menu, more open',
    story: 'screens-game-home--shared-choices',
    storyTitle: 'Screens/Space/Game home/Home · Shared choices',
  },
  {
    screenshot: 'chess-com-choose-time-1.png',
    label: 'Chess.com choose time',
    story: 'screens-matchmaking-home--choose-time-control',
    storyTitle: 'Screens/Space/Matchmaking/Home · Choose time control',
  },
  {
    screenshot: 'chess-com-game-session-setup-1.png',
    label: 'Chess.com game session setup',
    story: 'screens-game-sessions-setup--host-with-options',
    storyTitle: 'Screens/Space/Game sessions/Setup · Host with options',
  },
  {
    screenshot: 'chess-com-game-session-play-friend-1.png',
    label: 'Chess.com play a friend',
    story: 'screens-game-sessions-home--no-game',
    storyTitle: 'Screens/Space/Game sessions/Home · No game',
  },
  {
    screenshot: 'chess-com-game-session-choose-bot-1.png',
    label: 'Chess.com choose a bot',
    story: 'screens-game-sessions-setup--bot-table-many-bots',
    storyTitle: 'Screens/Space/Game sessions/Setup · Bot table many bots',
  },
  {
    screenshot: 'chess-com-game-session-bot-1.png',
    label: 'Chess.com game against a bot',
    story: 'screens-game-sessions-stage--against-bot',
    storyTitle: 'Screens/Space/Game sessions/Stage · Against bot',
  },
  {
    screenshot: 'chess-com-game-session-endgame-modal-1.png',
    label: 'Chess.com bot game over',
    story: 'screens-game-sessions-result--you-win',
    storyTitle: 'Screens/Space/Game sessions/Result · You win',
  },
  {
    screenshot: 'chess-com-matchmaking-searching-1.png',
    label: 'Chess.com searching for an opponent',
    story: 'screens-matchmaking-searching--searching',
    storyTitle: 'Screens/Space/Matchmaking/Searching · Searching',
  },
  {
    screenshot: 'chess-com-matchmaking-vs-1.png',
    label: 'Chess.com opponent found',
    story: 'screens-matchmaking-stage--no-moves-yet',
    storyTitle: 'Screens/Space/Matchmaking/Stage · No moves yet',
  },
  {
    screenshot: 'chess-com-matchmaking-playing-1.png',
    label: 'Chess.com matched game in play',
    story: 'screens-matchmaking-stage--matched',
    storyTitle: 'Screens/Space/Matchmaking/Stage · Matched',
  },
  {
    screenshot: 'chess-com-matchmaking-endgame-board-1.png',
    label: 'Chess.com finished board',
    story: 'screens-games-chess-board--checkmated',
    storyTitle: 'Screens/Space/Boards/Chess/Board · Checkmated',
  },
  {
    screenshot: 'chess-com-matchmaking-endgame-modal-1.png',
    label: 'Chess.com game-over result',
    story: 'screens-matchmaking-result--after-the-game',
    storyTitle: 'Screens/Space/Matchmaking/Result · After the game',
  },
  {
    screenshot: 'chess-com-game-review-1.png',
    label: 'Chess.com game review summary',
    story: 'screens-games-chess-review--report',
    storyTitle: 'Screens/Space/Coach/Game review · Report',
  },
  {
    screenshot: 'chess-com-game-review-2.png',
    label: 'Chess.com coach on one move',
    story: 'screens-games-chess-review--slip',
    storyTitle: 'Screens/Space/Coach/Game review · Slip',
  },
  {
    screenshot: 'chess-com-play-coach-2.png',
    label: 'Chess.com coach beside the board',
    story: 'screens-games-chess-coach--last-move',
    storyTitle: 'Screens/Space/Coach/Playing a bot · Last move',
  },
  {
    screenshot: 'chess-com-play-coach-3.png',
    label: 'Chess.com coach during a game',
    story: 'screens-games-chess-coach--hint-move',
    storyTitle: 'Screens/Space/Coach/Playing a bot · Hint move',
  },
  {
    screenshot: 'chess-com-puzzle-1.png',
    label: 'Chess.com puzzle in play',
    story: 'screens-puzzles-stage--solving',
    storyTitle: 'Screens/Space/Puzzles/Stage · Solving',
  },
  {
    screenshot: 'chess-com-puzzle-2.png',
    label: 'Chess.com puzzle hint',
    story: 'screens-puzzles-stage--ask-for-hint',
    storyTitle: 'Screens/Space/Puzzles/Stage · Ask for hint',
  },
  {
    screenshot: 'chess-com-puzzle-hint-1.png',
    label: 'Chess.com puzzle hint on the board',
    story: 'screens-puzzles-stage--hint',
    storyTitle: 'Screens/Space/Puzzles/Stage · Hint',
  },
  {
    screenshot: 'chess-com-puzzle-hint-2.png',
    label: 'Chess.com puzzle solved',
    story: 'screens-puzzles-stage--correct-move',
    storyTitle: 'Screens/Space/Puzzles/Stage · Correct move',
  },
  {
    screenshot: 'chess-com-stats-1.png',
    label: 'Chess.com ratings list',
    story: 'screens-matchmaking-home--ratings',
    storyTitle: 'Screens/Space/Matchmaking/Home · Ratings',
  },
  {
    screenshot: 'flow-free-choose-pack-1.png',
    label: 'Flow Free pack list',
    story: 'screens-puzzle-packs-home--populated',
    storyTitle: 'Screens/Space/Puzzle packs/Home · Populated',
  },
  {
    screenshot: 'flow-free-choose-puzzle-1.png',
    label: 'Flow Free puzzle grid in a pack',
    story: 'screens-games-numberlink-catalog--first-threads',
    storyTitle: 'Screens/Space/Boards/Numberlink/Catalog · First threads',
  },
  {
    screenshot: 'flow-free-play-puzzle-1.png',
    label: 'Flow Free puzzle in play',
    story: 'screens-games-numberlink-puzzle--fresh',
    storyTitle: 'Screens/Space/Boards/Numberlink/Puzzle · Fresh',
  },
  {
    screenshot: 'flow-free-play-puzzle-2.png',
    label: 'Flow Free puzzle partly linked',
    story: 'screens-games-numberlink-puzzle--in-progress',
    storyTitle: 'Screens/Space/Boards/Numberlink/Puzzle · In progress',
  },
  {
    screenshot: 'flow-free-endgame-modal-1.png',
    label: 'Flow Free level complete',
    story: 'screens-games-numberlink-puzzle--next-puzzle',
    storyTitle: 'Screens/Space/Boards/Numberlink/Puzzle · Next puzzle',
  },
  {
    screenshot: 'unblockme-choose-puzzle-1.png',
    label: 'Unblock Me puzzle list',
    story: 'screens-games-sokoban-catalog--first-warehouse',
    storyTitle: 'Screens/Space/Boards/Sokoban/Catalog · First warehouse',
  },
  {
    screenshot: 'unblockme-play-puzzle-1.png',
    label: 'Unblock Me puzzle in play',
    story: 'screens-games-sokoban-puzzle--fresh',
    storyTitle: 'Screens/Space/Boards/Sokoban/Puzzle · Fresh',
  },
  {
    screenshot: 'barricade-matchmaking-1.png',
    label: 'Barricade matched game',
    story: 'screens-games-quoridor-classic--your-turn',
    storyTitle: 'Screens/Space/Boards/Quoridor/Classic · Your turn',
  },
  {
    screenshot: 'barricade-matchmaking-endgame-modal.png',
    label: 'Barricade game over',
    story: 'screens-matchmaking-result--after-the-game',
    storyTitle: 'Screens/Space/Matchmaking/Result · After the game',
  },
  {
    screenshot: 'words-with-friends-in-progress-games.png',
    label: 'Words With Friends games in progress',
    story: 'screens-history-games--populated',
    storyTitle: 'Screens/Space/History/Games · Populated',
  },
  {
    screenshot: 'words-with-friends-play.png',
    label: 'Words With Friends board in play',
    story: 'screens-games-word-tiles-board--your-turn',
    storyTitle: 'Screens/Space/Boards/Word Tiles/Board · Your turn',
  },
];
