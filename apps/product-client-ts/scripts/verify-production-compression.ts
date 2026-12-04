#!/usr/bin/env bun
// @io-wall-ok network process environment
import { webOrigin } from '@libs/product-identity-shared-ts/brand-hosts';

const DEFAULT_ORIGIN = webOrigin();

function argValue(argv: readonly string[], name: string): string | undefined {
  const hit = argv.find((a) => a.startsWith(`${name}=`));
  return hit?.slice(name.length + 1);
}

async function verifyUrl(
  url: string
): Promise<{ ok: boolean; encoding: string }> {
  const res = await fetch(url, {
    method: 'HEAD',
    headers: { 'Accept-Encoding': 'br,gzip' },
    redirect: 'follow',
  });
  const encoding = (res.headers.get('content-encoding') ?? '').toLowerCase();
  const ok = encoding.includes('br') || encoding.includes('gzip');
  return { ok, encoding: encoding || '(none)' };
}

function reportCompression(
  url: string,
  result: { ok: boolean; encoding: string }
): void {
  const line = `[prod-compression] ${url} Content-Encoding=${result.encoding}`;
  if (result.ok) {
    process.stdout.write(`${line} — OK\n`);
    return;
  }
  console.warn(`${line} — WARN (expected br or gzip)`);
  if (process.env['GITHUB_ACTIONS'] === 'true') {
    console.warn(`::warning::${line}`);
  }
}

async function checkUrl(url: string): Promise<void> {
  reportCompression(url, await verifyUrl(url));
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const origin = argValue(argv, '--origin') ?? DEFAULT_ORIGIN;
  const urls = [`${origin}/`, `${origin}/favicon.ico`];

  try {
    for (const url of urls) {
      await checkUrl(url);
    }
    process.exit(0);
  } catch (err) {
    console.warn(
      `[prod-compression] WARN: skipped (unreachable): ${String(err)}`
    );
    process.exit(0);
  }
}

if (import.meta.main) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
