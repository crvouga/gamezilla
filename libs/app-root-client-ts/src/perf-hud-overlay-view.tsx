import type { PerfSnapshot } from '@libs/app-root-shared-ts/types';
import { InFlowBanner } from '@pkgs/ui-root-client-ts/dismissible-top-banner';
import { Divider } from '@pkgs/ui-root-client-ts/divider';
import { Pressable } from '@pkgs/ui-root-client-ts/pressable';
import { StackHorizontal, StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { ColorTone } from '@pkgs/ui-root-client-ts/types';
import type { JSX } from '@solidjs/web';
import { createSignal, Show } from 'solid-js';

type MetricTone = 'good' | 'fair' | 'poor';

const TONE: Readonly<Record<MetricTone, ColorTone>> = {
  good: 'success',
  fair: 'warning',
  poor: 'destructive',
};

function fpsTone(fps: number): MetricTone {
  if (fps >= 58) return 'good';
  if (fps >= 45) return 'fair';
  return 'poor';
}

function MetricChip(props: {
  readonly label: string;
  readonly value: string;
  readonly tone?: MetricTone | undefined;
}): JSX.Element {
  return (
    <StackHorizontal gap="xs" align="baseline">
      <P variant="footnote">{props.label}</P>
      <P
        variant="footnote"
        numeral
        tone={props.tone === undefined ? 'default' : TONE[props.tone]}
      >
        {props.value}
      </P>
    </StackHorizontal>
  );
}

function ExpandedMetrics(props: {
  readonly snap: PerfSnapshot;
  readonly onHide: () => void;
}): JSX.Element {
  const heapLabel = () =>
    props.snap.heapMb === null ? '—' : `${String(props.snap.heapMb)}MB`;
  return (
    <StackVertical>
      <Divider />
      <StackVertical gap="xs" paddingX="md" paddingTop="sm" paddingBottom="sm">
        <StackHorizontal wrap gap="sm">
          <MetricChip label="slow%" value={String(props.snap.slowFramePct)} />
          <MetricChip label="LTn" value={String(props.snap.longTaskCount)} />
          <MetricChip label="heap" value={heapLabel()} />
        </StackHorizontal>
        <Show when={props.snap.longestScript}>
          {(script) => (
            <P variant="footnote" tone="default" lines={2}>
              {script()}
            </P>
          )}
        </Show>
        <Show when={props.snap.inpTarget}>
          {(target) => (
            <P variant="footnote" lines={2}>
              {target()}
            </P>
          )}
        </Show>
        <Pressable
          self="start"
          paddingY="xs"
          testId="perf-hud-hide"
          onPress={() => props.onHide()}
          aria-label="Hide performance monitor"
        >
          <P variant="footnote" tone="tint">
            {'Hide'}
          </P>
        </Pressable>
      </StackVertical>
    </StackVertical>
  );
}

export type PerfHudOverlayViewProps = {
  /** The monitor is on. */
  readonly visible: boolean;
  /** The latest sampled metrics. */
  readonly snap: PerfSnapshot;
  /** Turn the monitor off from its expanded panel. */
  readonly onHide: () => void;
};

/**
 * The performance monitor's top banner, presentational: FPS, INP and the
 * longest task, expanding on press to frame, task and heap detail with
 * Hide. `PerfHudOverlay` samples the metrics and owns the preference.
 */
export function PerfHudOverlayView(
  props: PerfHudOverlayViewProps
): JSX.Element {
  const [expanded, setExpanded] = createSignal(false);

  const inpLabel = () =>
    props.snap.inpMs === null ? '—' : `${String(props.snap.inpMs)}ms`;
  const maxLtLabel = () =>
    props.snap.maxLongTaskMs === 0
      ? '—'
      : `${String(props.snap.maxLongTaskMs)}ms`;

  return (
    <InFlowBanner
      position="top"
      visible={props.visible}
      sheet="paper"
      testId="perf-hud"
    >
      <Pressable
        tint={false}
        direction="horizontal"
        align="center"
        gap="md"
        paddingX="md"
        paddingY="xs"
        width="full"
        onPress={() => setExpanded((v) => !v)}
        aria-label="Performance monitor"
        aria-expanded={expanded()}
      >
        <MetricChip
          label="FPS"
          value={String(props.snap.fps)}
          tone={fpsTone(props.snap.fps)}
        />
        <MetricChip label="INP" value={inpLabel()} />
        <MetricChip label="maxLT" value={maxLtLabel()} />
      </Pressable>
      <Show when={expanded()}>
        <ExpandedMetrics snap={props.snap} onHide={() => props.onHide()} />
      </Show>
    </InFlowBanner>
  );
}
