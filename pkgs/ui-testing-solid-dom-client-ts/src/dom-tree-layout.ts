import type { ElementLayout } from '@pkgs/ui-testing-root-shared-ts/driver';
import { MULTI_APP_ACTOR_FRAME } from '@pkgs/ui-testing-solid-dom-shared-ts/snapshot-frame';
import { drainBounded } from './dom-bounds';
import { installElementLayout } from './dom-layout';

export type TreeLayoutFrame = {
  readonly width: number;
  readonly height: number;
};

type SizeHint = { w?: number; h?: number };

const DEFAULT_ICON = 40;
const DEFAULT_ROW = 44;
const DEFAULT_TEXT_H = 22;

const COMPONENT_SIZE: Record<string, SizeHint> = {
  ScreenBaseHeader: { h: 56 },
  AppTabBar: { h: 56 },
  AppBar: { h: 58 },
  TopBar: { h: 56 },
  OverflowMenuButton: { w: DEFAULT_ICON, h: DEFAULT_ICON },
  IconButton: { w: DEFAULT_ICON, h: DEFAULT_ICON },
  Avatar: { w: 32, h: 32 },
  StatusDot: { w: 10, h: 10 },
  Button: { h: DEFAULT_ROW },
  AppTabButton: { h: 56 },
};

function isHtml(el: Element): el is HTMLElement {
  return 'classList' in el;
}

function hasClass(el: Element, name: string): boolean {
  return isHtml(el) && el.classList.contains(name);
}

function isAbsolute(el: Element): boolean {
  if (!isHtml(el)) return false;
  if (el.classList.contains('absolute') || el.classList.contains('fixed')) {
    return true;
  }
  const pos = el.style.position;
  return pos === 'absolute' || pos === 'fixed';
}

function isInsetFill(el: Element): boolean {
  return isHtml(el) && el.classList.contains('inset-0');
}

function isContents(el: Element): boolean {
  return isHtml(el) && el.style.display === 'contents';
}

function isFlexRow(el: Element): boolean {
  return hasClass(el, 'flex-row') || hasClass(el, 'flex-row-reverse');
}

function isFlex1(el: Element): boolean {
  return hasClass(el, 'flex-1') || hasClass(el, 'flex-auto');
}

function justifyEnd(el: Element): boolean {
  return hasClass(el, 'justify-end');
}

function justifyCenter(el: Element): boolean {
  return hasClass(el, 'justify-center');
}

function justifyBetween(el: Element): boolean {
  return hasClass(el, 'justify-between');
}

function gapPx(el: Element): number {
  if (!isHtml(el)) return 0;
  for (const c of el.classList) {
    const m = /^gap-(\d+)$/.exec(c);
    if (m) return Number(m[1]) * 4;
  }
  const g = el.style.gap;
  if (g.endsWith('px')) return Number.parseFloat(g) || 0;
  return 0;
}

function parseStylePx(value: string): number | undefined {
  const m = /^(\d+(?:\.\d+)?)px$/.exec(value.trim());
  if (!m) return undefined;
  const n = Number(m[1]);
  return n > 0 ? n : undefined;
}

function readStyleSize(el: HTMLElement): SizeHint {
  const out: SizeHint = {};
  const width = parseStylePx(el.style.width);
  const height = parseStylePx(el.style.height);
  const minH = parseStylePx(el.style.minHeight);
  const minW = parseStylePx(el.style.minWidth);
  if (width !== undefined) out.w = width;
  if (height !== undefined) out.h = height;
  if (out.h === undefined && minH !== undefined) out.h = minH;
  if (out.w === undefined && minW !== undefined) out.w = minW;
  return out;
}

function applyComponentSize(el: Element, out: SizeHint): void {
  const component = el.getAttribute('data-component');
  if (component === null) return;
  const known = COMPONENT_SIZE[component];
  if (known) {
    if (known.w !== undefined) out.w = known.w;
    if (known.h !== undefined) out.h = known.h;
  }
}

function applyButtonDefault(el: Element, out: SizeHint): void {
  if (out.w !== undefined || out.h !== undefined) return;
  if (el.tagName !== 'BUTTON' && el.getAttribute('role') !== 'button') return;
  out.w = DEFAULT_ICON;
  out.h = DEFAULT_ICON;
}

function applyTextDefault(el: Element, out: SizeHint): void {
  if (out.h !== undefined) return;
  if (hasClass(el, 'text') || el.tagName === 'SPAN' || el.tagName === 'P') {
    out.h = DEFAULT_TEXT_H;
  }
}

