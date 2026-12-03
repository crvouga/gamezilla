import type {
  GameCueTransition,
  TableCue,
} from '@pkgs/turn-game-shared-ts/game-cue';
import { parseNumberlinkAction } from './numberlink-action';
import { decodeNumberlinkDefinition } from './numberlink-definition';
import { connectedPairs, decodeNumberlinkState } from './numberlink-state';
import type {
  NumberlinkAction,
  NumberlinkDefinition,
  NumberlinkState,
} from './numberlink-types';

type Played = {
  readonly board: NumberlinkDefinition;
  readonly from: NumberlinkState;
  readonly to: NumberlinkState;
  readonly action: NumberlinkAction;
};

function readPlayed(transition: GameCueTransition): Played | null {
  const { before, after, action, definition } = transition;
  if (before === null || action === null || definition === undefined)
    return null;
  const board = decodeNumberlinkDefinition(definition);
  const played = parseNumberlinkAction(action);
  if (!board.valid || played === null) return null;
  const from = decodeNumberlinkState(board.value, before);
  const to = decodeNumberlinkState(board.value, after);
  if (!from.valid || !to.valid) return null;
  return { board: board.value, from: from.value, to: to.value, action: played };
}

function strokeCue(played: Played): readonly TableCue[] {
  if (played.action.cells.length === 0) return [];
  const { board, from, to, action } = played;
  const joined =
    connectedPairs(board, to).includes(action.pairId) &&
    !connectedPairs(board, from).includes(action.pairId);
  return [joined ? 'pair-connected' : 'path-extend'];
}

function cutCue(played: Played): readonly TableCue[] {
  const { from, to, action } = played;
  const cut = from.paths.some(
    (path) =>
      path.pairId !== action.pairId &&
      to.paths.find((after) => after.pairId === path.pairId)?.cells.length !==
        path.cells.length
  );
  return cut ? ['path-cut'] : [];
}

export function numberlinkCues(
  transition: GameCueTransition
): readonly TableCue[] {
  if (transition.before === transition.after) return [];
  const played = readPlayed(transition);
  return played === null ? [] : [...strokeCue(played), ...cutCue(played)];
}
