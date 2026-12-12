import {
  createFitObserver,
  settleBeforePaint,
} from '@pkgs/ui-root-client-ts/observe-element-resize';
import { type Accessor, createEffect, createSignal } from 'solid-js';

const SMALLEST_BOARD = 200;

const FILLED_WITHIN = 2;

export function boardRoomLimit(room: {
  width: number;
  height: number;
  chrome: number;
  boardWidth: number;
  boardHeight: number;
  smallest?: number | undefined;
}): number | undefined {
  if (room.boardWidth <= 0 || room.boardHeight <= 0) return undefined;
  const tall = room.height - room.chrome;
  const spare = tall - room.boardHeight;
  if (spare >= 0 && spare < FILLED_WITHIN) {
    const leftOver =
      room.boardHeight <= room.boardWidth ? Math.floor(spare) : 0;
    return Math.max(
      room.smallest ?? SMALLEST_BOARD,
      Math.min(Math.floor(room.width), Math.ceil(room.boardWidth) + leftOver)
    );
  }
  const fitted = Math.floor((tall * room.boardWidth) / room.boardHeight);
  return Math.max(
    room.smallest ?? SMALLEST_BOARD,
    Math.min(Math.floor(room.width), fitted)
  );
}

function smallestIn(style: CSSStyleDeclaration): number | undefined {
  const set = Number.parseFloat(
    style.getPropertyValue('--game-board-smallest')
  );
  return Number.isFinite(set) && set > 0 ? set : undefined;
}

const ROUNDING_STEP = 4;

const FIT_TRIES = 8;

function isRoundingStep(
  board: { readonly width: number; readonly height: number },
  limit: number,
  height: number,
  stepped: boolean
): boolean {
  return (
    !stepped && height === board.height && board.width - limit < ROUNDING_STEP
  );
}

export function boardRoomFit(
  room: Parameters<typeof boardRoomLimit>[0] & {
    heightAt: (width: number) => number;
    allowWrappedChrome?: boolean;
  }
): number | undefined {
  let board = { width: room.boardWidth, height: room.boardHeight };
  let limit = boardRoomLimit(room);
  let stepped = false;
  for (let tries = 0; tries < FIT_TRIES; tries++) {
    if (limit === undefined || limit >= board.width) return limit;
    const height = room.heightAt(limit);
    if (height >= board.height && !room.allowWrappedChrome) {
      if (!isRoundingStep(board, limit, height, stepped)) return undefined;
      stepped = true;
      limit = Math.max(room.smallest ?? SMALLEST_BOARD, limit - ROUNDING_STEP);
      continue;
    }
    board = { width: limit, height };
    if (height + room.chrome <= room.height) return limit;
    limit = boardRoomLimit({
      ...room,
      boardWidth: board.width,
      boardHeight: board.height,
    });
  }
  return limit;
}

type RoomFitCache = {
  readonly key: string;
  readonly fit: number | undefined;
};

export function createBoardRoomFitter(): (
  room: Parameters<typeof boardRoomFit>[0]
) => number | undefined {
  let cache: RoomFitCache | undefined;
  return (room) => {
    const key = [
      room.width,
      room.height,
      room.chrome,
      room.boardWidth,
      room.boardHeight,
      room.smallest,
      room.allowWrappedChrome === true,
    ].join(' ');
    if (cache?.key === key) return cache.fit;
    const fit = boardRoomFit(room);
    cache = { key, fit };
    return fit;
  };
}

function wholeHeight(
  element: HTMLElement,
  round: (height: number) => number,
  fallback: number
): number {
  const exact = element.getBoundingClientRect().height;
  return exact > 0 ? round(exact) : fallback;
}

function boardContentHeight(surface: HTMLElement): number {
  if (surface.scrollHeight > surface.offsetHeight) return surface.scrollHeight;
  return surface.getBoundingClientRect().height || surface.offsetHeight;
}

