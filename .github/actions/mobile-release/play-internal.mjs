// @io-wall-ok filesystem environment network
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const {
  GOOGLE_ACCESS_TOKEN,
  MOBILE_BUILD_NUMBER,
  GITHUB_SHA,
  PRODUCT_IDENTITY_JSON,
} = process.env;
const namespace = JSON.parse(PRODUCT_IDENTITY_JSON).technical.namespace;
if (
  !/^[a-z][a-z0-9]{1,19}$/.test(namespace) ||
  !/^[0-9a-f]{40}$/.test(GITHUB_SHA) ||
  !/^[1-9]\d*$/.test(MOBILE_BUILD_NUMBER)
)
  throw new Error('Invalid release identity');
const root = 'https://androidpublisher.googleapis.com';
const api =
  '/androidpublisher/v3/applications/app.' + namespace + '.mobile/edits';
const auth = { Authorization: 'Bearer ' + GOOGLE_ACCESS_TOKEN };
async function request(path, method = 'GET', body) {
  const response = await fetch(root + path, {
    method,
    redirect: 'error',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  if (!response.ok)
    throw new Error(
      'Play ' +
        method +
        ' failed: ' +
        response.status +
        ' ' +
        (await response.text()).slice(0, 1500)
    );
  return response.status === 204 ? undefined : response.json();
}
const bundle = await readFile(process.argv[2]);
const edit = await request(api, 'POST', {});
const path = api + '/' + encodeURIComponent(edit.id);
try {
  const track = await request(path + '/tracks/internal');
  const releases = track.releases ?? [];
  const current = releases.find((release) =>
    release.versionCodes?.includes(MOBILE_BUILD_NUMBER)
  );
  if (
    current?.name === GITHUB_SHA &&
    (current.status === 'completed' || current.status === 'draft')
  ) {
    process.stdout.write(
      'This commit and version are already on the internal track (' +
        current.status +
        ').\n'
    );
    await request(path, 'DELETE');
  } else {
    if (
      releases.some((release) =>
        release.versionCodes?.some(
          (code) => Number(code) >= Number(MOBILE_BUILD_NUMBER)
        )
      )
    ) {
      throw new Error(
        'Refusing to replace a newer or conflicting internal release'
      );
    }
    const digest = createHash('sha256').update(bundle).digest('hex');
    const existing = (await request(path + '/bundles')).bundles?.find(
      (entry) => String(entry.versionCode) === MOBILE_BUILD_NUMBER
    );
    if (existing && existing.sha256 !== digest)
      throw new Error('Version code already belongs to another bundle');
    if (!existing) {
      const upload = await fetch(
        root + '/upload' + path + '/bundles?uploadType=media',
        {
          method: 'POST',
          headers: { ...auth, 'Content-Type': 'application/octet-stream' },
          body: bundle,
          redirect: 'error',
        }
      );
      if (!upload.ok)
        throw new Error(
          'Play bundle upload failed: ' +
            upload.status +
            ' ' +
            (await upload.text()).slice(0, 1500)
        );
      const uploaded = await upload.json();
      if (
        String(uploaded.versionCode) !== MOBILE_BUILD_NUMBER ||
        uploaded.sha256 !== digest
      )
        throw new Error('Play bundle digest or version mismatch');
    }
    const setInternalRelease = (status) =>
      request(path + '/tracks/internal', 'PUT', {
        track: 'internal',
        releases: [
          {
            name: GITHUB_SHA,
            versionCodes: [MOBILE_BUILD_NUMBER],
            status,
          },
        ],
      });
    let releaseStatus = 'completed';
    try {
      await setInternalRelease('completed');
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (
        msg.includes('Play PUT failed: 400') &&
        /draft app|status draft/i.test(msg)
      ) {
        releaseStatus = 'draft';
        await setInternalRelease('draft');
      } else {
        throw error;
      }
    }
    await request(path + ':commit', 'POST');
    process.stdout.write(
      'Committed ' +
        releaseStatus +
        ' build ' +
        MOBILE_BUILD_NUMBER +
        ' to Google Play Internal Testing.\n'
    );
  }
} catch (error) {
  await request(path, 'DELETE').catch(() => undefined);
  throw error;
}
