import { expect, spyOn, test } from 'bun:test';
import { auditTree } from '@pkgs/a11y-shared-ts/audit';
import { byId, page } from './dom';

const SQUARE = '<button role="gridcell" aria-label="Square">Square</button>';
const BOARD = `<div id="target" role="grid" aria-label="Board">${`<div role="row">${SQUARE.repeat(8)}</div>`.repeat(8)}</div>`;

// regression: a11y-audit-recomputes-styles
test('one audit computes each element’s style at most once', () => {
  const document = page(BOARD);
  const view = document.defaultView;
  if (view === null) throw new Error('the page has no window');
  const computed = spyOn(view, 'getComputedStyle');

  expect(auditTree(byId(document, 'target'))).toEqual([]);

  expect(computed.mock.calls.length).toBeGreaterThan(0);
  expect(computed.mock.calls.length).toBeLessThanOrEqual(
    document.querySelectorAll('*').length
  );
  computed.mockRestore();
});

test('a later audit reads the styles afresh', () => {
  const document = page(
    '<div id="target"><div id="cover" style="display:none"><button></button></div></div>'
  );
  const root = byId(document, 'target');
  expect(auditTree(root)).toEqual([]);

  byId(document, 'cover').removeAttribute('style');

  expect(auditTree(root).map((failure) => failure.rule)).toEqual(['97a4e1']);
});
