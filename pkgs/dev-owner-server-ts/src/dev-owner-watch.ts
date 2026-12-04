// @io-wall-ok timers environment
import { gcDevOwner } from './dev-owner-gc';
import {
  bootAttended,
  type OwnedProcess,
  ownerBootRecords,
  ownerLog,
  processSnapshot,
  recordOwned,
} from './dev-owner-state';

const WATCH_INTERVAL_MS = 2000;

function watchUntilUnattended(
  root: string,
  isAttended: (rows: OwnedProcess[]) => boolean
): Promise<void> {
  return new Promise((resolve) => {
    const poll = () => {
      const rows = processSnapshot();
      recordOwned(root, rows);
      return !isAttended(rows);
    };
    if (poll()) return resolve();
    const timer = setInterval(() => {
      if (!poll()) return;
      clearInterval(timer);
      resolve();
    }, WATCH_INTERVAL_MS);
  });
}

const root = process.env['DEV_OWNER_ROOT'];
const id = process.env['DEV_OWNER_BOOT'];
if (!root || !id) throw new Error('Watchdog requires an ownership stamp');
const boot = ownerBootRecords(root).find((entry) => entry.id === id);
if (!boot) throw new Error('Watchdog requires a registered boot');
const report = ownerLog(root);
await watchUntilUnattended(root, (rows) => bootAttended(boot, rows));
report(`[watch] boot=${id} lost its supervisor or launcher; collecting it\n`);
await gcDevOwner(root, true, id, report);
