import { LOADING_FACE_DELAY_MS } from './use-slow-loading';

export function advanceStoryTime(canvasElement: HTMLElement, ms: number): void {
  canvasElement.dispatchEvent(
    new CustomEvent('advance-story-time', { detail: ms })
  );
}

export function outlastLoadingDelay(canvasElement: HTMLElement): void {
  advanceStoryTime(canvasElement, LOADING_FACE_DELAY_MS);
}
