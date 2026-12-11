import { hotAssert } from './hot-asserts';

export type LayoutShift = {
  readonly value: number;
  readonly moved: readonly string[];
};

export function observeLayoutShifts(
  onShift: (shift: LayoutShift) => void
): () => void {
  if (
    typeof PerformanceObserver === 'undefined' ||
    !Array.isArray(PerformanceObserver.supportedEntryTypes) ||
    !PerformanceObserver.supportedEntryTypes.includes('layout-shift')
  )
    return () => undefined;
  const field = (value: unknown, key: string): unknown =>
    typeof value === 'object' && value !== null
      ? Reflect.get(value, key)
      : undefined;
  const place = (rect: unknown): string =>
    ['x', 'y', 'width', 'height']
      .map((key) => String(Math.round(Number(field(rect, key)))))
      .join(',');
  const describe = (source: unknown): string => {
    const node = field(source, 'node');
    const element =
      node instanceof Element
        ? node
        : node instanceof Node
          ? node.parentElement
          : null;
    const label = (each: Element | null | undefined): string | null =>
      each?.getAttribute('data-testid') ??
      each?.getAttribute('data-component') ??
      null;
    const owner = label(
      element?.parentElement?.closest('[data-testid], [data-component]')
    );
    const words = (element?.textContent ?? '').trim().slice(0, 24);
    const mark = [...(element?.attributes ?? [])].find((each) =>
      each.name.startsWith('data-')
    );
    const name =
      label(element) ??
      (element === null
        ? 'removed content'
        : `${element.tagName.toLowerCase()}${mark === undefined ? '' : `[${mark.name}]`}${words === '' ? '' : ` "${words}"`}${owner === null ? '' : ` in ${owner}`}`);
    return `${name} ${place(field(source, 'previousRect'))} → ${place(field(source, 'currentRect'))}`;
  };
  const observer = new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      const value = field(entry, 'value');
      if (field(entry, 'hadRecentInput') === true) continue;
      if (typeof value !== 'number') continue;
      const lighthouseValue = Math.round(value * 1000);
      if (lighthouseValue === 0) continue;
      const sources = field(entry, 'sources');
      onShift({
        value,
        moved: Array.isArray(sources) ? sources.map(describe) : [],
      });
    }
  });
  observer.observe({ type: 'layout-shift', buffered: true });
  return () => observer.disconnect();
}

export function layoutShiftMessage(shift: LayoutShift): string {
  return `Layout shifted by ${shift.value.toFixed(4)}: ${shift.moved.join('; ')}`;
}

export function installLayoutShiftAssertion(): () => void {
  if (!hotAssert().isEnabled()) return () => undefined;
  return observeLayoutShifts((shift) => {
    const check: ReturnType<typeof hotAssert> = hotAssert();
    check.ok(false, layoutShiftMessage(shift), { moved: shift.moved });
  });
}
