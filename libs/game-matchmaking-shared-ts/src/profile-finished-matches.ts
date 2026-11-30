import sql from '@pkgs/sql-root-shared-ts/sql';
import type { MultiplayerGame, MultiplayerOutcome } from './game-state';
import type { MultiplayerRoster } from './multiplayer-roster';

export type ProfileFinishedMatch = MultiplayerRoster &
  Pick<MultiplayerGame, 'id' | 'fen' | 'time_control'> & {
    readonly outcome: Exclude<MultiplayerOutcome, 'ongoing' | 'aborted'>;
    readonly created_at: string;
  };

/** Every finished match the viewer played, including the third and fourth seats. */
export function profileFinishedMatchesSql(viewer: string) {
  return sql<ProfileFinishedMatch>`SELECT id, fen, time_control, outcome, created_at, white_id, black_id, red_id, blue_id
    FROM chess_multiplayer_games
    WHERE (white_id = ${viewer} OR black_id = ${viewer} OR red_id = ${viewer} OR blue_id = ${viewer})
      AND outcome IN ('white', 'black', 'red', 'blue', 'draw') AND deleted_at IS NULL
    ORDER BY created_at DESC, id ASC`;
}
