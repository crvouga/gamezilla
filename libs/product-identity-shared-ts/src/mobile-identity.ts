import type { ProductIdentity } from './identity-schema';

export function androidApplicationId(
  identity: Pick<ProductIdentity, 'technical'>
): string {
  return 'app.' + identity.technical.namespace + '.mobile';
}

export function mobileAssociations(
  identity: ProductIdentity,
  applePrefix?: string,
  playCertificates?: string
): Record<string, unknown> {
  const documents: Record<string, unknown> = {};
  if (applePrefix) {
    if (!/^[A-Z0-9]{10}$/.test(applePrefix))
      throw new Error('Invalid Apple App ID prefix');
    documents['apple-app-site-association'] = {
      applinks: {
        details: [
          {
            appIDs: [applePrefix + '.' + identity.external.appleBundleId],
            components: [{ '/': '/sso-callback' }, { '/': '/chess/puzzle/*' }],
          },
        ],
      },
    };
  }
  if (playCertificates) {
    const fingerprints = playCertificates
      .split(',')
      .map((value) => value.trim().toUpperCase());
    if (
      fingerprints.some(
        (value) => !/^(?:[A-F0-9]{2}:){31}[A-F0-9]{2}$/.test(value)
      )
    )
      throw new Error('Invalid Play app signing certificate fingerprint');
    documents['assetlinks.json'] = [
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: androidApplicationId(identity),
          sha256_cert_fingerprints: fingerprints,
        },
      },
    ];
  }
  return documents;
}
