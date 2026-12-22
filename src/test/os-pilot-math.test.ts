import { describe, expect, it } from 'vitest';
import { cashForecast, impactFor, orderTotals } from '@/pages/os/OsPilotStations2';
import { isOsPilot } from '@/pages/os/os-stations';

// The real scenarios live on the server; these sample rules exercise the math only.
const rules = {
  menu: [{ name: 'Latte', price: 5.5 }, { name: 'Drip', price: 3 }, { name: 'Scone', price: 4.25 }, { name: 'Beans', price: 16 }],
  taxRate: 0.1025, pointsPerDollar: 10, startingCash: 18400, monthlyCosts: 31200,
};

describe('OS pilot sample math', () => {
  it('two lattes and a bag of beans total $27 plus tax and earn 270 points', () => {
    const t = orderTotals([2, 0, 0, 1], rules);
    expect(t.subtotal).toBe(27);
    expect(t.tax).toBe(2.77);
    expect(t.points).toBe(270);
  });
  it('cash forecast drops $2,800 a month at $28,400 sales from $18,400', () => {
    expect(cashForecast(28400, rules, 2)).toEqual([15600, 12800]);
  });
  it('68% of $10,000 stays local', () => {
    expect(impactFor(10000, 0.68)).toEqual({ local: 6800, yearly: 81600 });
  });
  it('the walkthrough opens only with scenarios the server sent', () => {
    expect(isOsPilot(undefined)).toBe(false);
    expect(isOsPilot({ ...rules, dispatch: [], reviews: [], posts: {}, docs: [], localShare: 0.68 })).toBe(false);
  });
});
