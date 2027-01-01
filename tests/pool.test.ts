import { describe, it, expect, vi } from 'vitest';
import { pool } from '@/lib/analyzer/pool';

describe('pool() concurrency and single-execution guarantee (PR A)', () => {
  it('handles an empty array without invoking fn', async () => {
    const fn = vi.fn(async (x: number) => x * 2);
    const results = await pool(6, [], fn);

    expect(results).toEqual([]);
    expect(fn).toHaveBeenCalledTimes(0);
  });

  it('calls fn exactly once per item when concurrency > item count', async () => {
    const items = ['a', 'b', 'c'];
    const fn = vi.fn(async (x: string) => x.toUpperCase());

    const results = await pool(6, items, fn);

    expect(fn).toHaveBeenCalledTimes(items.length);
    expect(results).toEqual(['A', 'B', 'C']);
  });

  it('calls fn exactly once per item when concurrency === item count', async () => {
    const items = [0, 1, 2, 3, 4, 5];
    const fn = vi.fn(async (x: number) => x + 10);

    const results = await pool(6, items, fn);

    expect(fn).toHaveBeenCalledTimes(items.length);
    expect(results).toEqual([10, 11, 12, 13, 14, 15]);
  });

  it('calls fn exactly once per item when concurrency < item count', async () => {
    const items = Array.from({ length: 150 }, (_, i) => i);
    const fn = vi.fn(async (x: number) => x * 2);

    const results = await pool(6, items, fn);

    expect(fn).toHaveBeenCalledTimes(150);
    expect(results).toEqual(items.map((i) => i * 2));
  });

  it('preserves result ordering by input index even when later items resolve first', async () => {
    const items = [
      { id: 0, delayMs: 40 },
      { id: 1, delayMs: 5 },
      { id: 2, delayMs: 25 },
      { id: 3, delayMs: 0 },
      { id: 4, delayMs: 15 },
    ];
    const fn = vi.fn(async (item: { id: number; delayMs: number }) => {
      await new Promise((resolve) => setTimeout(resolve, item.delayMs));
      return item.id;
    });

    const results = await pool(3, items, fn);

    expect(fn).toHaveBeenCalledTimes(items.length);
    expect(results).toEqual([0, 1, 2, 3, 4]);
  });
});
