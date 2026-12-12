import { expect, test } from 'bun:test';
import { createCoachDialogue } from '@pkgs/game-coach-shared-ts/coach-dialogue';
import {
  CoachVoiceProvider,
  useCoachCue,
} from '@pkgs/ui-root-client-ts/coach-voice';
import { SpeakingAvatar } from '@pkgs/ui-root-client-ts/speaking-avatar';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { fireEvent, screen } from '@solidjs/testing-library';
import { createEffect, createSignal, flush } from 'solid-js';
import { renderUi } from './render';

test('only game events speak and the settings switch never replays a line', async () => {
  const said: string[] = [];
  const [text, setText] = createSignal('Welcome back');
  function Board() {
    const say = useCoachCue();
    return (
      <>
        <SpeakingAvatar message={text()} />
        <button type="button" onClick={() => say({ concept: 'gameStarted' })}>
          Play
        </button>
      </>
    );
  }
  const { clock } = renderUi(() => (
    <CoachVoiceProvider
      createDialogue={createCoachDialogue}
      value={(args) => {
        createEffect(args, (line) => {
          if (line.enabled) said.push(line.text);
        });
        return { isLoading: () => false, isSpeaking: () => false };
      }}
    >
      <SurfaceStackProvider>
        <Board />
      </SurfaceStackProvider>
    </CoachVoiceProvider>
  ));
  await Promise.resolve();
  flush();
  expect(screen.getByText('Coach')).toBeInTheDocument();
  setText('Your move');
  flush();
  expect(said).toEqual([]);
  fireEvent.click(screen.getByText('Play'));
  flush();
  expect(said).toEqual(["Let's play."]);
  fireEvent.click(screen.getByText('Play'));
  flush();
  expect(said).toHaveLength(1);
  clock.advance(9000);
  fireEvent.click(screen.getByText('Play'));
  flush();
  expect(said).toHaveLength(1);
  clock.advance(30000);
  fireEvent.click(screen.getByRole('button', { name: 'Coach settings' }));
  flush();
  const mute = screen.getByRole('switch', { name: 'Mute coach' });
  fireEvent.click(mute);
  flush();
  expect(mute).toHaveAttribute('aria-checked', 'true');
  fireEvent.click(screen.getByText('Play'));
  flush();
  expect(said).toHaveLength(1);
  fireEvent.click(mute);
  flush();
  expect(mute).toHaveAttribute('aria-checked', 'false');
  expect(said).toEqual(["Let's play."]);
});

test('Coach only nods for a new line, even if the same text is delivered again', () => {
  const [line, setLine] = createSignal({ text: '', hushed: false });
  renderUi(() => (
    <SpeakingAvatar message={line().text} hushed={line().hushed} />
  ));
  const face = document.querySelector('[data-component="CoachFace"]');
  const nod = (text: string, hushed = false) => {
    setLine({ text, hushed });
    flush();
    return face?.getAttribute('data-nod');
  };
  expect(nod('Opening')).toBe('first');
  expect(nod('Opening')).toBe('first');
  expect(nod('Goal', true)).toBe('first');
  expect(nod('Goal')).toBe('first');
  expect(nod('Hint')).toBe('odd');
  expect(nod('Hint')).toBe('odd');
  expect(nod('Next hint')).toBe('even');
});
