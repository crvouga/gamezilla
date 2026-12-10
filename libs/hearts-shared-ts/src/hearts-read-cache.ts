export const MAX_REMEMBERED_READS = 256;

export function rememberReads<Read>(
  read: (text: string) => Read | null
): (text: string) => Read | null {
  const remembered = new Map<string, Read>();
  return (text) => {
    const known = remembered.get(text);
    if (known !== undefined) return known;
    const fresh = read(text);
    if (fresh === null) return null;
    if (remembered.size >= MAX_REMEMBERED_READS) {
      const oldest = remembered.keys().next();
      if (oldest.done !== true) remembered.delete(oldest.value);
    }
    remembered.set(text, fresh);
    return fresh;
  };
}
