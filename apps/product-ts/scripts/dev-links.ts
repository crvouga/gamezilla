import { pathToFileURL } from 'node:url';

export type BootPhase = {
  readonly label: string;
  readonly ms: number;
};

export function formatDurationMs(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  if (safe < 1000) return `${String(safe)}ms`;
  if (safe < 60_000) return `${(safe / 1000).toFixed(1)}s`;
  const tenths = Math.round(safe / 100);
  const minutes = Math.floor(tenths / 600);
  const seconds = ((tenths % 600) / 10).toFixed(1);
  return `${String(minutes)}m ${seconds}s`;
}

export function formatBootTiming(
  totalMs: number,
  phases?: readonly BootPhase[]
): string {
  const total = formatDurationMs(totalMs);
  const visible = (phases ?? []).filter((phase) => phase.ms > 0);
  if (visible.length === 0) return `(${total})`;
  const breakdown = visible
    .map((phase) => `${phase.label} ${formatDurationMs(phase.ms)}`)
    .join(', ');
  return `(${total} — ${breakdown})`;
}

export function devLogPath(stackRootDir: string): string {
  return `${stackRootDir}/dev.log`;
}

export function appLink(
  manifest: {
    readonly webOrigin?: string | null;
    readonly startedAtMs?: number;
  } | null,
  sinceMs: number
): string | null {
  if (!manifest?.webOrigin || (manifest.startedAtMs ?? 0) < sinceMs)
    return null;
  return `${manifest.webOrigin}/`;
}

export function storybookLink(
  record: {
    readonly status?: string;
    readonly pid?: number;
    readonly localUrl?: string;
  } | null,
  alive: (pid: number) => boolean
): string | null {
  if (record?.status !== 'ready' || !record.localUrl) return null;
  if (record.pid === undefined || !alive(record.pid)) return null;
  return `${record.localUrl}/`;
}

export function devLinks(args: {
  logPath: string;
  storybook: string | null;
  product: string | null;
  storybookTiming?: string | null;
  productTiming?: string | null;
}): [string, ...string[]] {
  return [
    `Logs: ${pathToFileURL(args.logPath).href}`,
    ...(args.storybook
      ? [
          `Storybook: ${args.storybook}${args.storybookTiming ? ` ${args.storybookTiming}` : ''}`,
        ]
      : []),
    ...(args.product
      ? [
          `Product: ${args.product}${args.productTiming ? ` ${args.productTiming}` : ''}`,
        ]
      : []),
  ];
}
