/** @jsxImportSource @solidjs/web */
import { PRODUCT } from '@libs/product-identity-shared-ts/product-identity';
import { LegalScreenView } from './legal-screen-view';
import { PRIVACY_POLICY } from './privacy-policy';

export default function PrivacyPolicyScreen() {
  return (
    <LegalScreenView
      document="privacy"
      sections={PRIVACY_POLICY}
      contact={PRODUCT.brand.securityContact}
    />
  );
}
