export function builderControlsUncovered() {
  type Point = { readonly x: number; readonly y: number };

  function centerOf(control: HTMLElement): Point {
    const box = control.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
  }

  function isInside(point: Point, bounds: DOMRect): boolean {
    return (
      point.x >= Math.max(0, bounds.left) &&
      point.x < Math.min(window.innerWidth, bounds.right) &&
      point.y >= Math.max(0, bounds.top) &&
      point.y < Math.min(window.innerHeight, bounds.bottom)
    );
  }

  function controlName(control: HTMLElement): string {
    return (
      control.getAttribute('data-testid') ??
      control.getAttribute('aria-label') ??
      control.textContent.trim()
    );
  }

  const scroller = document.querySelector<HTMLElement>(
    '[data-screen="puzzle-builder-board"], [data-screen="puzzle-pack-builder-board"]'
  );
  if (scroller === null) return ["the builder's board screen is missing"];
  const controls = scroller.querySelectorAll<HTMLElement>('button, input');
  const covered: string[] = [];
  const check = (control: HTMLElement, at: string, mustReach = false): void => {
    const center = centerOf(control);
    const inView = isInside(center, scroller.getBoundingClientRect());
    if (!inView && !mustReach) return;
    const top = inView ? document.elementFromPoint(center.x, center.y) : null;
    if (top !== null && control.contains(top)) return;
    covered.push(`${at}: ${controlName(control)}`);
  };
  scroller.scrollTop = 0;
  for (const control of controls) check(control, 'top');
  scroller.scrollTop = scroller.scrollHeight;
  for (const control of controls) check(control, 'bottom');
  for (const control of controls) {
    control.scrollIntoView({
      block: 'center',
      inline: 'center',
      behavior: 'instant',
    });
    check(control, 'reach', true);
  }
  return covered;
}
