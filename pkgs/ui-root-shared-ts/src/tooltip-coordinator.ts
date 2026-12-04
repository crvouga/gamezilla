type TooltipHide = () => void;

function createTooltipCoordinator() {
  let activeHide: TooltipHide | null = null;

  return {
    claim(hide: TooltipHide): void {
      if (activeHide !== null && activeHide !== hide) activeHide();
      activeHide = hide;
    },
    release(hide: TooltipHide): void {
      if (activeHide === hide) activeHide = null;
    },
    reset(): void {
      activeHide = null;
    },
  };
}

const tooltips = createTooltipCoordinator();

export function claimActiveTooltip(hide: TooltipHide): void {
  tooltips.claim(hide);
}

export function releaseActiveTooltip(hide: TooltipHide): void {
  tooltips.release(hide);
}

export function resetActiveTooltip(): void {
  tooltips.reset();
}
