// @io-wall-ok process
import { renderResultTable } from './render-result-table';
import type { SqlCliResult } from './types';

function writeLine(text: string): void {
  process.stdout.write(`${text}\n`);
}

export function printSqlCliResult(result: SqlCliResult): void {
  switch (result.kind) {
    case 'rows':
      writeLine(renderResultTable(result.rows));
      return;
    case 'run':
      writeLine(
        renderResultTable([
          {
            changes: result.result.changes,
            lastInsertRowid: result.result.lastInsertRowid,
          },
        ])
      );
      return;
    case 'message':
      writeLine(result.message);
      return;
    case 'empty':
      writeLine('No rows returned');
      return;
  }
}
