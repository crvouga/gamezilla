import { afterEach, expect, test } from 'bun:test';
import { LightCyclesBoardView } from '@libs/light-cycles-client-ts/light-cycles-board-view';
import {
  lightCyclesPositionCodec,
  lightCyclesStart,
} from '@libs/light-cycles-shared-ts/light-cycles-position';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import { cleanup, fireEvent } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';
import { renderInDevice } from './render-in-device';

afterEach(cleanup);

function touch(element: HTMLElement, type: string, id: number, x: number) {
  fireEvent(
    element,
    new PointerEvent(type, {
      pointerId: id,
      pointerType: 'touch',
      clientX: x,
      clientY: 110,
      button: 0,
      bubbles: true,
    })
  );
}

test('a spectator can scroll and taking control requires a fresh gesture', () => {
  const [riding, setRiding] = createSignal(false);
  const inputs: unknown[] = [];
  const view = renderInDevice(() => (
    <ThemeProvider fixedLayout={{ width: 390, height: 844 }}>
      <LightCyclesBoardView
        position={lightCyclesPositionCodec(3).encode(lightCyclesStart(3, 3))}
        orientation="white"
        interactive={true}
        sound={false}
        syncKey={0}
        testId="board"
        setup={null}
        hand={null}
        committed={[]}
        commitment={null}
        onAction={() => {}}
        simulation={{
          paused: false,
          stale: false,
          get sides(): readonly 'white'[] {
            return riding() ? ['white'] : [];
          },
          onInput: (side, input) => inputs.push([side, input]),
          onRelease: () => {},
        }}
      />
    </ThemeProvider>
  ));
  const surface = view.getByRole('application', { name: 'Light Cycles arena' });
  const arena = view.getByTestId('board-arena');
  surface.setPointerCapture = () => {};
  const wheel = new WheelEvent('wheel', {
    bubbles: true,
    cancelable: true,
    ctrlKey: true,
    deltaY: -100,
  });
  surface.dispatchEvent(wheel);
  expect(wheel.defaultPrevented).toBe(false);
  touch(surface, 'pointerdown', 1, 100);
  touch(surface, 'pointermove', 1, 80);
  expect(arena.getAttribute('data-follow')).toBe('arena');
  setRiding(true);
  flush();
  expect(view.getByRole('application')).toBe(surface);
  expect(arena.getAttribute('data-follow')).toBe('0');
  touch(arena, 'pointermove', 1, 140);
  touch(arena, 'pointerup', 1, 140);
  expect(inputs).toEqual([]);
  touch(arena, 'pointerdown', 3, 100);
  touch(arena, 'pointermove', 3, 140);
  expect(inputs).toEqual([['white', { round: 1, heading: 'right' }]]);
});