function hintSize(el: Element): SizeHint {
  const out: SizeHint = isHtml(el) ? readStyleSize(el) : {};
  applyComponentSize(el, out);
  applyButtonDefault(el, out);
  applyTextDefault(el, out);
  return out;
}

function fillsWidth(el: Element): boolean {
  return (
    hasClass(el, 'w-full') ||
    hasClass(el, 'inset-0') ||
    (isHtml(el) && el.style.width === '100%')
  );
}

function fillsHeight(el: Element): boolean {
  return (
    hasClass(el, 'h-full') ||
    hasClass(el, 'inset-0') ||
    isFlex1(el) ||
    (isHtml(el) && el.style.height === '100%')
  );
}

function isFlowCandidate(child: Element): boolean {
  if (!isHtml(child)) return false;
  if (child.hidden || child.getAttribute('aria-hidden') === 'true') {
    return isAbsolute(child);
  }
  return true;
}

function flowCandidates(el: Element): Element[] {
  return [...el.children].filter(isFlowCandidate);
}

function flowChildren(el: Element): Element[] {
  const out: Element[] = [];
  drainBounded(flowCandidates(el), (child) => {
    if (!isContents(child)) {
      out.push(child);
      return [];
    }
    return flowCandidates(child);
  });
  return out;
}

function flowKids(el: Element): Element[] {
  return flowChildren(el).filter((kid) => !isAbsolute(kid));
}

type FlowNode = {
  readonly el: Element;
  readonly kids: readonly Element[];
};

type KidValue = (kid: Element) => number | null;

type Estimator = (
  el: Element,
  kids: readonly Element[],
  kidValue: KidValue
) => number | null;

function flowNodesChildrenFirst(root: Element): FlowNode[] {
  const nodes: FlowNode[] = [];
  drainBounded([root], (el) => {
    const kids = flowKids(el);
    nodes.push({ el, kids });
    return kids;
  });
  return nodes.reverse();
}

function estimateSubtree(root: Element, estimator: Estimator): number | null {
  const values = new Map<Element, number | null>();
  const kidValue: KidValue = (kid) => values.get(kid) ?? null;
  for (const { el, kids } of flowNodesChildrenFirst(root)) {
    values.set(el, estimator(el, kids, kidValue));
  }
  return values.get(root) ?? null;
}

function sumOrNull(
  values: readonly (number | null)[],
  start: number
): number | null {
  let total = start;
  for (const value of values) {
    if (value === null) return null;
    total += value;
  }
  return total;
}

function maxOrNull(values: readonly (number | null)[]): number | null {
  let max = 0;
  for (const value of values) {
    if (value === null) return null;
    max = Math.max(max, value);
  }
  return max;
}

function gapTotal(el: Element, count: number): number {
  return gapPx(el) * Math.max(0, count - 1);
}

function widthEstimate(
  el: Element,
  kids: readonly Element[],
  kidWidth: KidValue
): number | null {
  if (fillsWidth(el) || isFlex1(el)) return null;
  const hint = hintSize(el);
  if (hint.w !== undefined) return hint.w;
  if (kids.length === 0) return 0;
  const widths = kids.map(kidWidth);
  if (isFlexRow(el)) return sumOrNull(widths, gapTotal(el, kids.length));
  return maxOrNull(widths);
}

function flexRowHeight(kids: readonly Element[], kidHeight: KidValue): number {
  let max = 0;
  for (const kid of kids) {
    max = Math.max(max, kidHeight(kid) ?? hintSize(kid).h ?? 0);
  }
  return max;
}

function heightEstimate(
  el: Element,
  kids: readonly Element[],
  kidHeight: KidValue
): number | null {
  if (fillsHeight(el)) return null;
  const hint = hintSize(el);
  if (hint.h !== undefined) return hint.h;
  if (kids.length === 0) return 0;
  if (isFlexRow(el)) return flexRowHeight(kids, kidHeight);
  return sumOrNull(kids.map(kidHeight), gapTotal(el, kids.length));
}

function estimateFlowWidth(el: Element): number | null {
  return estimateSubtree(el, widthEstimate);
}

function estimateFlowHeight(el: Element): number | null {
  return estimateSubtree(el, heightEstimate);
}

function distribute(
  total: number,
  fixed: readonly (number | null)[],
  gap: number
): number[] {
  const n = fixed.length;
  const gaps = Math.max(0, n - 1) * gap;
  let used = gaps;
  let flexCount = 0;
  for (const v of fixed) {
    if (v === null) flexCount += 1;
    else used += v;
  }
  const rest = Math.max(0, total - used);
  const each = flexCount > 0 ? rest / flexCount : 0;
  return fixed.map((v) => v ?? each);
}

