import { SSO_CALLBACK_COOP, SSO_CALLBACK_PATH } from '../src/document-policy';

export const SQLITE_WEB_COOP = 'same-origin';
export const SQLITE_WEB_COEP = 'require-corp';

export const DOCUMENT_CACHE_CONTROL = 'no-store';

export const HASHED_ASSET_CACHE_CONTROL = 'public, max-age=31536000, immutable';

const HASHED_ASSET_DIRECTORY = 'assets';

function isDocument(path: string): boolean {
  return path.endsWith('.html');
}

export function distHeadersFile(files: readonly string[]): string {
  const directories = new Map<string, boolean>();
  const plainFiles: string[] = [];
  for (const file of files) {
    const slash = file.indexOf('/');
    if (slash === -1) {
      if (!isDocument(file) && file !== '_headers' && file !== 'sw.js')
        plainFiles.push(file);
      continue;
    }
    const top = file.slice(0, slash);
    directories.set(top, (directories.get(top) ?? false) || isDocument(file));
  }
  const hashed = directories.get(HASHED_ASSET_DIRECTORY) === false;
  const detached = [
    ...[...directories]
      .filter(
        ([name, hasDocument]) => !hasDocument && name !== HASHED_ASSET_DIRECTORY
      )
      .map(([name]) => `/${name}/*`),
    ...plainFiles.map((name) => `/${name}`),
  ].sort();
  return [
    '/*',
    `\tCross-Origin-Opener-Policy: ${SQLITE_WEB_COOP}`,
    `\tCross-Origin-Embedder-Policy: ${SQLITE_WEB_COEP}`,
    `\tCache-Control: ${DOCUMENT_CACHE_CONTROL}`,
    '',
    ...(files.includes('.well-known/apple-app-site-association')
      ? [
          '/.well-known/apple-app-site-association',
          '\tContent-Type: application/json',
          '',
        ]
      : []),
    SSO_CALLBACK_PATH,
    `\tCross-Origin-Opener-Policy: ${SSO_CALLBACK_COOP}`,
    '',
    ...(hashed
      ? [
          `/${HASHED_ASSET_DIRECTORY}/*`,
          '\t! Cache-Control',
          `\tCache-Control: ${HASHED_ASSET_CACHE_CONTROL}`,
          '',
        ]
      : []),
    ...detached.flatMap((path) => [path, '\t! Cache-Control', '']),
  ].join('\n');
}
