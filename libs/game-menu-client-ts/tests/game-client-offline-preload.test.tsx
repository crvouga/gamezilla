import { expect, test } from 'bun:test';
import { defineGameClient } from '@libs/game-menu-client-ts/game-client';
import { defineGame } from '@libs/game-session-shared-ts/game-definition';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import type { JSX } from '@solidjs/web';
import { Errored, Loading } from 'solid-js';
import { content, contentFrame } from './game-client-contract-fixtures';

const CSS_PRELOAD_ERROR =
  'Unable to preload CSS for https://app.example/assets/direction-pad-ZtL8uR6k.css';

function isPreloadError(error: unknown): boolean {
  return error instanceof Error && error.message === CSS_PRELOAD_ERROR;
}

async function mountMainMenu(
  MainMenu: (props: { onBackToGames: () => void }) => JSX.Element
): Promise<{
  readonly caught: readonly unknown[];
  readonly unmount: () => void;
}> {
  const caught: unknown[] = [];
  const view = renderWithI18n(() => (
    <Errored
      fallback={(error) => {
        caught.push(error());
        return <div data-testid="boundary" />;
      }}
    >
      <Loading fallback={<div data-testid="loading" />}>
        {MainMenu({ onBackToGames: () => undefined })}
      </Loading>
    </Errored>
  ));
  await view.findByTestId('boundary', undefined, { timeout: 15_000 });
  return { caught, unmount: view.unmount };
}

test('a failed offline board-asset preload does not reject MainMenu and warms once back online', async () => {
  let failPreload = true;
  let attempts = 0;
  const game = defineGameClient({
    shared: defineGame({ id: 'crate-puzzle-offline', puzzleContent: content }),
    title: 'Crate Puzzle',
    caption: 'Push crates onto goals',
    tile: 'crates',
    subtitle: () => 'Push every crate onto a goal, one at a time.',
    loadBoardAssets: async () => {
      attempts += 1;
      if (failPreload) throw new Error(CSS_PRELOAD_ERROR);
    },
    puzzleContent: { cues: () => [], Player: () => null, frame: contentFrame },
  });

  const first = await mountMainMenu((props) => <game.MainMenu {...props} />);
  expect(attempts).toBe(1);
  expect(first.caught.some(isPreloadError)).toBe(false);
  first.unmount();

  failPreload = false;
  const second = await mountMainMenu((props) => <game.MainMenu {...props} />);
  await Promise.resolve();
  expect(attempts).toBe(2);
  expect(second.caught.some(isPreloadError)).toBe(false);
  second.unmount();

  const third = await mountMainMenu((props) => <game.MainMenu {...props} />);
  await Promise.resolve();
  expect(attempts).toBe(2);
  third.unmount();
}, 30_000);
