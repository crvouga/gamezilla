export type RowPassOptions = {
  readonly onParsedRowCount?: (args: { parsedRows: number }) => void;
  readonly progressEveryDataRows?: number;
};

export class RowPass {
  parsedRows = 0;
  stopRequested = false;
  rowCallbackError: unknown = null;
  readonly #every: number;

  constructor(
    private readonly onRow: (row: Record<string, unknown>) => Promise<boolean>,
    private readonly options: RowPassOptions | undefined
  ) {
    this.#every = options?.progressEveryDataRows ?? 25_000;
  }

  async consume(
    records: AsyncIterable<Record<string, unknown>>
  ): Promise<void> {
    for await (const record of records) {
      if (!(await this.accept(record))) return;
    }
  }

  get failed(): boolean {
    return this.rowCallbackError !== null;
  }

  private async accept(record: Record<string, unknown>): Promise<boolean> {
    this.parsedRows += 1;
    this.reportProgress();
    try {
      if (await this.onRow(record)) return true;
    } catch (err) {
      this.rowCallbackError = err;
      this.stopRequested = true;
      return false;
    }
    this.stopRequested = true;
    return false;
  }

  private reportProgress(): void {
    const onParsedRowCount = this.options?.onParsedRowCount;
    if (onParsedRowCount === undefined) return;
    if (this.parsedRows % this.#every !== 0) return;
    onParsedRowCount({ parsedRows: this.parsedRows });
  }
}
