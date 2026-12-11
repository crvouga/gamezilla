import type { JSX } from '@solidjs/web';
import { PerfHudOverlayView } from './perf-hud-overlay-view';
import { usePerfHudPreference } from './perf-hud-preference';
import { createPerfSnapshot } from './perf-sampler-context';

export function PerfHudOverlay(): JSX.Element {
  const { enabled, setEnabled } = usePerfHudPreference();
  const snap = createPerfSnapshot(enabled);
  return (
    <PerfHudOverlayView
      visible={enabled()}
      snap={snap()}
      onHide={() => setEnabled(false)}
    />
  );
}
