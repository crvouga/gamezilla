// @io-wall-ok process
/** Writes one line of operator-facing progress or summary output to stdout. */
export function writeLine(text: string): void {
  process.stdout.write(`${text}\n`);
}
