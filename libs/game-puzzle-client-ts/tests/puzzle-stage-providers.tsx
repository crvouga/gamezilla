import { ClockProvider } from '@pkgs/clock-client-ts/solid';
import { createHarnessClock } from '@pkgs/clock-shared-ts/harness-clock';
import { OverlayPortalProvider } from '@pkgs/ui-root-client-ts/overlay-portal';
import { SurfaceStackProvider } from '@pkgs/ui-root-client-ts/surface-stack';
import { ThemeProvider } from '@pkgs/ui-root-client-ts/theme-context';
import type { JSX } from '@solidjs/web';

export function StageProviders(props: {
  readonly width: number;
  readonly children: JSX.Element;
}): JSX.Element {
  const harness = createHarnessClock();
  return (
    <ClockProvider clock={harness.clock} timers={harness.timers}>
      <OverlayPortalProvider>
        <SurfaceStackProvider>
          <ThemeProvider fixedLayout={{ width: props.width, height: 844 }}>
            {props.children}
          </ThemeProvider>
        </SurfaceStackProvider>
      </OverlayPortalProvider>
    </ClockProvider>
  );
}
