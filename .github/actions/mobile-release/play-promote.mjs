// @io-wall-ok environment network
const { GOOGLE_ACCESS_TOKEN, PROMOTE_VERSION_CODE, PRODUCT_IDENTITY_JSON } =
  process.env;
const namespace = JSON.parse(PRODUCT_IDENTITY_JSON).technical.namespace;
if (
  !/^[a-z][a-z0-9]{1,19}$/.test(namespace) ||
  !/^[1-9]\d*$/.test(PROMOTE_VERSION_CODE ?? '')
) {
  throw new Error('Invalid production promotion parameters');
}
const root = 'https://androidpublisher.googleapis.com';
const api = `/androidpublisher/v3/applications/app.${namespace}.mobile/edits`;
const auth = { Authorization: `Bearer ${GOOGLE_ACCESS_TOKEN}` };

async function request(path, method = 'GET', body) {
  const response = await fetch(root + path, {
    method,
    redirect: 'error',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(
      `Play ${method} failed: ${response.status} ${(await response.text()).slice(0, 1500)}`
    );
  }
  return response.status === 204 ? undefined : response.json();
}

const edit = await request(api, 'POST', {});
const path = `${api}/${encodeURIComponent(edit.id)}`;
try {
  const internal = await request(`${path}/tracks/internal`);
  const source = (internal.releases ?? []).find((release) =>
    release.versionCodes?.includes(PROMOTE_VERSION_CODE)
  );
  if (!source) {
    throw new Error(
      `Version code ${PROMOTE_VERSION_CODE} is not present on the internal testing track`
    );
  }
  await request(`${path}/tracks/production`, 'PUT', {
    track: 'production',
    releases: [
      {
        name: source.name,
        versionCodes: [PROMOTE_VERSION_CODE],
        status: 'completed',
      },
    ],
  });
  await request(`${path}:commit`, 'POST');
  process.stdout.write(
    `Promoted verified internal build ${PROMOTE_VERSION_CODE} (${source.name}) to Google Play production.\n`
  );
} catch (error) {
  await request(path, 'DELETE').catch(() => undefined);
  throw error;
}
