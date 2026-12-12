import type { Channel } from 'storybook/internal/channels';
import {
  PLAY_FUNCTION_THREW_EXCEPTION,
  STORY_FINISHED,
  STORY_RENDER_PHASE_CHANGED,
  type StoryFinishedPayload,
} from 'storybook/internal/core-events';

type Phase = { storyId: string; newPhase: string };
type ReadinessState = { playing: boolean; inFlight: number };

function clearReadiness(canvas: HTMLElement): void {
  canvas.removeAttribute('data-story-ready');
  canvas.removeAttribute('data-story-status');
  canvas.removeAttribute('data-story-error');
}

function markErrored(canvas: HTMLElement): void {
  canvas.setAttribute('data-story-status', 'error');
  canvas.removeAttribute('data-story-ready');
}

function recordPhase(
  canvas: HTMLElement,
  state: ReadinessState,
  phase: string
): void {
  if (phase === 'loading') {
    state.inFlight += 1;
    canvas.removeAttribute('data-story-ready');
  }
  if (phase === 'playing') state.playing = true;
  if (phase === 'played') state.playing = false;
  if (phase === 'errored' || phase === 'aborted') markErrored(canvas);
}

function recordReporterFailure(
  canvas: HTMLElement,
  event: StoryFinishedPayload
): void {
  if (canvas.hasAttribute('data-story-error')) return;
  const failed = event.reporters
    .filter((report) => report.status === 'failed')
    .map((report) => report.type);
  canvas.setAttribute(
    'data-story-error',
    `${failed.join(', ') || 'Storybook'} reporter failed`
  );
}

function recordFinished(
  canvas: HTMLElement,
  state: ReadinessState,
  event: StoryFinishedPayload
): void {
  state.inFlight = Math.max(0, state.inFlight - 1);
  if (event.status === 'error') {
    recordReporterFailure(canvas, event);
    markErrored(canvas);
    return;
  }
  if (
    state.inFlight > 0 ||
    state.playing ||
    canvas.getAttribute('data-story-status') === 'error'
  )
    return;
  canvas.setAttribute('data-story-status', 'success');
  canvas.setAttribute('data-story-ready', 'true');
}

export function trackStoryReadiness(
  canvas: HTMLElement,
  storyId: string,
  channel: Pick<Channel, 'on' | 'off'>
): () => void {
  const state: ReadinessState = { playing: false, inFlight: 1 };
  clearReadiness(canvas);
  const playError = (error: { message?: string }): void => {
    canvas.setAttribute(
      'data-story-error',
      error.message ?? 'Storybook play failed'
    );
  };
  const phase = (event: Phase): void => {
    if (event.storyId === storyId) recordPhase(canvas, state, event.newPhase);
  };
  const finished = (event: StoryFinishedPayload): void => {
    if (event.storyId === storyId) recordFinished(canvas, state, event);
  };
  channel.on(PLAY_FUNCTION_THREW_EXCEPTION, playError);
  channel.on(STORY_RENDER_PHASE_CHANGED, phase);
  channel.on(STORY_FINISHED, finished);
  return () => {
    channel.off(PLAY_FUNCTION_THREW_EXCEPTION, playError);
    channel.off(STORY_RENDER_PHASE_CHANGED, phase);
    channel.off(STORY_FINISHED, finished);
  };
}
