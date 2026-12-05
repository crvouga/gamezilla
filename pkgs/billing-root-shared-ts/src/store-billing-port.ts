export type StoreBillingProvider = 'apple' | 'google';

export type StoreProductOffer = {
  readonly priceKey: string;
  readonly productId: string;
  readonly displayPrice: string;
  readonly currencyCode: string | null;
};

export type StorePurchaseProof = {
  readonly provider: StoreBillingProvider;
  readonly token: string;
  readonly productId: string;
  readonly transactionId?: string;
};

export type StoreBillingPort = {
  readonly provider: StoreBillingProvider;
  readonly loadProducts: (
    priceKeys: readonly string[]
  ) => Promise<readonly StoreProductOffer[]>;
  readonly purchase: (args: {
    readonly priceKey: string;
    readonly accountId: string;
  }) => Promise<StorePurchaseProof | null>;
  readonly restore: () => Promise<readonly StorePurchaseProof[]>;
  readonly finishTransaction: (proof: StorePurchaseProof) => Promise<void>;
  readonly openManagement: () => Promise<void>;
};
