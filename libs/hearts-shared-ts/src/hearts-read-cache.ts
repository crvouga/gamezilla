export const MAX_REMEMBERED_READS = 256;

export class RememberedReads<Read> {
  private readonly remembered = new Map<string, Read>();

  constructor(private readonly parse: (text: string) => Read | null) {}

  read(text: string): Read | null {
    const known = this.remembered.get(text);
    if (known !== undefined) return known;
    const fresh = this.parse(text);
    if (fresh !== null) this.remember(text, fresh);
    return fresh;
  }

  remember(text: string, read: Read): void {
    if (this.remembered.size >= MAX_REMEMBERED_READS) {
      const oldest = this.remembered.keys().next();
      if (oldest.done !== true) this.remembered.delete(oldest.value);
    }
    this.remembered.set(text, read);
  }
}
