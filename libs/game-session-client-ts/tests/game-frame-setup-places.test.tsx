import { afterEach, describe, expect, test } from 'bun:test';
import { FRAME_NO_PLAY } from '@libs/game-session-client-ts/game-frame-empty';
import type { FramePhase } from '@libs/game-session-client-ts/game-frame-view-types';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { cleanup, fireEvent, screen } from '@solidjs/testing-library';
import { createSignal } from 'solid-js';
import {
  frameProps,
  HOST_CHOICES,
  hostSetup,
  mountFrame,
  setupProps,
  setupSeat,
} from './frame-fixture';

afterEach(cleanup);

function filled(): HTMLElement[] {
  return Array.from(
    document.querySelectorAll<HTMLElement>(
      'button[data-variant="solid"]:not([disabled])'
    )
  );
}

const shown = (id: string): boolean => screen.queryByTestId(id) !== null;

function theLobbyPart1(): void {
  // regression: setup-preview-below-start
  // regression: phone-setup-preview-uninformative
  // regression: setup-preview-tiny
  // regression: setup-how-to-play-misaligned
  // regression: wide-setup-unbalanced
  // regression: setup-desktop-top-strip
  test.each([390, 1440] as const)(
    'at %ipx the lobby holds no board preview and no instructions card',
    (width) => {
      mountFrame(() => setupProps(), width);
      expect(
        document.querySelector('[data-component="GameBoardStage"]')
      ).toBeNull();
      expect(shown('game-session-public')).toBe(false);
      expect(shown('game-session-about')).toBe(false);
      expect(
        document.querySelector('[data-component="GameSection"]')
      ).toBeNull();
    }
  );
}