function heightAt(
  stage: HTMLElement,
  surface: HTMLElement,
  width: number
): number {
  const prior = stage.style.getPropertyValue('--game-board-room');
  stage.style.setProperty('--game-board-room', `${width}px`);
  const height = boardContentHeight(surface);
  if (prior === '') stage.style.removeProperty('--game-board-room');
  else stage.style.setProperty('--game-board-room', prior);
  return height;
}

export function createStageRoomFit(
  root: Accessor<HTMLElement | undefined>,
  region: Accessor<HTMLElement | undefined>,
  board: Accessor<HTMLElement | undefined>
): Accessor<number | undefined> {
  const [limit, setLimit] = createSignal<number>();
  createEffect(
    () => [root(), region(), board()] as const,
    ([stage, box, surface]) => {
      const view = stage?.ownerDocument.defaultView;
      if (!stage || !box || !surface || !view) return undefined;
      const read = createRoomFitRead({ stage, box, surface, view }, setLimit);
      read();
      const cancelSettle = settleBeforePaint(view, read);
      const observer = createFitObserver(view, read);
      for (const target of [stage.parentElement, stage, box, surface])
        if (target !== null) observer?.observe(target);
      view.addEventListener('resize', read);
      return () => {
        cancelSettle();
        observer?.disconnect();
        view.removeEventListener('resize', read);
      };
    }
  );
  return limit;
}

type RoomFitParts = {
  readonly stage: HTMLElement;
  readonly box: HTMLElement;
  readonly surface: HTMLElement;
  readonly view: Window;
};

function drawnBoardWidth(surface: HTMLElement): number {
  const board =
    surface.querySelector('[data-board-drawing]') ??
    (surface.childElementCount === 1 ? surface.firstElementChild : null);
  if (board instanceof HTMLElement) {
    const width = board.offsetWidth;
    if (width > 0) return Math.min(width, surface.offsetWidth);
  }
  return surface.offsetWidth;
}

function pixels(length: string): number {
  return Number.parseFloat(length) || 0;
}

export function stageChrome(stage: HTMLElement, box: HTMLElement): number {
  const style = getComputedStyle(stage);
  const gap = pixels(style.rowGap);
  const board = box.getBoundingClientRect();
  const rows = new Map<number, number>();
  for (const row of stage.children) {
    if (row === box || !(row instanceof HTMLElement)) continue;
    const rect = row.getBoundingClientRect();
    const beside = rect.left >= board.right - 1 || rect.right <= board.left + 1;
    if (rect.height === 0 || beside) continue;
    const top = Math.round(rect.top);
    rows.set(top, Math.max(rows.get(top) ?? 0, Math.ceil(rect.height)));
  }
  let chrome = pixels(style.paddingTop) + pixels(style.paddingBottom);
  for (const height of rows.values()) chrome += height + gap;
  return Math.ceil(chrome);
}

function createRoomFitRead(
  parts: RoomFitParts,
  report: (limit: number | undefined) => void
): () => number | undefined {
  const { stage, box, surface, view } = parts;
  const fit = createBoardRoomFitter();
  return () => {
    const cell = stage.parentElement;
    if (cell === null) {
      report(undefined);
      return undefined;
    }
    const style = view.getComputedStyle(cell);
    const fixed = style.getPropertyValue('--game-stage-room');
    if (
      fixed.trim() !== '1' ||
      surface.querySelector('[data-board-fits="itself"]') !== null
    ) {
      report(undefined);
      return undefined;
    }
    const limit = fit({
      width: box.clientWidth,
      height: Math.min(
        cell.clientHeight,
        wholeHeight(cell, Math.floor, cell.clientHeight)
      ),
      allowWrappedChrome: stage.dataset['viewportFit'] === 'square',
      chrome: stageChrome(stage, box),
      boardWidth: drawnBoardWidth(surface),
      boardHeight: boardContentHeight(surface),
      smallest: smallestIn(style),
      heightAt: (width) => heightAt(stage, surface, width),
    });
    report(limit);
    return limit;
  };
}
