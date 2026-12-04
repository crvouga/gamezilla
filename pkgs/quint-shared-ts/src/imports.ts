function isComment(token: string): boolean {
  return token.startsWith('//') || token.startsWith('/*');
}

function stringValue(token: string): string | undefined {
  const value: unknown = JSON.parse(token);
  return typeof value === 'string' ? value : undefined;
}

export function quintImportPaths(source: string): string[] {
  const tokens =
    source.match(
      /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|[A-Za-z_]\w*/g
    ) ?? [];
  const paths: string[] = [];
  let importing = false;
  let from = false;
  for (const token of tokens) {
    if (isComment(token)) continue;
    if (from && token.startsWith('"')) {
      const path = stringValue(token);
      if (path !== undefined) paths.push(path);
      importing = false;
      from = false;
    } else if (token === 'import') importing = true;
    else if (importing && token === 'from') from = true;
  }
  return paths;
}
