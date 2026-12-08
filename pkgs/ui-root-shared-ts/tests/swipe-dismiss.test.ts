import { describe, expect, test } from 'bun:test';
import {
  moveSwipe,
  shouldDismissSwipe,
  startSwipe,
  swipeBackdropOpacity,
  swipeDirectionFromDelta,
  swipeProgress,
  swipeTransformCss,
} from '@pkgs/ui-root-shared-ts/escape-dismiss-stack';

const DOWN_CONFIG = { directions: ['down'] as const };
const RIGHT_CONFIG = { directions: ['right'] as const };
const SPAN_300 = { spanPx: () => 300 };

describe('swipe-dismiss state machine', () => {
  test('ignores micro-movements below slop and locks once slop is crossed', () => {
    let state = startSwipe({ x: 100, y: 200, timeMs: 0 });
    state = moveSwipe(
      state,
      { x: 100, y: 205, timeMs: 10 },
      DOWN_CONFIG,
      SPAN_300
    );
    expect(state.phase).toBe('pending');

    state = moveSwipe(
      state,
      { x: 100, y: 212, timeMs: 20 },
      DOWN_CONFIG,
      SPAN_300
    );
    expect(state.phase).toBe('dragging');
    if (state.phase === 'dragging') {
      expect(state.direction).toBe('down');
      expect(state.offset).toBe(4);
    }
  });

  test('rejects gestures moving in a disallowed direction or when scroll cannot engage', () => {
    const start = startSwipe({ x: 100, y: 200, timeMs: 0 });
    const horizontal = moveSwipe(
      start,
      { x: 130, y: 202, timeMs: 16 },
      DOWN_CONFIG,
      SPAN_300
    );
    expect(horizontal.phase).toBe('rejected');

    const blockedByScroll = moveSwipe(
      start,
      { x: 100, y: 220, timeMs: 16 },
      DOWN_CONFIG,
      { spanPx: () => 300, canEngage: () => false }
    );
    expect(blockedByScroll.phase).toBe('rejected');
  });
});

describe('swipe-dismiss thresholds and transforms', () => {
  test('dismisses when dragged past distance threshold and clamps reverse motion to 0', () => {
    let state = startSwipe({ x: 100, y: 200, timeMs: 0 });
    state = moveSwipe(
      state,
      { x: 100, y: 210, timeMs: 16 },
      DOWN_CONFIG,
      SPAN_300
    );
    state = moveSwipe(
      state,
      { x: 100, y: 180, timeMs: 32 },
      DOWN_CONFIG,
      SPAN_300
    );
    expect(state.phase).toBe('dragging');
    if (state.phase === 'dragging') expect(state.offset).toBe(0);

    state = moveSwipe(
      state,
      { x: 100, y: 310, timeMs: 250 },
      DOWN_CONFIG,
      SPAN_300
    );
    expect(shouldDismissSwipe(state, DOWN_CONFIG)).toBe(true);
  });

  test('dismisses on a fast flick even below the distance threshold', () => {
    let state = startSwipe({ x: 50, y: 100, timeMs: 0 });
    state = moveSwipe(
      state,
      { x: 60, y: 100, timeMs: 10 },
      RIGHT_CONFIG,
      SPAN_300
    );
    state = moveSwipe(
      state,
      { x: 95, y: 100, timeMs: 40 },
      RIGHT_CONFIG,
      SPAN_300
    );
    expect(state.phase).toBe('dragging');
    if (state.phase === 'dragging') {
      expect(state.offset).toBe(37);
      expect(state.velocity).toBeGreaterThan(0.45);
    }
    expect(shouldDismissSwipe(state, RIGHT_CONFIG)).toBe(true);
  });

  test('computes directional transforms, progress, and backdrop opacity', () => {
    expect(swipeDirectionFromDelta(2, 3)).toBeNull();
    expect(swipeDirectionFromDelta(0, -12)).toBe('up');
    expect(swipeDirectionFromDelta(-14, 2)).toBe('left');
    expect(swipeTransformCss('down', 48)).toBe('translate3d(0px, 48px, 0)');
    expect(swipeTransformCss('up', 48)).toBe('translate3d(0px, -48px, 0)');
    expect(swipeTransformCss('right', 48)).toBe('translate3d(48px, 0px, 0)');
    expect(swipeTransformCss('left', 48)).toBe('translate3d(-48px, 0px, 0)');
    expect(swipeProgress(150, 300)).toBe(0.5);
    expect(swipeBackdropOpacity(0)).toBe(1);
    expect(swipeBackdropOpacity(1)).toBeCloseTo(0.15);
  });
});
