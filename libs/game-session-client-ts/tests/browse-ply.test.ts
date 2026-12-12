import { expect, test } from 'bun:test';
import { browsePly } from '@libs/game-session-client-ts/browse-ply';

test('board travel steps or jumps without seeking beyond the record', () => {
  const visited: number[] = [];
  const seek = (ply: number) => visited.push(ply);
  const browse = browsePly(3, 8, seek);
  browse('back');
  browse('forward');
  browse('start');
  browse('end');
  browsePly(0, 8, seek)('back');
  browsePly(8, 8, seek)('forward');
  browsePly(0, 0, seek)('end');
  expect(visited).toEqual([2, 4, 0, 8]);
});
