import { describe, it, expect } from 'vitest';
import { validateDeal, isExpired } from './validate';
import { scoreDeal } from './score';
import type { ExtractedDeal } from '../types';

function deal(overrides: Partial<ExtractedDeal> = {}): ExtractedDeal {
  return {
    title: '2-for-1 Pizza Tuesdays',
    description: 'Buy one pizza, get one free every Tuesday.',
    dealType: 'bogo',
    price: null,
    originalPrice: null,
    discountPercent: null,
    daysOfWeek: ['tuesday'],
    validFrom: null,
    validUntil: null,
    terms: null,
    ...overrides,
  };
}

describe('validateDeal', () => {
  it('keeps a good deal and trims fields', () => {
    const result = validateDeal(deal({ title: '  Happy Hour  ' }));
    expect(result?.title).toBe('Happy Hour');
  });

  it('drops deals without a real title', () => {
    expect(validateDeal(deal({ title: '' }))).toBeNull();
    expect(validateDeal(deal({ title: 'ab' }))).toBeNull();
  });

  it('clamps out-of-range discount percent', () => {
    expect(validateDeal(deal({ discountPercent: 250 }))?.discountPercent).toBe(100);
    expect(validateDeal(deal({ discountPercent: -5 }))?.discountPercent).toBeNull();
  });

  it('nulls inverted date ranges', () => {
    const result = validateDeal(deal({ validFrom: '2026-12-01', validUntil: '2026-01-01' }));
    expect(result?.validFrom).toBeNull();
    expect(result?.validUntil).toBeNull();
  });
});

describe('isExpired', () => {
  it('flags past valid_until', () => {
    expect(isExpired(deal({ validUntil: '2000-01-01' }))).toBe(true);
  });
  it('treats missing valid_until as not expired', () => {
    expect(isExpired(deal({ validUntil: null }))).toBe(false);
  });
});

describe('scoreDeal', () => {
  it('scores a rich discount deal higher than a vague one', () => {
    const rich = scoreDeal(
      deal({ dealType: 'discount', discountPercent: 50, validUntil: '2099-01-01', terms: 'Dine-in only' }),
    );
    const vague = scoreDeal(deal({ dealType: 'other', description: null, daysOfWeek: [] }));
    expect(rich).toBeGreaterThan(vague);
    expect(rich).toBeLessThanOrEqual(100);
  });
});
