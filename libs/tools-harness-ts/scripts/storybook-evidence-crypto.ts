import {
  constants,
  createCipheriv,
  createDecipheriv,
  privateDecrypt,
  publicEncrypt,
} from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { requireRecord, requireString } from './checked-json';
import { decodeBaselineLog, encodeBaselineLog } from './storybook-baseline-log';

export function sealEvidence(
  plaintext: string,
  publicKey: string,
  entropy: Uint8Array
): string {
  if (entropy.length !== 44) throw new Error('Expected 44 bytes of entropy');
  const key = entropy.slice(0, 32);
  const iv = entropy.slice(32);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([
    cipher.update(gzipSync(plaintext)),
    cipher.final(),
  ]);
  const wrapped = publicEncrypt(
    {
      key: publicKey,
      padding: constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: 'sha256',
    },
    key
  );
  return encodeBaselineLog(
    JSON.stringify({
      key: wrapped.toString('base64'),
      iv: Buffer.from(iv).toString('base64'),
      tag: cipher.getAuthTag().toString('base64'),
      body: body.toString('base64'),
    })
  );
}

type SealedEnvelope = {
  readonly key: string;
  readonly iv: string;
  readonly tag: string;
  readonly body: string;
};

function sealedEnvelope(text: string): SealedEnvelope {
  const parsed = requireRecord(JSON.parse(text), 'evidence envelope');
  return {
    key: requireString(parsed['key'], 'evidence envelope key'),
    iv: requireString(parsed['iv'], 'evidence envelope iv'),
    tag: requireString(parsed['tag'], 'evidence envelope tag'),
    body: requireString(parsed['body'], 'evidence envelope body'),
  };
}

export function openEvidence(encrypted: string, privateKey: string): string {
  const record = sealedEnvelope(decodeBaselineLog(encrypted));
  const key = privateDecrypt(
    {
      key: privateKey,
      padding: constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: 'sha256',
    },
    Buffer.from(record.key, 'base64')
  );
  const decipher = createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(record.iv, 'base64')
  );
  decipher.setAuthTag(Buffer.from(record.tag, 'base64'));
  return gunzipSync(
    Buffer.concat([
      decipher.update(Buffer.from(record.body, 'base64')),
      decipher.final(),
    ]),
    { maxOutputLength: 128 * 1024 * 1024 }
  ).toString('utf8');
}
