import { describe, expect, test } from 'bun:test';
import { eventConstructor } from '@pkgs/bun-test-solid-client-ts/native-event';
import { createFocusTarget } from '@pkgs/ui-root-client-ts/focus';
import { createMeasure } from '@pkgs/ui-root-client-ts/measure';
import { mountApplication } from '@pkgs/ui-root-client-ts/mount';
import { Pressable } from '@pkgs/ui-root-client-ts/pressable';
import { createScrollTarget } from '@pkgs/ui-root-client-ts/scroll';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { TextInput } from '@pkgs/ui-root-client-ts/text-input';
import { fireEvent, render } from '@solidjs/testing-library';
import {
  type Accessor,
  createEffect,
  createSignal,
  For,
  flush,
  Show,
} from 'solid-js';

function byTestId(testId: string): HTMLElement {
  const element = document.querySelector<HTMLElement>(
    `[data-testid="${testId}"]`
  );
  if (element === null) throw new Error(`no element ${testId}`);
  return element;
}

function toggleFlag(value: boolean): boolean {
  return !value;
}

describe('Pressable', () => {
  test('a button by default: press, toggle and current state as ARIA', () => {
    let presses = 0;
    const [on, setOn] = createSignal(false);
    const press = () => {
      presses += 1;
      setOn(toggleFlag);
    };
    render(() => (
      <Pressable
        testId="p"
        onPress={press}
        pressed={on()}
        selected={on()}
        aria-label="Follow"
        aria-expanded={on()}
        aria-controls="menu"
        aria-haspopup="menu"
        direction="horizontal"
        align="center"
        gap="sm"
        paddingX="lg"
        shape="control"
        minHeight="row"
        grow
      />
    ));
    const button = byTestId('p');
    expect(button.tagName).toBe('BUTTON');
    expect(button.getAttribute('type')).toBe('button');
    expect(button.getAttribute('data-component')).toBe('Pressable');
    expect([...button.classList]).toEqual([
      'clickable',
      'clickableTint',
      'flex-row',
      'items-center',
      'flex-1',
      'min-h-ui-control-lg',
      'gap-ui-sm',
      'px-ui-lg',
      'rounded-control',
    ]);
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(button.hasAttribute('aria-current')).toBe(false);
    fireEvent.click(button);
    expect(presses).toBe(1);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.getAttribute('aria-current')).toBe('true');
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(button.getAttribute('aria-controls')).toBe('menu');
    expect(button.getAttribute('aria-haspopup')).toBe('menu');
    expect(button.getAttribute('aria-label')).toBe('Follow');
  });
});

describe('Pressable', () => {
  test('disabled swallows presses and drops the tint', () => {
    let presses = 0;
    render(() => (
      <Pressable testId="p" disabled tint onPress={() => (presses += 1)} />
    ));
    const button = byTestId('p');
    expect(button.hasAttribute('disabled')).toBe(true);
    fireEvent.click(button);
    expect(presses).toBe(0);
    expect([...button.classList]).toEqual([
      'clickable',
      'flex-col',
      'opacity-disabled',
      'cursor-not-allowed',
    ]);
  });
});

describe('Pressable', () => {
  test('href makes it a link; onPress takes a plain click, not a modified one', () => {
    let presses = 0;
    render(() => (
      <>
        <Pressable testId="plain" href="/games" current="page" />
        <Pressable
          testId="handled"
          href="/games"
          onPress={() => (presses += 1)}
        />
        <Pressable testId="off" href="/games" disabled />
      </>
    ));
    const plain = byTestId('plain');
    expect(plain.tagName).toBe('A');
    expect(plain.getAttribute('href')).toBe('/games');
    expect(plain.getAttribute('aria-current')).toBe('page');
    const handled = byTestId('handled');
    expect(fireEvent.click(handled)).toBe(false);
    expect(presses).toBe(1);
    expect(fireEvent.click(handled, { metaKey: true })).toBe(true);
    expect(presses).toBe(1);
    const off = byTestId('off');
    expect(off.hasAttribute('href')).toBe(false);
    expect(off.getAttribute('aria-disabled')).toBe('true');
  });
});

describe('Pressable', () => {
  test('focus changes are reported, and tabStop false leaves the tab order', () => {
    const seen: boolean[] = [];
    render(() => (
      <Pressable
        testId="p"
        tabStop={false}
        onFocusChange={(focused) => seen.push(focused)}
      />
    ));
    const button = byTestId('p');
    expect(button.getAttribute('tabindex')).toBe('-1');
    button.focus();
    button.blur();
    expect(seen).toEqual([true, false]);
  });
});

describe('focus targets', () => {
  test('focus moves to whichever component holds the target', () => {
    const [value, setValue] = createSignal('');
    const [shown, setShown] = createSignal(true);
    const field = createFocusTarget();
    const region = createFocusTarget();
    const unheld = createFocusTarget();
    render(() => (
      <>
        <Show when={shown()}>
          <TextInput
            focusTarget={field.target}
            value={value()}
            onChangeText={setValue}
            label="Name"
          />
        </Show>
        <Pressable testId="region" focusTarget={region.target} />
      </>
    ));
    expect(unheld.focus()).toBe(false);
    expect(unheld.mounted()).toBe(false);
    expect(field.focus()).toBe(true);
    expect(document.activeElement?.tagName).toBe('INPUT');
    expect(region.focus()).toBe(true);
    expect(document.activeElement).toBe(byTestId('region'));
    region.blur();
    expect(document.activeElement).not.toBe(byTestId('region'));
    setShown(false);
    flush();
    expect(field.mounted()).toBe(false);
    expect(field.focus()).toBe(false);
  });
});

