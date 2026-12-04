import { afterEach, describe, expect, it, mock, spyOn } from 'bun:test';

import { printSqlCliResult } from '@pkgs/sql-cli-shared-ts/print-result';

describe('printSqlCliResult', () => {
  afterEach(() => {
    mock.restore();
  });

  it('prints query rows as a table', () => {
    const write = spyOn(process.stdout, 'write').mockImplementation(() => true);
    const rows = [{ id: 1, name: 'Ada' }];

    printSqlCliResult({ kind: 'rows', rows });

    expect(write).toHaveBeenCalledWith(
      [
        '┌─────────┬────┬───────┐',
        '│ (index) │ id │ name  │',
        '├─────────┼────┼───────┤',
        "│    0    │ 1  │ 'Ada' │",
        '└─────────┴────┴───────┘',
      ].join('\n') + '\n'
    );
  });

  it('prints run metadata as a single table row', () => {
    const write = spyOn(process.stdout, 'write').mockImplementation(() => true);

    printSqlCliResult({
      kind: 'run',
      result: { changes: 2, lastInsertRowid: 7 },
    });

    expect(write).toHaveBeenCalledWith(
      [
        '┌─────────┬─────────┬─────────────────┐',
        '│ (index) │ changes │ lastInsertRowid │',
        '├─────────┼─────────┼─────────────────┤',
        '│    0    │    2    │        7        │',
        '└─────────┴─────────┴─────────────────┘',
      ].join('\n') + '\n'
    );
  });

  it('prints messages directly', () => {
    const write = spyOn(process.stdout, 'write').mockImplementation(() => true);

    printSqlCliResult({ kind: 'message', message: 'Ready' });

    expect(write).toHaveBeenCalledWith('Ready\n');
  });

  it('describes empty results', () => {
    const write = spyOn(process.stdout, 'write').mockImplementation(() => true);

    printSqlCliResult({ kind: 'empty' });

    expect(write).toHaveBeenCalledWith('No rows returned\n');
  });
});
