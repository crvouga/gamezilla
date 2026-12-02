import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { BLOB_CHUNK_BYTES } from './blob-wire';

const BASE64_SLICE = 0x2000;

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const slices = Math.ceil(bytes.length / BASE64_SLICE);
  for (let slice = 0; slice < slices; slice++) {
    const offset = slice * BASE64_SLICE;
    binary += String.fromCharCode(
      ...bytes.subarray(offset, offset + BASE64_SLICE)
    );
  }
  return btoa(binary);
}

export function base64ToBytes(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1)
    bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export type Sha256Stream = {
  readonly update: (bytes: Uint8Array) => void;
  readonly hex: () => string;
};

export function createSha256Stream(): Sha256Stream {
  const hash = sha256.create();
  return {
    update: (bytes) => {
      hash.update(bytes);
    },
    hex: () => bytesToHex(hash.digest()),
  };
}

export function sha256BytesHex(bytes: Uint8Array): string {
  return bytesToHex(sha256(bytes));
}

const SIZE_BYTES = 8;

export function treeDigestHex(
  chunkDigests: readonly string[],
  size: number
): string {
  const hash = sha256.create();
  for (const digest of chunkDigests) hash.update(hexToBytes(digest));
  const length = new Uint8Array(SIZE_BYTES);
  new DataView(length.buffer).setBigUint64(0, BigInt(size));
  hash.update(length);
  return bytesToHex(hash.digest());
}

export type TreeDigest = {
  readonly addChunk: (bytes: Uint8Array) => void;
  readonly hex: (size: number) => string;
};

export function createTreeDigest(): TreeDigest {
  const digests: string[] = [];
  return {
    addChunk: (bytes) => {
      digests.push(sha256BytesHex(bytes));
    },
    hex: (size) => treeDigestHex(digests, size),
  };
}

export function treeDigestOfBytes(bytes: Uint8Array): string {
  const tree = createTreeDigest();
  const chunks = Math.ceil(bytes.byteLength / BLOB_CHUNK_BYTES);
  for (let chunk = 0; chunk < chunks; chunk++) {
    const offset = chunk * BLOB_CHUNK_BYTES;
    tree.addChunk(bytes.subarray(offset, offset + BLOB_CHUNK_BYTES));
  }
  return tree.hex(bytes.byteLength);
}
