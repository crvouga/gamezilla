// @io-wall-ok process
import type { SqlCliResult } from './types';

export function printSqlCliResult(result: SqlCliResult): void {
  switch (result.kind) {
    case 'rows':
      console.table(result.rows);
      return;
    case 'run':
      console.table([
        {
          changes: result.result.changes,
          lastInsertRowid: result.result.lastInsertRowid,
        },
      ]);
      return;
    case 'message':
      process.stdout.write(`${result.message}\n`);
      return;
    case 'empty':
      process.stdout.write('No rows returned\n');
      return;
  }
}
