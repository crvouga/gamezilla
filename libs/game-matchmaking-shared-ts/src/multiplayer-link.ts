export const MULTIPLAYER_LINK_ROUTE = '/:gameId/multiplayer';
export function multiplayerLinkRoute(gameId: string): string {
  return `/${encodeURIComponent(gameId)}/multiplayer`;
}
export const LINKED_MULTIPLAYER_PARAM = 'multiplayer';
export const SHARED_MATCHMAKING_SCREEN = 'multiplayer';
