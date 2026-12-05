import { describe, expect, test } from 'bun:test';
import {
  geometryViolations,
  obstructionViolations,
  probePoints,
} from '@pkgs/a11y-shared-ts/geometry-audit';
import { clipper, node, PHONE, rect, snapshot } from './geometry-fixtures';

function rules(nodes: Parameters<typeof snapshot>[0], page = {}) {
  return geometryViolations(snapshot(nodes, page)).map((v) => v.rule);
}

describe('a usable screen', () => {
  test('controls laid out inside the screen raise nothing', () => {
    const controls = [
      node(0, { rect: rect(16, 16, 168, 48) }),
      node(1, { rect: rect(200, 16, 168, 48) }),
      node(2, { kind: 'text', rect: rect(16, 80, 200, 20) }),
    ];
    expect(rules(controls)).toEqual([]);
  });

  test('a page wider than the screen scrolls sideways', () => {
    expect(rules([], { scrollWidth: PHONE.width + 40 })).toEqual([
      'page-scrolls-sideways',
    ]);
  });

  test('a page that hides its sideways overflow is not reported as scrolling', () => {
    expect(
      rules([], { scrollWidth: PHONE.width + 40, overflowX: 'hidden' })
    ).toEqual([]);
  });
});

describe('a report of content that cannot be reached', () => {
  test('names the box that cuts the label off, or the screen edge', () => {
    const button = clipper(0, rect(16, 700, 70, 44), {
      kind: 'control',
      label: 'button[send]',
    });
    const label = node(1, {
      kind: 'text',
      parent: 0,
      block: 0,
      rect: rect(24, 712, 130, 20),
    });
    const [cut] = geometryViolations(snapshot([button, label]));
    expect(cut?.detail).toContain('inside button[send] 70x44 at 16,700');
    const [past] = geometryViolations(
      snapshot([node(2, { rect: rect(330, 16, 120, 48) })])
    );
    expect(past?.detail).toContain('past the screen edge');
  });
});

describe('text a box shortens with a sign', () => {
  const frame = clipper(0, rect(16, 100, 120, 24), { textClip: 'ellipsis' });
  const inner = node(1, {
    kind: 'text',
    parent: 0,
    block: 0,
    rect: rect(16, 100, 320, 24),
  });

  // regression: geometry-ellipsis-parent-reported-inner-text-cut-off
  test('an inner span under an ellipsis or a line clamp is not cut off', () => {
    expect(rules([frame, inner])).toEqual([]);
    const clamp = clipper(0, rect(16, 100, 120, 24), { textClip: 'clamp' });
    expect(rules([clamp, inner])).toEqual([]);
  });

  test('the same span under a box that shows no sign is cut off', () => {
    const plain = clipper(0, rect(16, 100, 120, 24));
    expect(rules([plain, inner])).toEqual(['content-unreachable']);
  });

  test('a control under an ellipsis is still cut off', () => {
    const control = node(1, {
      parent: 0,
      block: 0,
      rect: rect(16, 100, 320, 24),
    });
    expect(rules([frame, control])).toEqual(['control-unreachable']);
  });
});

describe('content that cannot be reached', () => {
  test('a label wider than the button that hides it is cut off', () => {
    const button = clipper(0, rect(16, 700, 70, 44), { kind: 'control' });
    const label = node(1, {
      kind: 'text',
      parent: 0,
      block: 0,
      rect: rect(24, 712, 130, 20),
    });
    expect(rules([button, label])).toContain('content-unreachable');
  });

  test('the same label inside a scroller can be scrolled to', () => {
    const strip = clipper(0, rect(0, 700, 390, 44), {
      overflowX: 'auto',
      overflowY: 'hidden',
      scrollWidth: 800,
    });
    const tab = node(1, {
      parent: 0,
      block: 0,
      rect: rect(600, 700, 120, 44),
    });
    expect(rules([strip, tab])).toEqual([]);
  });

  test('a control below the screen is reachable only while the page scrolls', () => {
    const control = node(0, { rect: rect(16, 1200, 168, 48) });
    expect(rules([control], { scrollHeight: 1400 })).toEqual([]);
    expect(
      rules([control], { scrollHeight: 1400, overflowY: 'hidden' })
    ).toEqual(['control-unreachable']);
  });

  test('a fixed control below the screen never scrolls into view', () => {
    const control = node(0, { fixed: true, rect: rect(16, 800, 168, 80) });
    expect(rules([control], { scrollHeight: 2000 })).toEqual([
      'control-unreachable',
    ]);
  });

  test('a control past the right edge is unreachable', () => {
    const control = node(0, { rect: rect(330, 16, 120, 48) });
    expect(rules([control])).toEqual(['control-unreachable']);
  });

  test('an absolutely placed control is clipped only by its containing block', () => {
    const decoy = clipper(0, rect(0, 0, 100, 100));
    const placed = node(1, {
      parent: 0,
      block: null,
      rect: rect(16, 300, 168, 48),
    });
    expect(rules([decoy, placed])).toEqual([]);
  });
});

