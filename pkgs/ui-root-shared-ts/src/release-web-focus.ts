export function releaseWebFocus(): void {
  if (typeof document === 'undefined' || typeof HTMLElement === 'undefined') {
    return;
  }
  const blurActive = () => {
    const active = document.activeElement;
    if (active instanceof HTMLElement) active.blur();
  };
  blurActive();
  queueMicrotask(blurActive);
}
