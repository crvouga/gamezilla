export function commandSequence(prefix: string): () => string {
  let issued = 0;
  return () => {
    issued += 1;
    return `${prefix}${issued}`;
  };
}
