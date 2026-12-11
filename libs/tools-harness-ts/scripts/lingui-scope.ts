export const LINGUI_CATALOG_SOURCES = [
  'libs/account-privacy-client-ts/src',
  'libs/app-config-client-ts/src',
  'libs/app-env-client-ts/src',
  'libs/app-root-client-ts/src',
  'libs/auth-client-ts/src',
  'libs/battleship-client-ts/src',
  'libs/billing-client-ts/src',
  'libs/chess-puzzle-client-ts/src',
  'libs/chess-root-client-ts/src',
  'libs/connect-four-client-ts/src',
  'libs/friends-client-ts/src',
  'libs/game-matchmaking-client-ts/src',
  'libs/game-menu-client-ts/src',
  'libs/game-puzzle-client-ts/src',
  'libs/game-session-client-ts/src',
  'libs/hearts-client-ts/src',
  'libs/how-to-play-client-ts/src',
  'libs/light-cycles-client-ts/src',
  'libs/notifications-client-ts/src',
  'libs/numberlink-client-ts/src',
  'libs/observatory-client-ts/src',
  'libs/permissions-client-ts/src',
  'libs/pong-client-ts/src',
  'libs/profile-client-ts/src',
  'libs/puzzle-builder-client-ts/src',
  'libs/puzzle-draft-client-ts/src',
  'libs/puzzle-pack-builder-client-ts/src',
  'libs/puzzle-publication-client-ts/src',
  'libs/puzzle-workspace-client-ts/src',
  'libs/quoridor-client-ts/src',
  'libs/search-client-ts/src',
  'libs/sokoban-client-ts/src',
  'libs/spaces-client-ts/src',
  'libs/synthetic-population-client-ts/src',
  'libs/word-tiles-client-ts/src',
  'pkgs/chess-board-root-client-ts/src',
  'pkgs/design-system-client-ts/src',
  'pkgs/game-board-ui-client-ts/src',
  'pkgs/game-coach-client-ts/src',
  'pkgs/game-ui-client-ts/src',
  'pkgs/space-ui-client-ts/src',
  'pkgs/ui-catalog-client-ts/src',
  'pkgs/ui-devtools-client-ts/src',
  'pkgs/ui-root-client-ts/src',
] as const;

export const LINGUI_MACRO_IMPORT =
  /^import\s+(?!type\b)[^;]*?from\s+['"](?:@lingui\/core|@pkgs\/lingui-solid-client-ts)\/macro['"]/m;

const TEST_FILE = /(^|\/)(?:tests|stories)\/|\.test\.tsx?$/;

export function underCatalogSource(
  relFile: string,
  sources: readonly string[] = LINGUI_CATALOG_SOURCES
): boolean {
  return sources.some((dir) => relFile.startsWith(`${dir}/`));
}

export function macrosOutsideCatalog(
  files: readonly { readonly path: string; readonly text: string }[],
  sources: readonly string[] = LINGUI_CATALOG_SOURCES
): readonly string[] {
  return files
    .filter(
      (file) =>
        /\.tsx?$/.test(file.path) &&
        !TEST_FILE.test(file.path) &&
        LINGUI_MACRO_IMPORT.test(file.text) &&
        !underCatalogSource(file.path, sources)
    )
    .map((file) => file.path);
}
