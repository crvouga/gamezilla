import {
  layoutShiftMessage,
  observeLayoutShifts,
} from '@pkgs/assert-root-shared-ts/layout-shift';
import type { Channel } from 'storybook/internal/channels';
import { STORY_RENDER_PHASE_CHANGED } from 'storybook/internal/core-events';

type Phase = { storyId: string; newPhase: string };

export function assertStoryHoldsStill(
  canvas: HTMLElement,
  storyId: string,
  channel: Pick<Channel, 'on' | 'off'>,
  observe: typeof observeLayoutShifts = observeLayoutShifts
): () => void {
  let mounting = true;
  const stop = observe((shift) => {
    if (!mounting) return;
    const message = layoutShiftMessage(shift);
    canvas.setAttribute('data-story-error', message);
    canvas.setAttribute('data-story-status', 'error');
    canvas.removeAttribute('data-story-ready');
    reportError(new Error(`${storyId}: ${message}`));
  });
  const phase = (event: Phase): void => {
    if (event.storyId === storyId && event.newPhase === 'playing')
      mounting = false;
  };
  channel.on(STORY_RENDER_PHASE_CHANGED, phase);
  return () => {
    stop();
    channel.off(STORY_RENDER_PHASE_CHANGED, phase);
  };
}