type LayoutTask = {
  readonly el: Element;
  readonly box: ElementLayout;
};

function copyBox(box: ElementLayout): ElementLayout {
  return { x: box.x, y: box.y, width: box.width, height: box.height };
}

function absoluteOrigin(
  el: Element,
  parent: ElementLayout
): {
  readonly x: number;
  readonly y: number;
} {
  if (!isHtml(el)) return { x: parent.x, y: parent.y };
  const top = parseStylePx(el.style.top);
  const left = parseStylePx(el.style.left);
  return {
    x: left === undefined ? parent.x : parent.x + left,
    y: top === undefined ? parent.y : parent.y + top,
  };
}

function placeAbsolute(el: Element, parent: ElementLayout): LayoutTask {
  if (isInsetFill(el)) return { el, box: copyBox(parent) };
  const hint = hintSize(el);
  const { x, y } = absoluteOrigin(el, parent);
  return {
    el,
    box: {
      x,
      y,
      width: hint.w ?? parent.width,
      height: hint.h ?? parent.height,
    },
  };
}

type FlowStep = { readonly start: number; readonly step: number };

function rowStep(
  el: Element,
  box: ElementLayout,
  widths: readonly number[],
  gap: number
): FlowStep {
  const flowCount = widths.length;
  if (justifyEnd(el) || justifyCenter(el)) {
    const used =
      widths.reduce((a, b) => a + b, 0) + Math.max(0, flowCount - 1) * gap;
    const free = justifyEnd(el)
      ? Math.max(0, box.width - used)
      : Math.max(0, (box.width - used) / 2);
    return { start: box.x + free, step: gap };
  }
  if (justifyBetween(el) && flowCount > 1) {
    const free = Math.max(0, box.width - widths.reduce((a, b) => a + b, 0));
    return { start: box.x, step: free / (flowCount - 1) };
  }
  return { start: box.x, step: gap };
}

function placeRow(
  el: Element,
  box: ElementLayout,
  kids: readonly Element[]
): LayoutTask[] {
  const gap = gapPx(el);
  const flow = kids.filter((k) => !isAbsolute(k));
  const abs = kids.filter((k) => isAbsolute(k));
  const widths = distribute(
    box.width,
    flow.map((k) => estimateFlowWidth(k)),
    gap
  );
  const { start, step } = rowStep(el, box, widths, gap);
  const tasks: LayoutTask[] = [];
  let x = start;
  for (const [index, child] of flow.entries()) {
    const w = widths[index] ?? box.width;
    const h = estimateFlowHeight(child) ?? hintSize(child).h ?? box.height;
    const y = box.y + Math.max(0, (box.height - h) / 2);
    tasks.push({ el: child, box: { x, y, width: w, height: h } });
    x += w + step;
  }
  for (const child of abs) tasks.push(placeAbsolute(child, box));
  return tasks;
}

function placeColumn(
  el: Element,
  box: ElementLayout,
  kids: readonly Element[]
): LayoutTask[] {
  const gap = gapPx(el);
  const flow = kids.filter((k) => !isAbsolute(k));
  const abs = kids.filter((k) => isAbsolute(k));
  const heights = distribute(
    box.height,
    flow.map((k) => estimateFlowHeight(k)),
    gap
  );
  const tasks: LayoutTask[] = [];
  let y = box.y;
  for (const [index, child] of flow.entries()) {
    const h = heights[index] ?? 0;
    const hintW = estimateFlowWidth(child);
    const fitted = hintW === null ? box.width : Math.min(hintW, box.width);
    tasks.push({
      el: child,
      box: {
        x: box.x,
        y,
        width: fitted > 0 ? fitted : box.width,
        height: Math.max(0, h),
      },
    });
    y += h + gap;
  }
  for (const child of abs) tasks.push(placeAbsolute(child, box));
  return tasks;
}

function placeChildren(task: LayoutTask): LayoutTask[] {
  const kids = flowChildren(task.el);
  if (kids.length === 0) return [];
  return isFlexRow(task.el)
    ? placeRow(task.el, task.box, kids)
    : placeColumn(task.el, task.box, kids);
}

function layoutSubtree(root: LayoutTask): void {
  drainBounded([root], (task) => {
    installElementLayout(task.el, task.box);
    return placeChildren(task);
  });
}

export function layoutDomTree(
  root: HTMLElement,
  frame: TreeLayoutFrame = MULTI_APP_ACTOR_FRAME
): void {
  layoutSubtree({
    el: root,
    box: { x: 0, y: 0, width: frame.width, height: frame.height },
  });
}
