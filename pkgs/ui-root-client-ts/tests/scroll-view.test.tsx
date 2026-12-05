import { afterEach, describe, expect, spyOn, test } from 'bun:test';
import {
  ScreenKeyContext,
  screenScrollMemory,
} from '@pkgs/ui-root-client-ts/scroll';
import { ScrollView } from '@pkgs/ui-root-client-ts/scroll-view';
import { cleanup, render } from '@solidjs/testing-library';
import { createSignal, flush } from 'solid-js';

afterEach(() => {
  cleanup();
  screenScrollMemory.forget('/scroll-view-test');
  screenScrollMemory.forget('/scroll-view-other');
});

describe('ScrollView', () => {
  test('restores and remembers scroll position without untracked reactive reads in ref', () => {
    const warn = spyOn(console, 'warn').mockImplementation(() => undefined);
    const error = spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      screenScrollMemory.remember('/scroll-view-test', 180);
      const [screenKey, setScreenKey] = createSignal('/scroll-view-test');
      const [restore, setRestore] = createSignal(true);
      let forwarded: HTMLElement | undefined;
      let scrollEvents = 0;

      const view = render(() => (
        <ScreenKeyContext value={screenKey}>
          <ScrollView
            restorePosition={restore()}
            dataSet={{ testid: 'scroller' }}
            ref={(el) => {
              forwarded = el;
            }}
            onScroll={() => {
              scrollEvents += 1;
            }}
          >
            <p class="text">Body</p>
          </ScrollView>
        </ScreenKeyContext>
      ));

      const scroller = view.getByTestId('scroller');
      expect(forwarded).toBe(scroller);
      expect(scroller.scrollTop).toBe(180);

      scroller.scrollTop = 95;
      scroller.dispatchEvent(new Event('scroll'));
      expect(scrollEvents).toBe(1);
      expect(screenScrollMemory.recall('/scroll-view-test')).toBe(95);

      screenScrollMemory.remember('/scroll-view-other', 45);
      setScreenKey('/scroll-view-other');
      flush();
      expect(scroller.scrollTop).toBe(45);

      setRestore(false);
      flush();
      scroller.scrollTop = 12;
      scroller.dispatchEvent(new Event('scroll'));
      expect(screenScrollMemory.recall('/scroll-view-other')).toBe(45);

      const strictMessages = [...warn.mock.calls, ...error.mock.calls]
        .flat()
        .map(String)
        .filter((msg) => msg.includes('STRICT_READ_UNTRACKED'));
      expect(strictMessages).toEqual([]);
    } finally {
      warn.mockRestore();
      error.mockRestore();
    }
  });
});
