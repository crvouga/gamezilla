// @io-wall-ok filesystem
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const CLIENT_DIR = join(import.meta.dirname, '..');

const INDEX_HTML_SCRIPT_ALLOWLIST: readonly string[] = [];

export function collectExternalScriptSrcs(html: string): string[] {
  const out: string[] = [];
  const re = /<script\b([^>]*)>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html)) !== null) {
    const attrs = m[1] ?? '';
    if (/\btype\s*=\s*['"]module['"]/i.test(attrs)) {
      continue;
    }
    const src = /\bsrc\s*=\s*['"]([^'"]+)['"]/i.exec(attrs)?.[1];
    if (src === undefined) continue;
    out.push(src);
  }
  return out;
}

export function bannedIndexHtmlScripts(): string[] {
  const html = readFileSync(join(CLIENT_DIR, 'index.html'), 'utf8');
  const allow = new Set(INDEX_HTML_SCRIPT_ALLOWLIST);
  return collectExternalScriptSrcs(html).filter((src) => !allow.has(src));
}
