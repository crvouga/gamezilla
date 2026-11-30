/** @jsxImportSource @solidjs/web */
import { PRODUCT } from '@libs/product-identity-shared-ts/product-identity';
import { LegalScreenView } from './legal-screen-view';
import { TERMS_OF_SERVICE } from './terms-of-service';

export default function TermsOfServiceScreen() {
  return (
    <LegalScreenView
      document="terms"
      sections={TERMS_OF_SERVICE}
      contact={PRODUCT.brand.securityContact}
    />
  );
}
