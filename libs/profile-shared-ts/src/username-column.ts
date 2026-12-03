import { indexFingerprintName } from '@pkgs/db-schema-root-shared-ts/index-fingerprint';

export const USERNAME_NORM_UNIQUE_INDEX = indexFingerprintName(
  'profile',
  ['username_norm'],
  true
);

export const USERNAME_TAKEN_CONSTRAINT_ERROR = {
  code: 'USERNAME_TAKEN',
  message: 'Username is taken.',
} as const;
