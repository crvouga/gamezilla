import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { assert } from '@pkgs/assert-root-shared-ts/singleton';
import { assertWithinLimit, LIMITS } from './limits';

export function normalizeSql(sql: string): string {
  assert.ok(typeof sql === 'string', 'normalizeSql: sql must be string');
  assert.ok(sql.length > 0, 'normalizeSql: sql must be non-empty');
  let s = sql;
  s = s.replace(/\/\*[\s\S]*?\*\//g, ' ');
  s = s.replace(/--[^\n]*/g, ' ');
  s = s.replace(
    /\bIN\s*\(\s*(?:\?|\$\d+|:\d+)(?:\s*,\s*(?:\?|\$\d+|:\d+))*\s*\)/gi,
    'IN (?)'
  );
  s = s.replace(/\s+/g, ' ').trim();
  s = s.toLowerCase();
  assertWithinLimit(s.length, LIMITS.maxSqlFingerprintLength, 'normalized sql');
  assert.ok(s.length > 0, 'normalizeSql: normalized sql empty');
  return s;
}

export function fingerprintSql(sql: string): string {
  const normalized = normalizeSql(sql);
  const hex = bytesToHex(sha256(utf8ToBytes(normalized)));
  assert.ok(hex.length === 64, 'fingerprint must be sha256 hex');
  return hex;
}
