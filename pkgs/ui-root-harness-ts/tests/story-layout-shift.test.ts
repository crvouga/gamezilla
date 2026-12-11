import { afterEach, expect, mock, test } from 'bun:test';
import type { LayoutShift } from '@pkgs/assert-root-shared-ts/layout-shift';
import { Channel } from 'storybook/internal/channels';
import { STORY_RENDER_PHASE_CHANGED } from 'storybook/internal/core-events';
import { assertStoryHoldsStill } from '../storybook/story-layout-shift';

const SHIFT: LayoutShift = { value: 0.1, moved: ['menu 0,0,1,1 → 0,9,1,1'] };
const originalReportError = globalThis.reportError;
afterEach(() => {
  globalThis.reportError = originalReportError;
});

function watchedStory() {
  const reported = mock();
  globalThis.reportError = reported;
  const channel = new Channel({});
  const canvas = document.createElement('div');
  let shift: (seen: LayoutShift) => void = () => undefined;
  assertStoryHoldsStill(canvas, 'menu--loading', channel, (onShift) => {
    shift = onShift;
    return () => undefined;
  });
  return { canvas, channel, reported, shift: () => shift(SHIFT) };
}

test('a story that shifts while mounting fails and names what moved', () => {
  const story = watchedStory();
  story.shift();
  expect(story.canvas.getAttribute('data-story-status')).toBe('error');
  expect(story.canvas.getAttribute('data-story-error')).toContain('menu 0,0');
  expect(story.reported).toHaveBeenCalledTimes(1);
});

test('a play function may move things, as a person may', () => {
  const story = watchedStory();
  story.channel.emit(STORY_RENDER_PHASE_CHANGED, {
    storyId: 'menu--loading',
    newPhase: 'playing',
  });
  story.shift();
  expect(story.canvas.hasAttribute('data-story-status')).toBe(false);
  expect(story.reported).not.toHaveBeenCalled();
});
