// @io-wall-ok platform

import type { StartupProgress } from './startup-stall';

export const wallStartupProgress: StartupProgress = {
  observe: (onProgress) => {
    if (typeof PerformanceObserver === 'undefined') return () => undefined;
    const observer = new PerformanceObserver(() => onProgress());
    observer.observe({ type: 'resource' });
    return () => observer.disconnect();
  },
};
