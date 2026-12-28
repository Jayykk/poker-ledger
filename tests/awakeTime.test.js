import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createAwakeClock, withAwakeTimeout } from '../src/utils/awakeTime.js';

describe('awakeTime', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  // The page suspended: the wall clock moves on, no timer runs
  const suspend = (ms) => vi.setSystemTime(Date.now() + ms);

  it('counts running time, not a suspended stretch', () => {
    const clock = createAwakeClock();
    vi.advanceTimersByTime(3000);
    suspend(380000);
    vi.advanceTimersByTime(2000);
    clock.stop();
    expect(clock.elapsed()).toBeGreaterThanOrEqual(5000);
    expect(clock.elapsed()).toBeLessThanOrEqual(6500);
  });

  it('work that finishes after a long suspension still counts', async () => {
    let finish;
    const work = withAwakeTimeout(new Promise((r) => { finish = r; }), 10000, 'initAuth');
    vi.advanceTimersByTime(1000);
    suspend(380000);
    vi.advanceTimersByTime(1000);
    finish('user');
    await expect(work).resolves.toBe('user');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('work that hangs while the app runs times out', async () => {
    const work = withAwakeTimeout(new Promise(() => {}), 10000, 'initAuth');
    const check = expect(work).rejects.toThrow('initAuth timeout (10000ms)');
    vi.advanceTimersByTime(10500);
    await check;
    expect(vi.getTimerCount()).toBe(0);
  });
});
