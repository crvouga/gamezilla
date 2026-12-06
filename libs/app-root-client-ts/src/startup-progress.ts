// @io-wall-ok timers
import type { StartupProgress } from './startup-stall';

const QUIET_HEARTBEAT_MS = 4_000;
const QUIET_HEARTBEAT_COUNT = 6;

function observeResources(onProgress: () => void): () => void {
  if (typeof PerformanceObserver === 'undefined') return () => undefined;
  const observer = new PerformanceObserver(() => onProgress());
  observer.observe({ type: 'resource' });
  return () => observer.disconnect();
}

function beatWhileOpening(onProgress: () => void): () => void {
  let beats = 0;
  const timer = setInterval(() => {
    beats += 1;
    onProgress();
    if (beats >= QUIET_HEARTBEAT_COUNT) clearInterval(timer);
  }, QUIET_HEARTBEAT_MS);
  return () => clearInterval(timer);
}

export const wallStartupProgress: StartupProgress = {
  observe: (onProgress) => {
    const stopResources = observeResources(onProgress);
    const stopBeats = beatWhileOpening(onProgress);
    return () => {
      stopResources();
      stopBeats();
    };
  },
};
