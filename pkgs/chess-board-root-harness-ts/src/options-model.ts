import { defaultBoardTheme } from '@pkgs/chess-board-root-shared-ts/board-theme';
import type { BoardWorld } from './board-world';
import { readOptions } from './options-reads';
import {
  identifyPreparedPosition,
  PREPARED_OPTIONS,
} from './prepared-positions';

function identifyColors(dark: string, light: string): string {
  const theme = defaultBoardTheme();
  if (dark === theme.darkSquare && light === theme.lightSquare)
    return 'default';
  if (dark === 'green' && light === '#f0d9b5') return 'green and cream';
  if (dark === '#b58863' && light === '#f0d9b5') return 'brown and cream';
  return 'unrecognized ' + dark + '/' + light;
}

const BROAD_MIN_WIDTH = 196;
const SUPPORTED_MAX_WIDTH = 16384;

type OptionsView = ReturnType<typeof readOptions>;
type ProbeView = ReturnType<BoardWorld['app']['probe']>;

function spaceLabel(width: number): 'broad' | 'narrow' {
  return width >= BROAD_MIN_WIDTH ? 'broad' : 'narrow';
}

function chosenSpaceLabel(suppliedWidth: number | undefined): string {
  return suppliedWidth === undefined ? 'none' : spaceLabel(suppliedWidth);
}

function widthLabel(fixed: boolean, roomy: boolean): string {
  if (fixed) return roomy ? 'chosen broad' : 'chosen narrow';
  return roomy ? 'broad' : 'narrow';
}

function legalMarksShown(view: OptionsView, probe: ProbeView): boolean {
  if (probe.legalTargets.length === 0)
    return view.config.highlightLegalMoves !== false;
  return view.marks.some((t) => t.startsWith('dot@') || t.startsWith('ring@'));
}

function lastMoveMarksShown(view: OptionsView, probe: ProbeView): boolean {
  if (probe.lastMove === null) return view.config.highlightLastMove !== false;
  return view.marks.some((t) => t.startsWith('last-move@'));
}

export const readOptionsModel = (w: BoardWorld) => {
  const view = readOptions(w);
  const probe = w.app.probe();
  const roomy =
    view.width >= BROAD_MIN_WIDTH && view.width <= SUPPORTED_MAX_WIDTH;
  const fixed = view.suppliedWidth !== undefined;
  return {
    optionsBoard: {
      position: identifyPreparedPosition(probe.fen, PREPARED_OPTIONS),
      selected: probe.selected !== null,
      held: w.app.view().holding,
      pendingPromotion: w.app.promotionChoices().length > 0,
      interactive: view.config.interactive !== false,
      roomToMove: roomy,
      availableSpace: spaceLabel(view.availableWidth),
      fixedWidth: fixed,
      chosenSpace: chosenSpaceLabel(view.suppliedWidth),
      width: widthLabel(fixed, roomy),
      coordinates: view.coordinates.length > 0,
      legalMarks: legalMarksShown(view, probe),
      lastMoveMarks: lastMoveMarksShown(view, probe),
      colors: identifyColors(view.dark, view.light),
    },
  };
};
