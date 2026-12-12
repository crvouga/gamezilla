// @io-wall-ok environment network process
import { appObjectStoreRootPrefix } from '@libs/db-shared-ts/scope';
import { createS3ObjectStore } from '@pkgs/object-store-s3-server-ts/impl-s3';
import { generateCoach } from '@pkgs/tts-elevenlabs-server-ts/generate-coach';

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing ${name}`);
  return value;
}

const store = createS3ObjectStore({
  bucket: required('SHARED_DATA_BUCKET'),
  endpoint: required('SHARED_DATA_ENDPOINT'),
  region: required('SHARED_DATA_REGION'),
  accessKeyId: required('SHARED_DATA_ACCESS_KEY_ID'),
  secretAccessKey: required('SHARED_DATA_SECRET_ACCESS_KEY'),
  rootPrefix: appObjectStoreRootPrefix(),
  http: { fetch },
});
const result = await generateCoach(
  store,
  () => required('ELEVEN_LABS_API_KEY'),
  fetch
);
process.stdout.write(
  `Coach audio: generated ${result.generated} of ${result.total} lines.\n`
);
