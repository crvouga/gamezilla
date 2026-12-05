// @io-wall-ok process network timers
export {};

const [site, publisher] = Bun.argv.slice(2);
if (
  site === undefined ||
  publisher === undefined ||
  !/^ca-pub-\d{16}$/.test(publisher)
) {
  throw new Error(
    'Usage: bun run scripts/check-ads-txt.ts https://your-site ca-pub-XXXXXXXXXXXXXXXX'
  );
}

const url = new URL('/ads.txt', site);
if (url.protocol !== 'https:') throw new Error('Use the public HTTPS site.');

const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
if (!response.ok)
  throw new Error(`${url.href} returned HTTP ${response.status}`);
if (!response.headers.get('content-type')?.startsWith('text/plain')) {
  throw new Error(`${url.href} must serve plain text.`);
}

const expected = [
  'google.com',
  publisher.slice(3),
  'DIRECT',
  'f08c47fec0942fa0',
];
const lines = (await response.text()).split(/\r?\n/);
const found = lines.some((line) => {
  const fields = line
    .split('#')[0]
    ?.split(',')
    .map((field) => field.trim());
  return (
    fields?.length === expected.length &&
    expected.every((value, index) => fields[index] === value)
  );
});
if (!found)
  throw new Error(
    `${url.href} is missing the Google seller entry for ${publisher}.`
  );
process.stdout.write(`Verified Google seller entry at ${url.href}\n`);
