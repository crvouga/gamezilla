import type { ProbePoint } from './geometry-audit';

const DESCRIBE = `
  function describe(el) {
    var named = el.getAttribute('data-testid') || el.getAttribute('data-component') || el.getAttribute('aria-label') || '';
    var text = (el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 24);
    return el.localName + (named ? '[' + named + ']' : '') + (text ? ' "' + text + '"' : '');
  }
`;

const NATIVE_CONTROL_SELECTORS = [
  'a[href]',
  'button',
  'input:not([type=hidden])',
  'select',
  'textarea',
  'summary',
  '[role=button]',
  '[role=link]',
  '[role=checkbox]',
  '[role=radio]',
  '[role=switch]',
  '[role=tab]',
  '[role=menuitem]',
  '[role=menuitemcheckbox]',
  '[role=menuitemradio]',
  '[role=option]',
  '[role=slider]',
  '[role=combobox]',
  '[role=textbox]',
];
const TABBABLE_SELECTOR = '[tabindex]:not([tabindex^="-"])';
const CONTROL_SELECTOR = [...NATIVE_CONTROL_SELECTORS, TABBABLE_SELECTOR].join(
  ','
);
const NATIVE_CONTROL = NATIVE_CONTROL_SELECTORS.join(',');

export const GEOMETRY_COLLECT_SCRIPT = `(function () {
  ${DESCRIBE}
  var CONTROL = ${JSON.stringify(CONTROL_SELECTOR)};
  var NATIVE_CONTROL = ${JSON.stringify(NATIVE_CONTROL)};
  var PLAIN = { script: 1, style: 1, noscript: 1, template: 1, option: 1, optgroup: 1, title: 1 };
  var doc = document.documentElement;
  var body = document.body;
  var styles = new Map();
  function style(el) {
    var cached = styles.get(el);
    if (cached) return cached;
    var computed = window.getComputedStyle(el);
    styles.set(el, computed);
    return computed;
  }
  function active(value) { return !!value && value !== 'none'; }
  function overflow(value) {
    return value === 'hidden' || value === 'clip' || value === 'auto' || value === 'scroll' ? value : 'visible';
  }
  function box(r) { return { x: r.left, y: r.top, width: r.width, height: r.height }; }
  function createsBlock(s) {
    return active(s.transform) || active(s.perspective) || active(s.filter) || active(s.backdropFilter) ||
      /layout|paint|strict|content/.test(s.contain || '') || /transform|perspective|filter/.test(s.willChange || '');
  }
  function blockOf(el) {
    var position = style(el).position;
    var up = el.parentElement;
    if (position !== 'fixed' && position !== 'absolute') return up === doc ? null : up;
    for (var a = up; a && a !== doc; a = a.parentElement) {
      var s = style(a);
      if (createsBlock(s) || (position === 'absolute' && s.position !== 'static')) return a;
    }
    return null;
  }
  function hiddenSelf(el, s) {
    return s.display === 'none' || s.visibility === 'hidden' || s.visibility === 'collapse' ||
      el.hasAttribute('hidden');
  }
  var NO_CLIP_RECT = /^rect\\(\\s*0(px)?[,\\s]+0(px)?[,\\s]+0(px)?[,\\s]+0(px)?\\s*\\)$/;
  function visuallyHidden(el, s) {
    if (s.getPropertyValue('clip-path') === 'inset(50%)' || NO_CLIP_RECT.test(s.getPropertyValue('clip') || '')) return true;
    if (overflow(s.overflowX) === 'visible' || overflow(s.overflowY) === 'visible') return false;
    var r = el.getBoundingClientRect();
    return r.width <= 1 && r.height <= 1;
  }
  function removesSubtree(el, s) {
    return s.display === 'none' || s.opacity === '0' || el.hasAttribute('inert') || el.getAttribute('aria-hidden') === 'true' ||
      visuallyHidden(el, s);
  }
  function hasOwnText(el) {
    return Array.prototype.some.call(el.childNodes, function (n) {
      return n.nodeType === 3 && (n.nodeValue || '').trim() !== '';
    });
  }
  function scrollRegion(el, s) {
    return !el.matches(NATIVE_CONTROL) &&
      (s.overflowX === 'auto' || s.overflowX === 'scroll' || s.overflowY === 'auto' || s.overflowY === 'scroll');
  }
  function kindOf(el, s) {
    if (el.matches(CONTROL)) return scrollRegion(el, s) ? 'other' : 'control';
    return !PLAIN[el.localName] && hasOwnText(el) ? 'text' : 'other';
  }
  function clipOf(el, s) {
    if (el.matches('input, textarea')) return 'field';
    if (s.textOverflow === 'ellipsis') return 'ellipsis';
    var clamp = s.getPropertyValue('-webkit-line-clamp') || s.getPropertyValue('line-clamp');
    return clamp && clamp !== 'none' ? 'clamp' : 'none';
  }
  var propagator = style(doc).overflowX !== 'visible' || style(doc).overflowY !== 'visible' ? doc : body;
  var candidates = [];
  var live = new Map();
  var all = Array.prototype.slice.call(body.querySelectorAll('*'));
  all.unshift(body);
  all.forEach(function (el) {
    var s = style(el);
    var parent = el.parentElement;
    var parentLive = el === body ? true : live.get(parent) !== false;
    var open = parentLive && !removesSubtree(el, s);
    live.set(el, open);
    if (!open || hiddenSelf(el, s) || s.display === 'contents' || PLAIN[el.localName]) return;
    var kind = kindOf(el, s);
    var inline = s.display === 'inline';
    var clips = !inline && (overflow(s.overflowX) !== 'visible' || overflow(s.overflowY) !== 'visible');
    var modal = el.getAttribute('aria-modal') === 'true' || el.hasAttribute('data-blocking-layer');
    var ownsOverflow = el !== propagator;
    if (kind === 'other' && !(clips && ownsOverflow) && !modal) return;
    candidates.push({ el: el, s: s, kind: kind, inline: inline, modal: modal, ownsOverflow: ownsOverflow });
  });
  var ids = new Map();
  candidates.forEach(function (c, id) { ids.set(c.el, id); });
  function resolve(next, step) {
    var guard = 0;
    while (next && !ids.has(next) && guard < 512) { next = step(next); guard += 1; }
    return next ? ids.get(next) : null;
  }
  var nodes = candidates.map(function (c, id) {
    var el = c.el;
    var r = el.getBoundingClientRect();
    var clipsHere = c.ownsOverflow && !c.inline;
    return {
      id: id,
      parent: resolve(el.parentElement, function (n) { return n.parentElement; }),
      block: resolve(blockOf(el), blockOf),
      label: describe(el),
      kind: c.kind,
      rect: box(r),
      padding: { x: r.left + el.clientLeft, y: r.top + el.clientTop, width: el.clientWidth, height: el.clientHeight },
      scrollWidth: el.scrollWidth,
      scrollHeight: el.scrollHeight,
      overflowX: clipsHere ? overflow(c.s.overflowX) : 'visible',
      overflowY: clipsHere ? overflow(c.s.overflowY) : 'visible',
      textClip: clipOf(el, c.s),
      fixed: c.s.position === 'fixed' && blockOf(el) === null,
      inline: c.inline,
      pressable: c.s.pointerEvents !== 'none',
      pannable: el.hasAttribute('data-pannable'),
      viewControl: el.closest('[data-view-control]') !== null,
      disabled: el.matches(':disabled') || el.getAttribute('aria-disabled') === 'true',
      modal: c.modal,
      shown: true
    };
  });
  window.__geometryAuditNodes = candidates.map(function (c) { return c.el; });
  var scroller = document.scrollingElement || doc;
  var pageStyle = style(propagator);
  return {
    viewport: { width: doc.clientWidth, height: doc.clientHeight },
    page: {
      overflowX: overflow(pageStyle.overflowX),
      overflowY: overflow(pageStyle.overflowY),
      scrollWidth: scroller.scrollWidth,
      scrollHeight: scroller.scrollHeight
    },
    nodes: nodes
  };
})()`;

export function geometryProbeScript(points: readonly ProbePoint[]): string {
  return `(function (points) {
    ${DESCRIBE}
    var nodes = window.__geometryAuditNodes || [];
    var results = points.map(function (p) {
      var el = nodes[p.id];
      var top = document.elementFromPoint(p.x, p.y);
      if (!el || !top) return 'none';
      if (el.contains(top)) return 'self';
      if (top.contains(el)) return 'ancestor';
      var label = el.closest('label');
      if (label && label.contains(top)) return 'self';
      var pan = el.closest('[data-pannable]');
      if (pan && top.closest('[data-view-control]') && pan.contains(top)) return 'chrome';
      var r = top.getBoundingClientRect();
      return 'other:' + describe(top) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height) + ' at ' + Math.round(r.left) + ',' + Math.round(r.top);
    });
    delete window.__geometryAuditNodes;
    return results;
  })(${JSON.stringify(points)})`;
}
