// @io-wall-ok filesystem
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const CLIENT_DIR = join(import.meta.dirname, '..');

const INDEX_HTML_SCRIPT_ALLOWLIST: readonly string[] = [];

const SCRIPT_TAG_RE = /<script\b([^>]*)>/gi;
const MODULE_TYPE_ATTR_RE = /\btype\s*=\s*['"]module['"]/i;
const SRC_ATTR_RE = /\bsrc\s*=\s*['"]([^'"]+)['"]/i;

function classicScriptSrc(attrs: string): string | undefined {
  if (MODULE_TYPE_ATTR_RE.test(attrs)) return undefined;
  return SRC_ATTR_RE.exec(attrs)?.[1];
}

export function collectExternalScriptSrcs(html: string): string[] {
  const out: string[] = [];
  for (const match of html.matchAll(SCRIPT_TAG_RE)) {
    const src = classicScriptSrc(match[1] ?? '');
    if (src !== undefined) out.push(src);
  }
  return out;
}

export function bannedIndexHtmlScripts(): string[] {
  const html = readFileSync(join(CLIENT_DIR, 'index.html'), 'utf8');
  const allow = new Set(INDEX_HTML_SCRIPT_ALLOWLIST);
  return collectExternalScriptSrcs(html).filter((src) => !allow.has(src));
}
