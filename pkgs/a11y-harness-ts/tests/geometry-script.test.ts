import { describe, expect, test } from 'bun:test';
import type { ProbePoint } from '@pkgs/a11y-shared-ts/geometry-audit';
import {
  GEOMETRY_COLLECT_SCRIPT,
  geometryProbeScript,
} from '@pkgs/a11y-shared-ts/geometry-script';
import type { GeometrySnapshot } from '@pkgs/a11y-shared-ts/geometry-snapshot';
import { Window } from 'happy-dom';

type Laid = {
  readonly rect?: readonly [number, number, number, number];
  readonly scroll?: readonly [number, number];
  readonly client?: readonly [number, number];
};

function setup(html: string, laid: Record<string, Laid> = {}) {
  const window = new Window({
    settings: {
      enableJavaScriptEvaluation: true,
      suppressInsecureJavaScriptEnvironmentWarning: true,
    },
  });
  const document = window.document;
  document.body.innerHTML = html;
  const root = document.documentElement;
  Object.defineProperty(root, 'clientWidth', { value: 390 });
  Object.defineProperty(root, 'clientHeight', { value: 844 });
  for (const [id, layout] of Object.entries(laid)) {
    const element = document.getElementById(id);
    if (element === null) throw new Error(`no #${id}`);
    const [x, y, width, height] = layout.rect ?? [0, 0, 100, 40];
    element.getBoundingClientRect = () =>
      new window.DOMRect(x, y, width, height);
    const [clientWidth, clientHeight] = layout.client ?? [width, height];
    const [scrollWidth, scrollHeight] = layout.scroll ?? [width, height];
    for (const [name, value] of Object.entries({
      clientWidth,
      clientHeight,
      scrollWidth,
      scrollHeight,
      clientLeft: 0,
      clientTop: 0,
    })) {
      Object.defineProperty(element, name, { value, configurable: true });
    }
  }
  return { window, document };
}

function execute<T>(window: Window, script: string): T {
  const host = window.document.createElement('script');
  host.textContent = `window.__geometryResult = ${script}`;
  window.document.body.appendChild(host);
  return Reflect.get(window, '__geometryResult');
}

function collect(html: string, laid: Record<string, Laid> = {}) {
  const { window, document } = setup(html, laid);
  const result = execute<GeometrySnapshot>(window, GEOMETRY_COLLECT_SCRIPT);
  const named = (label: string) =>
    result.nodes.find((candidate) => candidate.label.startsWith(label));
  return { result, named, window, document };
}

describe('collecting the layout of a page', () => {
  test('reads the box, padding box and scroll size of each control and text', () => {
    const { result, named } = collect(
      '<button id="go" data-testid="go">Go</button><p id="copy">Hello there</p>',
      {
        go: { rect: [16, 700, 168, 44] },
        copy: { rect: [16, 100, 300, 20], scroll: [420, 20] },
      }
    );
    expect(result.viewport).toEqual({ width: 390, height: 844 });
    expect(named('button[go]')?.kind).toBe('control');
    expect(named('button[go]')?.rect).toEqual({
      x: 16,
      y: 700,
      width: 168,
      height: 44,
    });
    expect(named('p')?.kind).toBe('text');
    expect(named('p')?.scrollWidth).toBe(420);
  });

  test('leaves out what a person cannot see or use', () => {
    const { result } = collect(
      [
        '<button id="none" style="display:none">None</button>',
        '<button id="gone" hidden>Gone</button>',
        '<div aria-hidden="true"><button id="aria">Aria</button></div>',
        '<div inert><button id="inert">Inert</button></div>',
        '<div style="opacity:0"><button id="faded">Faded</button></div>',
        '<button id="seen">Seen</button>',
      ].join('')
    );
    expect(result.nodes.map((node) => node.label)).toEqual(['button "Seen"']);
  });
});

describe('text that is only for assistive technology', () => {
  // regression: geometry-visually-hidden-title-reported-cut-off
  test('a pinhole that clips its content hides everything inside it', () => {
    const { result } = collect(
      '<div id="where" style="position:absolute;overflow-x:hidden;overflow-y:hidden">' +
        '<p id="title"><span id="name">Connect Four</span></p></div>' +
        '<button id="seen">Seen</button>',
      {
        where: { rect: [12, 31, 1, 1] },
        title: { rect: [12, 31, 109, 22] },
        name: { rect: [12, 31, 109, 22] },
      }
    );
    expect(result.nodes.map((node) => node.label)).toEqual(['button "Seen"']);
  });

  // regression: geometry-visually-hidden-title-reported-cut-off
  test('a clip path that cuts away the whole box hides what is inside it', () => {
    const { result } = collect(
      '<div style="clip-path:inset(50%)"><p>Said aloud only</p></div>' +
        '<button id="seen">Seen</button>'
    );
    expect(result.nodes.map((node) => node.label)).toEqual(['button "Seen"']);
  });

  test('a clip rectangle with no area hides what is inside it', () => {
    const { result } = collect(
      '<div style="clip:rect(0px, 0px, 0px, 0px)"><p>Said aloud only</p></div>' +
        '<button id="seen">Seen</button>'
    );
    expect(result.nodes.map((node) => node.label)).toEqual(['button "Seen"']);
  });

  test('a small box that lets its content show is still audited', () => {
    const { result } = collect(
      '<div id="dot" style="overflow:visible"><p id="note">Visible note</p></div>',
      { dot: { rect: [0, 0, 1, 1] }, note: { rect: [0, 0, 100, 20] } }
    );
    expect(result.nodes.map((node) => node.label)).toEqual([
      'p "Visible note"',
    ]);
  });
});

