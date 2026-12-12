import { afterEach, expect, test } from 'bun:test';
import { ContentAttemptControls } from '@libs/game-puzzle-client-ts/content-attempt-controls';
import { useContentAttemptHint } from '@libs/game-puzzle-client-ts/content-attempt-hint';
import {
  type ContentGame,
  ContentGameProvider,
} from '@libs/puzzle-draft-client-ts/game-context';
import { renderWithI18n } from '@pkgs/bun-test-solid-client-ts/render';
import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import type { GameCues } from '@pkgs/turn-game-shared-ts/game-cue';
import type {
  PuzzleContent,
  PuzzleRules,
} from '@pkgs/turn-game-shared-ts/puzzle-content';
import type { PuzzleContentCatalog } from '@pkgs/turn-game-shared-ts/puzzle-content-catalog';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import { createMemo, createSignal, flush } from 'solid-js';

afterEach(cleanup);

function unusedMember(): never {
  throw new Error('Unused fixture member');
}

function gameWith(content: Partial<PuzzleContent>): ContentGame {
  const catalog: PuzzleContentCatalog = { byId: unusedMember };
  return {
    id: 'puzzle-game',
    title: 'Puzzle game',
    content: {
      get rules(): PuzzleRules {
        return unusedMember();
      },
      rulesVersion: 1,
      history: 'snapshots',
      ...content,
    },
    client: {
      get cues(): GameCues {
        return unusedMember();
      },
      Player: unusedMember,
      frame: { stats: {}, turnStatus: unusedMember },
    },
    catalog,
    section: 'play',
    open: () => undefined,
    back: () => undefined,
  };
}

function Controls(props: {
  state: () => string | undefined;
  locked: () => boolean;
  played: string[];
}) {
  const hint = useContentAttemptHint({
    definition: () => 'board',
    standing: {
      progress: () => {
        const state = props.state();
        return state === undefined ? null : { state, complete: props.locked() };
      },
      rulesChanged: () => false,
      unreadable: () => false,
    },
    play: (action) => props.played.push(action),
  });
  return (
    <ContentAttemptControls
      writer={{
        expected: createMemo(() => null),
        pending: () => false,
        error: createMemo<string | null>(() => null),
        execute: () => undefined,
        retry: unusedMember,
      }}
      restart={{
        ask: () => undefined,
        asking: () => false,
        close: () => undefined,
        restart: async () => undefined,
        created: createMemo<string | null>(() => null),
        open: () => undefined,
        replaying: () => false,
        playAgain: async () => undefined,
      }}
      progress={{ complete: false, canUndo: false, canRedo: false }}
      unreadable={false}
      hint={hint}
    />
  );
}

function mount(
  game: ContentGame,
  options: { state?: string | undefined; locked?: boolean } = {}
) {
  const time = createHarnessClock();
  const played: string[] = [];
  const [state, setState] = createSignal<string | undefined>(
    'state' in options ? options.state : 'start'
  );
  const [locked, setLocked] = createSignal(options.locked ?? false);
  renderWithI18n(() => (
    <ClockProvider clock={time.clock} timers={time.timers}>
      <ThemeProvider fixedLayout={{ width: 1440, height: 844 }}>
        <ContentGameProvider value={game}>
          <Controls state={state} locked={locked} played={played} />
        </ContentGameProvider>
      </ThemeProvider>
    </ClockProvider>
  ));
  return { played, setState, setLocked };
}

test('a game that can hint offers a hint that plays its next step', () => {
  const asked: string[][] = [];
  const view = mount(
    gameWith({
      hint: (definition, state) => {
        asked.push([definition, state]);
        return 'next-move';
      },
    })
  );
  fireEvent.click(screen.getByTestId('content-hint'));
  expect(asked).toEqual([['board', 'start']]);
  expect(view.played).toEqual(['next-move']);
});

test('a game that cannot hint shows no hint control', () => {
  mount(gameWith({}));
  expect(screen.queryByTestId('content-hint')).toBeNull();
});

test('the hint is unavailable while the puzzle is finished or unreadable', () => {
  const view = mount(gameWith({ hint: () => 'next-move' }), { locked: true });
  const button = screen.getByTestId('content-hint');
  expect(button).toBeDisabled();
  fireEvent.click(button);
  expect(view.played).toEqual([]);
  view.setLocked(false);
  flush();
  expect(button).toBeEnabled();
});

test('a position with no next step disables the hint until the position changes', () => {
  const view = mount(
    gameWith({
      hint: (_definition, state) => (state === 'start' ? null : 'go'),
    })
  );
  const button = screen.getByTestId('content-hint');
  fireEvent.click(button);
  flush();
  expect(view.played).toEqual([]);
  expect(button).toBeDisabled();
  view.setState('later');
  flush();
  expect(button).toBeEnabled();
  fireEvent.click(button);
  expect(view.played).toEqual(['go']);
});
