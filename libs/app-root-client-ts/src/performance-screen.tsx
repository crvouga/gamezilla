import type { JSX } from '@solidjs/web';
import { usePerfHudPreference } from './perf-hud-preference';
import { createPerfSnapshot } from './perf-sampler-context';
import { PerformanceSettingsScreenView } from './performance-screen-view';

/** `/more/performance`: wires the view to the HUD preference and sampler. */
export function PerformanceSettingsScreen(): JSX.Element {
  const { enabled, setEnabled } = usePerfHudPreference();
  const snap = createPerfSnapshot(enabled);
  return (
    <PerformanceSettingsScreenView
      enabled={enabled()}
      metrics={snap()}
      onEnabledChange={setEnabled}
    />
  );
}
