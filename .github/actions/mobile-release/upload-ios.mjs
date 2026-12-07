// @io-wall-ok filesystem environment process network clock

import { execFileSync } from 'node:child_process';
import { sign } from 'node:crypto';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const {
  ASC_KEY_ID,
  ASC_ISSUER_ID,
  ASC_KEY_P8_B64,
  RUNNER_TEMP,
  PRODUCT_IDENTITY_JSON,
  MOBILE_BUILD_NUMBER,
} = process.env;
if (!/^[A-Z0-9]+$/.test(ASC_KEY_ID))
  throw new Error('Invalid App Store Connect key ID');
const key = Buffer.from(ASC_KEY_P8_B64, 'base64');
const encode = (data) =>
  Buffer.from(JSON.stringify(data)).toString('base64url');
const now = Math.floor(Date.now() / 1000);
const jwt =
  encode({ alg: 'ES256', kid: ASC_KEY_ID, typ: 'JWT' }) +
  '.' +
  encode({
    iss: ASC_ISSUER_ID,
    iat: now,
    exp: now + 600,
    aud: 'appstoreconnect-v1',
  });
const signature = sign('sha256', Buffer.from(jwt), {
  key,
  dsaEncoding: 'ieee-p1363',
});
async function records(collection, filters) {
  const url = new URL('https://api.appstoreconnect.apple.com/v1/' + collection);
  for (const [name, value] of Object.entries(filters))
    url.searchParams.set('filter[' + name + ']', value);
  const res = await fetch(url, {
    redirect: 'error',
    headers: {
      Authorization: 'Bearer ' + jwt + '.' + signature.toString('base64url'),
    },
  });
  if (!res.ok)
    throw new Error(
      'App Store Connect ' + collection + ' returned ' + res.status
    );
  return (await res.json()).data;
}
const apps = await records('apps', {
  bundleId: JSON.parse(PRODUCT_IDENTITY_JSON).external.appleBundleId,
});
if (apps.length !== 1)
  throw new Error('App Store Connect application record is required');
const builds = await records('builds', {
  app: apps[0].id,
  version: MOBILE_BUILD_NUMBER,
});
if (builds.length) {
  if (
    builds.some(
      (build) =>
        !['VALID', 'PROCESSING'].includes(build.attributes.processingState) ||
        build.attributes.buildAudienceType !== 'INTERNAL_ONLY'
    )
  )
    throw new Error(
      'Existing App Store build conflicts with this internal release'
    );
  process.stdout.write(
    'Internal build ' + MOBILE_BUILD_NUMBER + ' was already uploaded.\n'
  );
} else {
  const dir = await mkdtemp(join(RUNNER_TEMP, 'asc-upload-'));
  try {
    await writeFile(join(dir, 'AuthKey_' + ASC_KEY_ID + '.p8'), key, {
      mode: 0o600,
    });
    const exports = join(RUNNER_TEMP, 'testflight');
    const files = (await readdir(exports)).filter((file) =>
      file.endsWith('.ipa')
    );
    if (files.length !== 1) throw new Error('Expected a single signed IPA');
    execFileSync(
      'xcrun',
      [
        'altool',
        '--upload-app',
        '-f',
        join(exports, files[0]),
        '-t',
        'ios',
        '--apiKey',
        ASC_KEY_ID,
        '--apiIssuer',
        ASC_ISSUER_ID,
      ],
      { stdio: 'inherit', env: { ...process.env, API_PRIVATE_KEYS_DIR: dir } }
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
