import { Capacitor, registerPlugin } from '@capacitor/core';
import type {
  StoreBillingPort,
  StoreBillingProvider,
  StoreProductOffer,
  StorePurchaseProof,
} from '@pkgs/billing-root-shared-ts/store-billing-port';

type NativeProductItem = {
  readonly productId: string;
  readonly displayPrice: string;
  readonly currencyCode?: string | null;
};

type NativePurchaseResult =
  | { readonly canceled: true }
  | {
      readonly canceled: false;
      readonly provider: StoreBillingProvider;
      readonly token: string;
      readonly productId: string;
      readonly transactionId?: string;
    };

type NativeStoreBillingPlugin = {
  loadProducts(options: {
    readonly productIds: readonly string[];
  }): Promise<{ readonly products: readonly NativeProductItem[] }>;
  purchase(options: {
    readonly productId: string;
    readonly accountId: string;
  }): Promise<NativePurchaseResult>;
  restore(): Promise<{ readonly purchases: readonly StorePurchaseProof[] }>;
  finishTransaction(options: { readonly transactionId: string }): Promise<void>;
  openManagement(): Promise<void>;
};

const StoreBilling = registerPlugin<NativeStoreBillingPlugin>('StoreBilling');

function nativeStoreProvider(): StoreBillingProvider | null {
  const platform = Capacitor.getPlatform();
  if (platform === 'ios') return 'apple';
  if (platform === 'android') return 'google';
  return null;
}

export function createCapacitorStoreBilling(): StoreBillingPort | undefined {
  const provider = nativeStoreProvider();
  if (provider === null) return undefined;
  return {
    provider,
    async loadProducts(priceKeys): Promise<readonly StoreProductOffer[]> {
      const { products } = await StoreBilling.loadProducts({
        productIds: priceKeys,
      });
      return products.map((item) => ({
        priceKey: item.productId,
        productId: item.productId,
        displayPrice: item.displayPrice,
        currencyCode: item.currencyCode ?? null,
      }));
    },
    async purchase({ priceKey, accountId }) {
      const result = await StoreBilling.purchase({
        productId: priceKey,
        accountId,
      });
      if (result.canceled) return null;
      return {
        provider: result.provider,
        token: result.token,
        productId: result.productId,
        ...(result.transactionId !== undefined
          ? { transactionId: result.transactionId }
          : {}),
      };
    },
    async restore() {
      const { purchases } = await StoreBilling.restore();
      return purchases;
    },
    async finishTransaction(proof) {
      if (proof.transactionId === undefined) return;
      await StoreBilling.finishTransaction({
        transactionId: proof.transactionId,
      });
    },
    async openManagement() {
      await StoreBilling.openManagement();
    },
  };
}
