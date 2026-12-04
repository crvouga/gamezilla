const MAX_CAUSE_DEPTH = 32;

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function someInErrorChain(
  error: unknown,
  predicate: (node: unknown) => boolean
): boolean {
  let node: unknown = error;
  for (let depth = 0; depth < MAX_CAUSE_DEPTH; depth++) {
    if (predicate(node)) return true;
    if (!(node instanceof Error) || node.cause === undefined) return false;
    node = node.cause;
  }
  return false;
}

export function errorChainMessageMatches(
  error: unknown,
  pattern: RegExp
): boolean {
  return someInErrorChain(error, (node) => pattern.test(messageOf(node)));
}
