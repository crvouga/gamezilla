import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { splitIllustrationSource } from '@pkgs/vite-workspace-resolver-server-ts/split-illustrations';

const ILLUSTRATION_PATH = resolve(
  import.meta.dir,
  '../../ui-root-client-ts/src/illustration/index.tsx'
);

describe('splitIllustrations', () => {
  test('splits every illustration export into its own side-effect-free virtual module', () => {
    const source = readFileSync(ILLUSTRATION_PATH, 'utf8');
    const split = splitIllustrationSource(source, ILLUSTRATION_PATH);

    expect(split.items.size).toBe(21);
    expect(split.items.has('GamesArt')).toBe(true);
    expect(split.items.has('FriendsArt')).toBe(true);
    expect(split.items.has('VictoryArt')).toBe(true);

    const gamesCode = split.items.get('GamesArt') ?? '';
    expect(gamesCode).toContain('video-game.webp?inline');
    expect(gamesCode).not.toContain('trophy.webp?inline');

    const friendsCode = split.items.get('FriendsArt') ?? '';
    expect(friendsCode).toContain('handshake.webp?inline');
    expect(friendsCode).toContain('export function FriendsArt(');

    expect(split.factoryCode).toContain('export function illustration(');
    expect(split.factoryCode).not.toContain('.webp?inline');
    expect(split.barrelCode).toContain('export { GamesArt }');
    expect(split.barrelCode).toContain('export { FriendsArt }');
  });
});
