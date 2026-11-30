let activeHide: (() => void) | null = null;

export function claimActiveTooltip(hide: () => void): void {
  if (activeHide !== null && activeHide !== hide) activeHide();
  activeHide = hide;
}

export function releaseActiveTooltip(hide: () => void): void {
  if (activeHide === hide) activeHide = null;
}

export function resetActiveTooltip(): void {
  activeHide = null;
}