function theLobbyPart2(): void {
  // regression: setup-seats-nested-cards
  // regression: setup-player-controls-scattered
  // regression: setup-start-far-from-players
  test.each([390, 1440] as const)(
    'at %ipx the seats are one list of rows, Start after them in the same column',
    (width) => {
      mountFrame(() => setupProps(), width);
      const seats = screen.getByTestId('game-session-setup-seats');
      const rows = seats.querySelectorAll('[data-component="MenuRow"]');
      expect(rows).toHaveLength(2);
      expect(seats.querySelector('[data-component="GameSection"]')).toBeNull();
      expect(seats.querySelector('[data-component="Button"]')).toBeNull();
      const start = screen.getByTestId('game-session-start');
      expect(
        seats.compareDocumentPosition(start) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy();
      expect(rows[1]?.textContent).not.toContain('Ready');
      expect(rows[0]?.textContent).toContain('Ready');
    }
  );
}

function theLobbyPart3(): void {
  test('a seat the viewer may change shows its choices on the lobby; one they may not only reads', () => {
    mountFrame(() =>
      setupProps({
        setup: hostSetup({
          seats: [
            setupSeat('white', { kind: 'person', person: 'a' }, 'avery', {
              host: true,
            }),
            setupSeat('black', { kind: 'open' }, 'Open place', {
              choices: HOST_CHOICES,
            }),
          ],
        }),
      })
    );
    expect(shown('game-session-white-choices')).toBe(false);
    expect(screen.getByTestId('game-session-white').tagName).not.toBe('BUTTON');
    expect(shown('game-session-white-take')).toBe(false);
    expect(shown('game-session-black-take')).toBe(true);
  });
}

function theLobbyPart4(): void {
  test('the lobby opens with what is played and keeps its one command in a dock', () => {
    mountFrame(() =>
      setupProps({ goal: 'Count to ten before the other side does.' })
    );
    const mode = screen.getByTestId('game-session-mode');
    expect(mode.querySelector('h1')?.textContent).toBe('Counting race');
    expect(mode.textContent).toContain(
      'Count to ten before the other side does.'
    );
    expect(mode.textContent).toContain('Untimed');
    expect(screen.getByTestId('game-session-unrated').textContent).toBe(
      'Unrated'
    );
    const dock = document.querySelector('[data-component="GameLobbyDock"]');
    expect(dock?.contains(screen.getByTestId('game-session-startable'))).toBe(
      true
    );
    expect(dock?.contains(screen.getByTestId('game-session-start'))).toBe(true);
    const scroller = document.querySelector('[data-component="ScrollView"]');
    expect(scroller?.contains(dock)).toBe(false);
    expect(scroller?.contains(mode)).toBe(true);
  });
}

function theLobbyPart5(): void {
  test('what is agreed sits on the lobby itself; only the private setup opens a sheet', () => {
    mountFrame(() =>
      setupProps({
        setup: hostSetup({
          privateSetup: { complete: false, locked: false },
          options: {
            players: null,
            groups: [
              {
                kind: 'count',
                id: 'rounds',
                label: () => 'Rounds',
                min: 1,
                max: 5,
                default: 3,
                read: () => 3,
                encode: (value) => `rounds:${String(value)}`,
              },
            ],
            position: 'fixture',
            editable: true,
            clock: { minutes: 5, increment: 3 },
          },
        }),
      })
    );
    expect(shown('game-session-setup-options')).toBe(true);
    expect(shown('game-session-minutes')).toBe(true);
    expect(screen.getByTestId('game-session-setup-status').textContent).toBe(
      'Your private setup is incomplete.'
    );
    expect(shown('game-session-setup-random')).toBe(false);
    fireEvent.click(screen.getByTestId('game-session-setup-open'));
    expect(shown('game-session-setup-random')).toBe(true);
    fireEvent.click(screen.getByTestId('game-session-setup-done'));
    expect(shown('game-session-setup-random')).toBe(false);
  });
}

function theLobbyPart6(): void {
  test('a time edited on the clock is kept as its field is left', async () => {
    const chosen: unknown[] = [];
    mountFrame(() =>
      setupProps({
        onChoose: async (input) => {
          chosen.push(input);
        },
        setup: hostSetup({
          options: {
            players: null,
            groups: [],
            position: 'fixture',
            editable: true,
            clock: { minutes: 5, increment: 3 },
          },
        }),
      })
    );
    const minutes = present(
      screen
        .getByTestId('game-session-minutes')
        .querySelector<HTMLInputElement>('input'),
      'the minutes input'
    );
    fireEvent.input(minutes, { target: { value: '10' } });
    fireEvent.change(minutes, { target: { value: '10' } });
    await Promise.resolve();
    expect(chosen).toEqual([{ operation: 'clock', minutes: 10, increment: 3 }]);
  });
}

function theLobbyPart7(): void {
  test('exactly one command is filled: Start when ready, getting ready before that', () => {
    mountFrame(() => setupProps());
    expect(filled().map((button) => button.dataset['testid'])).toEqual([
      'game-session-start',
    ]);
    cleanup();
    mountFrame(() =>
      setupProps({
        setup: hostSetup({
          start: {
            reason: { kind: 'unready', count: 1 },
            hostStarts: false,
            readiness: { ready: false, blocked: false },
            canStart: true,
          },
        }),
      })
    );
    expect(filled().map((button) => button.dataset['testid'])).toEqual([
      'game-session-ready',
    ]);
    expect(screen.queryByTestId('game-session-start')).toBeNull();
    expect(screen.getByTestId('game-session-startable').textContent).toBe(
      'Everyone else is in. Get ready to start.'
    );
  });
}

function theLobbyPart8(): void {
  test('an incomplete private setup is the next thing to do, in place of a readiness that cannot be given', () => {
    mountFrame(() =>
      setupProps({
        setup: hostSetup({
          privateSetup: { complete: false, locked: false },
          start: {
            reason: { kind: 'unready', count: 1 },
            hostStarts: false,
            readiness: { ready: false, blocked: true },
            canStart: true,
          },
        }),
      })
    );
    expect(filled().map((button) => button.dataset['testid'])).toEqual([
      'game-session-setup-arrange',
    ]);
    expect(shown('game-session-ready')).toBe(false);
    fireEvent.click(screen.getByTestId('game-session-setup-arrange'));
    expect(shown('game-session-setup-random')).toBe(true);
  });
}

function theLobbyPart9(): void {
  test('an invitation is answered where the invited person lands', () => {
    const chosen: unknown[] = [];
    mountFrame(() =>
      setupProps({
        viewerSide: null,
        play: FRAME_NO_PLAY,
        onChoose: async (input) => {
          chosen.push(input);
        },
        setup: hostSetup({
          seats: [
            setupSeat('white', { kind: 'person', person: 'a' }, 'avery', {
              host: true,
              ready: true,
            }),
            setupSeat(
              'black',
              { kind: 'invitation', person: 'j' },
              'Invited person: jordan',
              {
                invitation: {
                  mine: true,
                  inviter: 'a',
                  inviterName: 'avery',
                  canAnswer: true,
                  canRevoke: false,
                },
              }
            ),
          ],
          start: {
            reason: { kind: 'invitations', count: 1 },
            hostStarts: false,
            readiness: null,
            canStart: false,
          },
        }),
      })
    );
    expect(
      screen.getByTestId('game-session-black-invitation').textContent
    ).toContain('avery invites you to play Second side.');
    expect(filled().map((button) => button.dataset['testid'])).toEqual([
      'game-session-black-accept',
    ]);
    fireEvent.click(screen.getByTestId('game-session-black-accept'));
    expect(chosen).toEqual([{ operation: 'accept', side: 'black' }]);
  });
}

describe('the lobby', () => {
  theLobbyPart1();
  theLobbyPart2();
  theLobbyPart3();
  theLobbyPart4();
  theLobbyPart5();
  theLobbyPart6();
  theLobbyPart7();
  theLobbyPart8();
  theLobbyPart9();
});

function aSeatPart1(): void {
  // regression: setup-change-player-vague
  test('names every choice the host has, the holder it has marked', () => {
    mountFrame(() => setupProps());
    const text = (id: string) => screen.getByTestId(id).textContent ?? '';
    expect(screen.queryByTestId('game-session-black-bot')).toBeNull();
    expect(screen.queryByTestId('custom-black-difficulty-medium')).toBeNull();
    expect(screen.getByTestId('game-session-black-local')).toBeTruthy();
    expect(text('game-session-black-invitable')).toContain('jordan');
    expect(text('game-session-black-take')).toContain('Me');
    expect(text('game-session-black-open')).toContain('Open seat');
    expect(text('game-session-black-close')).toContain('Closed seat');
  });
}

function aSeatPart2(): void {
  test('a choice is sent and holds the other rows meanwhile', async () => {
    let accept: () => void = () => undefined;
    const chosen: unknown[] = [];
    mountFrame(() =>
      setupProps({
        onChoose: (input) => {
          chosen.push(input);
          return new Promise<void>((resolve) => {
            accept = resolve;
          });
        },
      })
    );
    fireEvent.click(screen.getByTestId('game-session-black-open'));
    expect(chosen).toEqual([{ operation: 'open', side: 'black' }]);
    expect(screen.getByTestId('game-session-black-take')).toBeDisabled();
    fireEvent.click(screen.getByTestId('game-session-black-close'));
    expect(chosen).toHaveLength(1);
    accept();
    await Promise.resolve();
    await Promise.resolve();
    expect(screen.getByTestId('game-session-black-take')).not.toBeDisabled();
  });
}

function aSeatPart3(): void {
  test('a refused choice keeps every row to try again', async () => {
    mountFrame(() =>
      setupProps({
        error: 'Only the host may change who sits here.',
        onChoose: () => Promise.reject(new Error('refused')),
      })
    );
    fireEvent.click(screen.getByTestId('game-session-black-open'));
    await Promise.resolve();
    await Promise.resolve();
    expect(screen.getByTestId('game-session-black-open')).not.toBeDisabled();
    expect(screen.getByTestId('game-session-error').textContent).toContain(
      'Only the host may change who sits here.'
    );
  });
}

function aSeatPart4(): void {
  test('inviting a person is one press, someone seated cannot be pressed', () => {
    const chosen: unknown[] = [];
    mountFrame(() =>
      setupProps({
        onChoose: async (input) => {
          chosen.push(input);
        },
      })
    );
    expect(screen.getByTestId('game-session-black-seated')).toBeDisabled();
    fireEvent.click(screen.getByTestId('game-session-black-invitable'));
    expect(chosen).toEqual([
      { operation: 'invite', side: 'black', person: 'jordan-id' },
    ]);
  });
}

describe('a seat', () => {
  aSeatPart1();
  aSeatPart2();
  aSeatPart3();
  aSeatPart4();
});

describe('the confirmation', () => {
  // regression: game-finish-unmounts-confirmation
  test.each(['resign', 'cancel'] as const)(
    '%s is confirmed over its screen and survives the game finishing under it',
    async (operation) => {
      const [phase, setPhase] = createSignal<FramePhase>(
        operation === 'resign' ? 'active' : 'configuring'
      );
      let acknowledge: () => void = () => undefined;
      const acknowledgment = new Promise<void>((resolve) => {
        acknowledge = resolve;
      });
      const choose = async (): Promise<void> => {
        setPhase(operation === 'resign' ? 'completed' : 'cancelled');
        await acknowledgment;
      };
      const view = mountFrame(() =>
        operation === 'resign'
          ? frameProps({ phase: phase(), onChoose: choose })
          : setupProps({ phase: phase(), onChoose: choose })
      );
      const menu = view.queryByTestId('game-session-commands');
      if (operation === 'resign' && menu !== null) fireEvent.click(menu);
      fireEvent.click(view.getByTestId(`game-session-${operation}`));
      expect(
        view.getByTestId(`game-session-${operation}-confirm`)
      ).toBeInTheDocument();
      fireEvent.click(view.getByTestId(`game-session-${operation}-confirm`));
      expect(view.queryByTestId(`game-session-${operation}`)).toBeNull();
      expect(view.queryAllByRole('dialog').length).toBeGreaterThan(0);
      acknowledge();
      const done = await view.findByTestId(`game-session-${operation}-done`);
      expect(view.getByText('Game finished')).toBeInTheDocument();
      fireEvent.click(done);
      expect(view.queryByTestId(`game-session-${operation}-done`)).toBeNull();
      const outcome = view.getByRole('dialog', { name: 'Game over' });
      expect(
        outcome.contains(view.getByTestId('game-session-result-headline'))
      ).toBe(true);
    }
  );
});
