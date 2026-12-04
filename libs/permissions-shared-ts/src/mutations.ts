import { claimAdRewardMutation } from './claim-ad-reward-mutation';
import { consumeQuotaMutation } from './consume-quota-mutation';

export const PERMISSIONS_MUTATIONS = [
  consumeQuotaMutation,
  claimAdRewardMutation,
] as const;