describe('text that is clipped without a sign', () => {
  const frame = rect(16, 100, 120, 24);
  const spilling = { scrollWidth: 260, overflowX: 'hidden' as const };

  test('hidden overflow with no ellipsis is reported', () => {
    const heading = node(0, { kind: 'text', rect: frame, ...spilling });
    expect(rules([heading])).toEqual(['text-silently-clipped']);
  });

  test('an ellipsis or a line clamp says it is shortened', () => {
    const ellipsis = node(0, {
      kind: 'text',
      rect: frame,
      textClip: 'ellipsis',
      ...spilling,
    });
    const clamped = node(1, {
      kind: 'text',
      rect: rect(16, 140, 120, 24),
      textClip: 'clamp',
      scrollHeight: 90,
      overflowY: 'hidden',
    });
    expect(rules([ellipsis, clamped])).toEqual([]);
  });
});

describe('touch targets and overlap', () => {
  test('a control under 24px is too small unless inline or disabled', () => {
    const small = node(0, { rect: rect(16, 16, 20, 20) });
    const inline = node(1, { inline: true, rect: rect(60, 16, 20, 20) });
    const disabled = node(2, { disabled: true, rect: rect(100, 16, 20, 20) });
    expect(rules([small, inline, disabled])).toEqual([
      'touch-target-too-small',
    ]);
  });

  test('two controls drawn over each other overlap, a nested pair does not', () => {
    const first = node(0, { rect: rect(16, 16, 120, 48) });
    const second = node(1, { rect: rect(80, 30, 120, 48) });
    expect(rules([first, second])).toEqual(['controls-overlap']);
    const inner = node(2, { parent: 0, rect: rect(20, 20, 60, 30) });
    expect(rules([first, inner])).toEqual([]);
  });

  test('a control inside a layer over the page may lie over it, two layers may not lie over each other', () => {
    const cell = node(0, { rect: rect(16, 16, 120, 48) });
    const dismiss = node(1, { layers: [7], rect: rect(80, 30, 120, 48) });
    const alert = node(2, { layers: [8], rect: rect(80, 30, 120, 48) });
    expect(rules([cell, dismiss])).toEqual([]);
    expect(rules([dismiss, alert])).toEqual(['controls-overlap']);
    const sibling = node(3, { layers: [7], rect: rect(80, 30, 120, 48) });
    expect(rules([dismiss, sibling])).toEqual(['controls-overlap']);
  });

  test('a barely touching pair is not an overlap', () => {
    const first = node(0, { rect: rect(16, 16, 120, 48) });
    const second = node(1, { rect: rect(135, 16, 120, 48) });
    expect(rules([first, second])).toEqual([]);
  });
});

describe('a viewport the person pans', () => {
  const frame = rect(0, 0, 200, 200);
  const board = (id: number, pannable: boolean) =>
    clipper(id, frame, { pannable, overflowX: 'clip', overflowY: 'clip' });

  // regression: geometry-magnified-board-cells-reported-unreachable
  test('a cell panned out of its viewport is still reachable, unlike one in a plain clip', () => {
    const cell = node(1, { parent: 0, block: 0, rect: rect(260, 20, 40, 40) });
    expect(rules([board(0, true), cell])).toEqual([]);
    expect(rules([board(0, false), cell])).toEqual(['control-unreachable']);
  });

  // regression: geometry-magnified-board-cells-reported-unreachable
  test('the view control floats over its cells; a plain control over them still overlaps', () => {
    const cell = node(1, { parent: 0, block: 0, rect: rect(150, 150, 40, 40) });
    const fit = (viewControl: boolean) =>
      node(2, {
        parent: 0,
        block: 0,
        viewControl,
        rect: rect(120, 160, 80, 36),
      });
    expect(rules([board(0, true), cell, fit(true)])).toEqual([]);
    expect(rules([board(0, true), cell, fit(false)])).toEqual([
      'controls-overlap',
    ]);
  });
});

