// @io-wall-ok process environment
import { execFileSync } from 'node:child_process';
import {
  attemptReporting,
  isRecord,
  type OwnerBoot,
  ownerBootRecords,
  ownerProcess,
  ownerRecords,
  processSnapshot,
  type Report,
  sameProcess,
  writeOwnerRecord,
} from './dev-owner-state';

export type DevResource = {
  kind: 'simulator' | 'container';
  id: string;
  root: string;
  boot: string;
};

function isDevResource(value: unknown): value is DevResource {
  return (
    isRecord(value) &&
    (value['kind'] === 'simulator' || value['kind'] === 'container') &&
    typeof value['id'] === 'string' &&
    typeof value['root'] === 'string' &&
    typeof value['boot'] === 'string'
  );
}

function devResourceRecords(root: string): DevResource[] {
  return ownerRecords(root, 'resource-', isDevResource);
}

export function registerDevSimulator(root: string, udid: string): void {
  const rows = processSnapshot();
  const boot = ownerBootRecords(root).find((entry) =>
    rows.some((row) => sameProcess(row, entry.supervisor))
  );
  const supervisor = ownerProcess(process.pid);
  if (!supervisor) throw new Error('Cannot identify simulator launcher');
  const ownership: OwnerBoot = boot ?? {
    id: `simulator-${process.pid}-${supervisor.identity.replace(/[^a-zA-Z0-9]/g, '')}`,
    root,
    supervisor,
  };
  if (!boot) writeOwnerRecord(root, `boot-${ownership.id}.json`, ownership);
  writeOwnerRecord(root, `resource-${udid}.json`, {
    kind: 'simulator',
    id: udid,
    root,
    boot: ownership.id,
  });
}
export function registerDevContainer(id: string): void {
  const root = process.env['DEV_OWNER_ROOT'];
  const boot = process.env['DEV_OWNER_BOOT'];
  if (root && boot)
    writeOwnerRecord(root, `resource-${id}.json`, {
      kind: 'container',
      id,
      root,
      boot,
    });
}

function stopEligibleContainers(
  root: string,
  eligible: (boot: string) => boolean
): void {
  const output = execFileSync(
    'docker',
    [
      'ps',
      '--filter',
      `label=dev.owner.root=${root}`,
      '--format',
      '{{.ID}}\t{{.Label "dev.owner.boot"}}',
    ],
    {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
      timeout: 2000,
    }
  );
  const ids = output
    .trim()
    .split('\n')
    .flatMap((line) => {
      const [id, boot] = line.split('\t');
      return id && boot && eligible(boot) ? [id] : [];
    });
  if (ids.length)
    execFileSync('docker', ['stop', '-t', '3', ...ids], {
      stdio: 'ignore',
      timeout: 10000,
    });
}

export function stopDevResources(
  root: string,
  eligible: (boot: string) => boolean,
  report: Report
): void {
  const resources = devResourceRecords(root);
  for (const resource of resources) {
    if (
      resource.kind !== 'simulator' ||
      resource.root !== root ||
      !eligible(resource.boot)
    )
      continue;
    attemptReporting(report, `simctl shutdown ${resource.id}`, () => {
      execFileSync('xcrun', ['simctl', 'shutdown', resource.id], {
        stdio: 'ignore',
        timeout: 10000,
      });
    });
  }
  if (
    !resources.some(
      (resource) => resource.kind === 'container' && eligible(resource.boot)
    )
  )
    return;
  attemptReporting(report, 'docker stop', () => {
    stopEligibleContainers(root, eligible);
  });
}
