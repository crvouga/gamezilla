import { afterEach, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  GameLobbyDock,
  GameLobbyScreen,
  GameModeCard,
} from '@pkgs/game-ui-client-ts/game-lobby';
import { Button } from '@pkgs/ui-root-client-ts/button';
import { SCREEN_MAX_WIDTH } from '@pkgs/ui-root-client-ts/screen-base-types';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, render } from '@solidjs/testing-library';

afterEach(cleanup);

const LOBBY_CSS_PATH = join(
  import.meta.dir,
  '../src/game-lobby/game-lobby.module.css'
);

function renderLobby(width: number) {
  return render(() => (
    <ThemeProvider fixedLayout={{ width, height: 900 }}>
      <GameLobbyScreen
        screenId="vs-bot"
        dock={
          <GameLobbyDock>
            <Button title="Set up bot game" variant="solid" size="lg" />
          </GameLobbyDock>
        }
      >
        <GameModeCard
          eyebrow="Play against bots · Unrated"
          title="Battleship"
        />
      </GameLobbyScreen>
    </ThemeProvider>
  ));
}

describe('GameLobbyScreen centering', () => {
  test.each([390, 768, 1024, 1440, 2560])(
    'centers the lobby body column at width %i',
    (width) => {
      const { container } = renderLobby(width);
      const column = container.querySelector<HTMLElement>(
        '[data-component="ScrollViewContent"]'
      );
      if (column === null) throw new Error('Expected ScrollViewContent');
      expect(column.className).toMatch(/\bmx-auto\b/);
      expect(column.className).not.toMatch(/\bself-start\b/);
      expect(column.style.maxWidth).toBe(SCREEN_MAX_WIDTH.menu);
    }
  );

  test('keeps the lobby dock centered instead of left-aligned on wide screens', () => {
    const css = readFileSync(LOBBY_CSS_PATH, 'utf8');
    expect(css).toMatch(/\.dock\s*\{[^}]*justify-content:\s*center;/);
    expect(css).not.toMatch(/\.dock[^{]*\{[^}]*justify-content:\s*flex-start;/);
  });
});