describe('a field whose value is longer than the box', () => {
  // regression: geometry-field-value-reported-silently-clipped
  test('scrolls its own text, so it is marked as a field', () => {
    const { named } = collect(
      '<input id="seed" data-testid="seed" value="a long value">' +
        '<textarea id="note" data-testid="note">words</textarea>' +
        '<p id="plain">Words</p>'
    );
    expect(named('input[seed]')?.textClip).toBe('field');
    expect(named('textarea[note]')?.textClip).toBe('field');
    expect(named('p')?.textClip).toBe('none');
  });
});

describe('content a closed disclosure skips painting', () => {
  // regression: geometry-closed-disclosure-text-reported-cut-off
  test('the box is audited but what it holds is not', () => {
    const { result } = collect(
      '<div id="panel" style="content-visibility:hidden"><p id="help">Arrows to move</p></div>' +
        '<button id="seen">Seen</button>'
    );
    expect(result.nodes.map((node) => node.label)).toEqual(['button "Seen"']);
  });
});

describe('a control the pointer passes through', () => {
  test('is marked as not pressable', () => {
    const { named } = collect(
      '<button id="sq" data-testid="sq" style="pointer-events:none">a1</button>' +
        '<button id="go" data-testid="go">Go</button>'
    );
    expect(named('button[sq]')?.pressable).toBe(false);
    expect(named('button[go]')?.pressable).toBe(true);
  });
});

describe('a viewport the person pans', () => {
  // regression: geometry-magnified-board-cells-reported-unreachable
  test('is marked pannable, and its view control is marked', () => {
    const { named } = collect(
      '<div id="board" data-pannable="" data-testid="board" style="overflow-x:hidden;overflow-y:hidden">' +
        '<button data-testid="cell">1</button>' +
        '<div data-view-control=""><button data-testid="fit">Fit</button></div></div>',
      { board: { rect: [0, 0, 200, 200] } }
    );
    expect(named('div[board]')?.pannable).toBe(true);
    expect(named('button[cell]')?.viewControl).toBe(false);
    expect(named('button[fit]')?.viewControl).toBe(true);
  });
});

describe('a dialog that is busy', () => {
  test('is marked as waiting only while something inside it is busy', () => {
    const { result } = collect(
      '<div id="a" data-testid="a" role="dialog" aria-modal="true"><button disabled aria-busy="true">Saving</button></div>' +
        '<div id="b" data-testid="b" role="dialog" aria-modal="true"><button disabled>Save</button></div>'
    );
    const waiting = (name: string) =>
      result.nodes.find((node) => node.label.startsWith(name))?.waiting;
    expect(waiting('div[a]')).toBe(true);
    expect(waiting('div[b]')).toBe(false);
  });
});

describe('a scrolling region that takes focus', () => {
  test('is a place content scrolls in, not a control to press', () => {
    const { named } = collect(
      '<div id="log" data-testid="log" tabindex="0" style="overflow-y:auto">Log</div>' +
        '<div id="card" data-testid="card" tabindex="0">Card</div>' +
        '<button id="menu" data-testid="menu" style="overflow-y:auto">Menu</button>'
    );
    expect(named('div[log]')?.kind).toBe('other');
    expect(named('div[card]')?.kind).toBe('control');
    expect(named('button[menu]')?.kind).toBe('control');
  });
});

