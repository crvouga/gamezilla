// @io-wall-ok filesystem process environment
import { appendFileSync } from 'node:fs';
import { configuredIdentity } from '@libs/product-brand-shared-ts/identity-input';

const mode = process.env['PRODUCT_IDENTITY_MODE'] ?? 'fixture';
if (mode !== 'fixture' && mode !== 'configured')
  throw new Error('PRODUCT_IDENTITY_MODE must be fixture or configured');

const injected = process.env['PRODUCT_IDENTITY_JSON'];
const repository = process.env['REPOSITORY_IDENTITY_JSON'];
if (injected?.trim() || repository?.trim()) {
  const identity = configuredIdentity(injected, () => repository);
  const destination = process.env['GITHUB_ENV'];
  if (!destination)
    throw new Error('GITHUB_ENV is required to export identity');
  appendFileSync(
    destination,
    `PRODUCT_IDENTITY_JSON=${JSON.stringify(identity)}\nPRODUCT_IDENTITY_MODE=${mode}\n`
  );
  process.stdout.write('Public build identity injected; values omitted.\n');
}
