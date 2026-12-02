import { Chess } from 'chess.js';

/**
 * Runs `body` while counting chess.js legal-move generations, then restores
 * the generator on the prototype, even when `body` throws.
 */
export function withMoveGenerationCounter<T>(
  body: (generations: () => number) => T
): T {
  const original: unknown = Reflect.get(Chess.prototype, '_moves');
  if (typeof original !== 'function') throw new Error('chess.js has no _moves');
  let generations = 0;
  Reflect.set(
    Chess.prototype,
    '_moves',
    function (this: Chess, ...args: unknown[]) {
      generations += 1;
      return original.apply(this, args);
    }
  );
  try {
    return body(() => generations);
  } finally {
    Reflect.set(Chess.prototype, '_moves', original);
  }
}
