/**
 * Story time -- the Storybook canvas runs on a harness clock that only moves
 * when a `play` function advances it, so a story that waits on a timer says
 * so here instead of hoping real time passes.
 */

import { LOADING_FACE_DELAY_MS } from './use-slow-loading';

/** Move the story's clock forward by `ms`. */
export function advanceStoryTime(canvasElement: HTMLElement, ms: number): void {
  canvasElement.dispatchEvent(
    new CustomEvent('advance-story-time', { detail: ms })
  );
}

/**
 * Let a run that is still pending last past {@link LOADING_FACE_DELAY_MS},
 * so its mutation surface shows the loading state it holds back until then.
 */
export function outlastLoadingDelay(canvasElement: HTMLElement): void {
  advanceStoryTime(canvasElement, LOADING_FACE_DELAY_MS);
}
