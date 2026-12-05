import { describe, expect, it } from 'vitest';
import { ALL_APPLE_PRODUCT_IDS, APPLE_PRODUCT_IDS, appleTierForProduct } from '@/lib/services/apple-products';

describe('Apple product registry', () => {
  it('registers and maps exactly the two supported monthly products', () => {
    expect(ALL_APPLE_PRODUCT_IDS).toEqual(['com.mansamusa.essentials.monthly', 'com.mansamusa.starter.monthly']);
    expect(appleTierForProduct(APPLE_PRODUCT_IDS.ESSENTIALS)).toBe('essentials');
    expect(appleTierForProduct(APPLE_PRODUCT_IDS.STARTER)).toBe('starter');
  });

  it('never treats an unrecognized product as Essentials', () => {
    expect(appleTierForProduct('com.example.unknown')).toBe('free');
  });
});
