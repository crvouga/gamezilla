// @io-wall-ok process
import { on } from 'node:events';
import { holdTTY } from './workflow-remote';

async function awaitTypedKeys(): Promise<void> {
  let input = '';
  for await (const [data] of on(process.stdin, 'data')) {
    input += String(data);
    if (input.includes('\u001b[B'.repeat(3))) return;
  }
}

const hold = holdTTY();
console.log('READY');
await awaitTypedKeys();
hold.release();
console.log('DONE');