describe('collecting the structure of a page', () => {
  test('marks a modal dialog and keeps the page overflow it propagates', () => {
    const { result, named } = collect(
      '<div id="d" role="dialog" aria-modal="true"><button>Close</button></div>',
      {}
    );
    expect(named('div')?.modal).toBe(true);
    expect(named('button')?.modal).toBe(false);
    expect(result.page.overflowX).toBe('visible');
  });

  test('sees overflow, ellipsis and the inline flag of an element', () => {
    const { named } = collect(
      '<span id="a" style="display:block;overflow-x:hidden;overflow-y:hidden;text-overflow:ellipsis">Long title here</span>' +
        '<a id="l" href="/x" style="display:inline">link</a>',
      { a: { rect: [0, 0, 100, 20], scroll: [300, 20] } }
    );
    const title = named('span');
    expect(title?.overflowX).toBe('hidden');
    expect(title?.textClip).toBe('ellipsis');
    expect(named('a')?.inline).toBe(true);
  });

  test('an absolutely placed control skips a clipping parent that is not its containing block', () => {
    const { named } = collect(
      '<div id="outer" data-testid="outer" style="position:relative;overflow-x:hidden;overflow-y:hidden">' +
        '<div id="mid" data-testid="mid" style="position:static;overflow-x:hidden;overflow-y:hidden">' +
        '<button id="pin" style="position:absolute">Pin</button>' +
        '</div></div>',
      { outer: { rect: [0, 0, 390, 300] }, mid: { rect: [0, 0, 100, 100] } }
    );
    const outer = named('div[outer]');
    const mid = named('div[mid]');
    expect(mid?.block).toBe(outer?.id);
    expect(named('button')?.block).toBe(outer?.id);
    expect(named('button')?.parent).toBe(mid?.id);
  });

  test('a fixed control is fixed unless a transformed ancestor holds it', () => {
    const { named } = collect(
      '<button id="a" style="position:fixed">Free</button>' +
        '<div style="transform:translateX(0)"><button id="b" style="position:fixed">Held</button></div>'
    );
    expect(named('button "Free"')?.fixed).toBe(true);
    expect(named('button "Held"')?.fixed).toBe(false);
  });
});

describe('a layer laid over the page', () => {
  const page =
    '<button id="cell" data-testid="cell">Cell</button>' +
    '<div id="layer" style="position:fixed">Game over' +
    '<button id="again">Again</button><button id="close">Close</button></div>' +
    '<div id="plain" style="position:fixed"><button id="lone">Lone</button></div>' +
    '<div id="empty" style="position:fixed"></div>';
  const laid = {
    cell: { rect: [0, 0, 100, 40] as const },
    again: { rect: [0, 100, 100, 40] as const },
    close: { rect: [0, 150, 100, 40] as const },
    lone: { rect: [0, 200, 100, 40] as const },
  };

  function top(pick: string) {
    const { window, document } = setup(page, laid);
    const snapshot = execute<GeometrySnapshot>(window, GEOMETRY_COLLECT_SCRIPT);
    document.elementFromPoint = () => document.getElementById(pick);
    const points: ProbePoint[] = [{ id: 0, x: 10, y: 10 }];
    const results = execute<string[]>(window, geometryProbeScript(points));
    return { snapshot, results };
  }

  // regression: geometry-layer-with-a-way-out-reported-as-covering
  test('a layer that says something and holds controls is a deliberate cover', () => {
    const { results, snapshot } = top('layer');
    expect(results).toEqual(['layer']);
    const layersOf = (name: string) =>
      snapshot.nodes.find((node) => node.label.startsWith(name))?.layers ?? [];
    expect(layersOf('button[cell]')).toEqual([]);
    expect(layersOf('button "Again"')).toHaveLength(1);
  });

  test('a wrapper around one control, or an empty cover, is not a layer', () => {
    expect(top('plain').results[0]).toStartWith('other:');
    expect(top('empty').results[0]).toStartWith('other:');
    const { snapshot } = top('empty');
    expect(
      snapshot.nodes.find((node) => node.label.startsWith('button "Lone"'))
        ?.layers
    ).toEqual([]);
  });
});

describe('probing what is on top', () => {
  function probe(
    html: string,
    top: (
      document: Window['document']
    ) => ReturnType<Window['document']['elementFromPoint']>
  ) {
    const { window, document } = setup(html);
    execute<GeometrySnapshot>(window, GEOMETRY_COLLECT_SCRIPT);
    document.elementFromPoint = () => top(document);
    const points: ProbePoint[] = [{ id: 0, x: 10, y: 10 }];
    return execute<string[]>(window, geometryProbeScript(points));
  }

  test('names the control itself, an ancestor, something else, or nothing', () => {
    const page =
      '<div id="wrap"><button id="b">Press</button></div><p id="p">Over</p>';
    const own = probe(page, (d) => d.getElementById('b'));
    const above = probe(page, (d) => d.getElementById('wrap'));
    const other = probe(page, (d) => d.getElementById('p'));
    const none = probe(page, () => null);
    expect([own, above, none]).toEqual([['self'], ['ancestor'], ['none']]);
    expect(other[0]).toStartWith('other:p');
  });

  // regression: geometry-magnified-board-cells-reported-unreachable
  test('a view control over a pannable viewport is chrome, not cover', () => {
    const page =
      '<div id="pan" data-pannable="" style="overflow-x:hidden;overflow-y:hidden"><button id="cell">c</button>' +
      '<div data-view-control=""><button id="fit">Fit</button></div></div>';
    const { window, document } = setup(page, {
      pan: { rect: [0, 0, 200, 200] },
    });
    const snapshot = execute<GeometrySnapshot>(window, GEOMETRY_COLLECT_SCRIPT);
    const cell = snapshot.nodes.find((node) =>
      node.label.startsWith('button "c"')
    );
    document.elementFromPoint = () => document.getElementById('fit');
    const result = execute<string[]>(
      window,
      geometryProbeScript([{ id: cell?.id ?? -1, x: 10, y: 10 }])
    );
    expect(result).toEqual(['chrome']);
  });
});
