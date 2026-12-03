import { pathToFileURL } from 'node:url';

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
}): [string, ...string[]] {
  return [
    `Logs: ${pathToFileURL(args.logPath).href}`,
    ...(args.storybook ? [`Storybook: ${args.storybook}`] : []),
    ...(args.product ? [`Product: ${args.product}`] : []),
  ];
}
