// @io-wall-ok process
export function writeLine(text: string): void {
  process.stdout.write(`${text}\n`);
}