function elementsMatching(prefix: string): HTMLElement[] {
  return Array.from(
    document.querySelectorAll<HTMLElement>(`[data-testid^="${prefix}"]`)
  );
}

function ScrollFixture(props: {
  selected: Accessor<number>;
  current: ReturnType<typeof createScrollTarget>;
}) {
  createEffect(
    () => props.selected(),
    () => {
      props.current.scrollIntoView({ inline: 'center' });
    }
  );
  return (
    <For each={[0, 1, 2]}>
      {(index) => (
        <StackVertical
          testId={`item-${index}`}
          scrollTarget={
            index === props.selected() ? props.current.target : undefined
          }
        />
      )}
    </For>
  );
}

describe('scroll targets', () => {
  test('an effect reveals the component the target moves to', () => {
    const [selected, setSelected] = createSignal(0);
    const current = createScrollTarget();
    const revealed: string[] = [];
    render(() => <ScrollFixture selected={selected} current={current} />);
    for (const item of elementsMatching('item-')) {
      item.scrollIntoView = () => {
        revealed.push(item.getAttribute('data-testid') ?? '');
      };
    }
    setSelected(2);
    flush();
    expect(revealed.at(-1)).toBe('item-2');
    expect(revealed).not.toContain('item-1');
  });
});

describe('scroll targets', () => {
  test('a scroller-scoped reveal moves only the nearest scroller, on the axes it names', () => {
    const current = createScrollTarget();
    let pageReveals = 0;
    render(() => (
      <StackVertical testId="page">
        <StackVertical testId="strip">
          <StackVertical testId="item" scrollTarget={current.target} />
        </StackVertical>
      </StackVertical>
    ));
    const strip = byTestId('strip');
    const page = byTestId('page');
    page.scrollIntoView = () => {
      pageReveals += 1;
    };
    strip.style.overflowX = 'auto';
    page.style.overflowY = 'auto';
    for (const [element, width] of [
      [strip, 200],
      [page, 390],
    ] as const) {
      Object.defineProperty(element, 'clientWidth', { value: width });
      Object.defineProperty(element, 'scrollWidth', { value: 1000 });
      Object.defineProperty(element, 'clientHeight', { value: 100 });
      Object.defineProperty(element, 'scrollHeight', { value: 2000 });
      element.getBoundingClientRect = () => new DOMRect(0, 0, width, 100);
    }
    byTestId('item').getBoundingClientRect = () =>
      new DOMRect(500, 900, 40, 40);
    expect(
      current.scrollIntoView({
        inline: 'center',
        behavior: 'instant',
        scope: 'scroller',
      })
    ).toBe(true);
    expect(strip.scrollLeft).toBe(420);
    expect(page.scrollLeft).toBe(0);
    expect(page.scrollTop).toBe(0);
    expect(pageReveals).toBe(0);
  });

  test('scrolling an unheld target does nothing', () => {
    expect(createScrollTarget().scrollIntoView()).toBe(false);
  });
});

function recordFrameSizes(
  frame: ReturnType<typeof createMeasure>,
  seen: string[]
): void {
  createEffect(
    () => `${frame.width()}x${frame.height()}`,
    (size) => {
      seen.push(size);
    }
  );
}

describe('measure', () => {
  test('reports the held component in whole px and follows layout events', () => {
    let size = { width: 320.7, height: 200.2 };
    const seen: string[] = [];
    render(() => {
      const frame = createMeasure();
      recordFrameSizes(frame, seen);
      return <StackVertical testId="frame" measureTarget={frame.target} />;
    });
    const frame = byTestId('frame');
    frame.getBoundingClientRect = () =>
      new DOMRect(0, 0, size.width, size.height);
    frame.dispatchEvent(new Event('ui-testing:element-layout'));
    expect(seen.at(-1)).toBe('320x200');
    size = { width: 480, height: 300 };
    frame.dispatchEvent(new Event('ui-testing:element-layout'));
    expect(seen.at(-1)).toBe('480x300');
  });
});

function renderEmptyStack() {
  return <StackVertical />;
}

function hidePage(): void {
  const PageEvent = eventConstructor(window);
  window.dispatchEvent(new PageEvent('pagehide'));
}

describe('mountApplication', () => {
  test('renders into the mount element, replacing the boot markup', () => {
    const host = document.createElement('div');
    host.id = 'root';
    host.innerHTML = '<p>Loading</p>';
    document.body.append(host);
    let hidden = 0;
    const unmount = mountApplication(() => <StackVertical testId="app" />, {
      onPageHide: () => (hidden += 1),
    });
    expect(host.textContent).toBe('');
    expect(host.querySelector('[data-testid="app"]')).not.toBeNull();
    hidePage();
    expect(hidden).toBe(1);
    unmount();
    expect(host.querySelector('[data-testid="app"]')).toBeNull();
    hidePage();
    expect(hidden).toBe(1);
    host.remove();
  });

  test('a missing mount element is an error, not a silent blank page', () => {
    expect(() =>
      mountApplication(renderEmptyStack, { rootId: 'absent' })
    ).toThrow('no #absent element');
  });
});