describe('a board of many small cells', () => {
  function grid(columns: number, rows: number, cell: number) {
    return Array.from({ length: columns * rows }, (_, index) =>
      node(index, {
        rect: rect(
          (index % columns) * cell,
          100 + Math.floor(index / columns) * cell,
          cell,
          cell
        ),
      })
    );
  }

  // regression: geometry-dense-board-cells-reported-under-touch-size
  test('a hundred or more cells of one size share the room a board has', () => {
    expect(rules(grid(15, 15, 22))).toEqual([]);
    expect(rules(grid(20, 20, 19))).toEqual([]);
  });

  test('fewer cells, or a lone small control beside the board, are still reported', () => {
    const few = rules(grid(9, 11, 22));
    expect(few).toHaveLength(99);
    expect(new Set(few)).toEqual(new Set(['touch-target-too-small']));
    const beside = [
      ...grid(15, 15, 22),
      node(900, { rect: rect(100, 600, 20, 20) }),
    ];
    expect(rules(beside)).toEqual(['touch-target-too-small']);
  });
});

describe('dialogs', () => {
  test('controls behind an open dialog are not audited', () => {
    const behind = node(0, { rect: rect(330, 16, 120, 48) });
    const dialog = node(1, {
      kind: 'other',
      modal: true,
      rect: rect(40, 200, 310, 240),
    });
    const close = node(2, { parent: 1, rect: rect(60, 380, 120, 48) });
    expect(rules([behind, dialog, close])).toEqual([]);
  });

  test('a dialog with nothing to press traps the person', () => {
    const dialog = node(0, {
      kind: 'other',
      modal: true,
      rect: rect(40, 200, 310, 240),
    });
    const text = node(1, {
      kind: 'text',
      parent: 0,
      rect: rect(60, 220, 200, 20),
    });
    expect(rules([dialog, text])).toEqual(['modal-without-exit']);
  });

  // regression: geometry-waiting-dialog-reported-as-trap
  test('a dialog that is busy finishing something is waiting, not trapping', () => {
    const dialog = node(0, {
      kind: 'other',
      modal: true,
      waiting: true,
      rect: rect(40, 200, 310, 240),
    });
    const text = node(1, {
      kind: 'text',
      parent: 0,
      rect: rect(60, 220, 200, 20),
    });
    expect(rules([dialog, text])).toEqual([]);
  });

  test('an exit that sits outside the screen does not count', () => {
    const dialog = node(0, {
      kind: 'other',
      modal: true,
      rect: rect(40, 200, 310, 240),
    });
    const close = node(1, { parent: 0, rect: rect(60, 1500, 120, 48) });
    expect(rules([dialog, close])).toContain('modal-without-exit');
  });
});

describe('obstruction', () => {
  const control = node(0, {
    label: 'button[solved-next]',
    rect: rect(16, 16, 168, 48),
  });
  const base = snapshot([control]);

  test('each control is probed at five places inside what is visible', () => {
    const points = probePoints(base);
    expect(points).toHaveLength(5);
    for (const point of points) {
      expect(point.x).toBeGreaterThanOrEqual(16);
      expect(point.x).toBeLessThanOrEqual(184);
    }
  });

  test('a control that something else covers is reported', () => {
    const points = probePoints(base);
    const covered = points.map(() => 'other:div[solved-card]');
    expect(
      obstructionViolations(base, points, covered).map((v) => v.rule)
    ).toEqual(['control-obscured']);
  });

  // regression: geometry-keyboard-only-squares-reported-covered
  test('a control the pointer passes through is neither probed, small nor overlapping', () => {
    const squares = [
      node(0, { pressable: false, rect: rect(16, 16, 20, 20) }),
      node(1, { pressable: false, rect: rect(20, 20, 20, 20) }),
    ];
    expect(probePoints(snapshot(squares))).toEqual([]);
    expect(rules(squares)).toEqual([]);
  });

  test('its own content, an ancestor or a sliver of cover is fine', () => {
    const points = probePoints(base);
    const results = ['self', 'ancestor', 'other:x', 'other:x', 'self'];
    expect(obstructionViolations(base, points, results)).toEqual([]);
  });

  test('a clipped-away part of a control is not probed', () => {
    const frame = clipper(0, rect(0, 0, 390, 30));
    const cut = node(1, { parent: 0, block: 0, rect: rect(16, 24, 100, 4000) });
    expect(probePoints(snapshot([frame, cut]))).toHaveLength(5);
    const hidden = node(2, {
      parent: 0,
      block: 0,
      rect: rect(16, 80, 100, 40),
    });
    expect(probePoints(snapshot([frame, hidden]))).toEqual([]);
  });
});
