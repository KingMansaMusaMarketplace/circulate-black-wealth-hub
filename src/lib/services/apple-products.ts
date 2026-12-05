// Single App Store registry shared by StoreKit registration and subscription lookup.
export const APPLE_PRODUCT_IDS = {
  ESSENTIALS: 'com.mansamusa.essentials.monthly',
  STARTER: 'com.mansamusa.starter.monthly',
} as const;

export type AppleProductId = typeof APPLE_PRODUCT_IDS[keyof typeof APPLE_PRODUCT_IDS];
export const ALL_APPLE_PRODUCT_IDS: AppleProductId[] = [APPLE_PRODUCT_IDS.ESSENTIALS, APPLE_PRODUCT_IDS.STARTER];

export function appleTierForProduct(productId: string): 'free' | 'essentials' | 'starter' {
  if (productId === APPLE_PRODUCT_IDS.ESSENTIALS) return 'essentials';
  if (productId === APPLE_PRODUCT_IDS.STARTER) return 'starter';
  return 'free';
}
