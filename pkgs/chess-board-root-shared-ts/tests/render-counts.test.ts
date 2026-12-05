import { describe, expect, it } from 'bun:test';
import {
  createRenderCounter,
  isChessBoardDevInstrumentation,
} from '@pkgs/chess-board-root-shared-ts/render-counts';

const DEV_FLAG = '__CHESS_BOARD_DEV__';

describe('createRenderCounter', () => {
  it('no-ops when disabled', () => {
    const c = createRenderCounter(false);
    c.bump('pieces');
    expect(c.snapshot().pieces).toBe(0);
  });

  it('counts and resets when enabled', () => {
    const c = createRenderCounter(true);
    c.bump('squares');
    c.bump('pieces');
    c.bump('pieces');
    expect(c.snapshot()).toEqual({
      squares: 1,
      pieces: 2,
      arrows: 0,
      feedback: 0,
      ghost: 0,
    });
    c.reset();
    expect(c.snapshot().pieces).toBe(0);
  });
});

describe('isChessBoardDevInstrumentation', () => {
  it('is false unless the explicit flag is set', () => {
    const prev: unknown = Reflect.get(globalThis, DEV_FLAG);
    Reflect.deleteProperty(globalThis, DEV_FLAG);
    expect(isChessBoardDevInstrumentation()).toBe(false);
    Reflect.set(globalThis, DEV_FLAG, true);
    expect(typeof isChessBoardDevInstrumentation()).toBe('boolean');
    if (prev === undefined) Reflect.deleteProperty(globalThis, DEV_FLAG);
    else Reflect.set(globalThis, DEV_FLAG, prev);
  });
});
