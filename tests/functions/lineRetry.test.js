import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fetchLineProfile } from '../../functions/src/handlers/lineAuth.js';

const answer = { ok: true, json: async () => ({ userId: 'U1', displayName: 'A' }) };
const dropped = () => Promise.reject(new TypeError('fetch failed'));

describe('LINE API connection retries', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('a dropped connection is tried again', async () => {
    const fetchImpl = vi.fn(dropped).mockImplementationOnce(dropped).mockImplementationOnce(async () => answer);
    const profile = fetchLineProfile('tok', { env: {}, fetchImpl });
    await vi.runAllTimersAsync();
    await expect(profile).resolves.toMatchObject({ userId: 'U1' });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('gives up after three tries', async () => {
    const fetchImpl = vi.fn(dropped);
    const check = expect(fetchLineProfile('tok', { env: {}, fetchImpl })).rejects.toThrow('fetch failed');
    await vi.runAllTimersAsync();
    await check;
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('a refused token is not retried', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: false, status: 401, text: async () => 'bad' }));
    await expect(fetchLineProfile('tok', { env: {}, fetchImpl })).rejects.toThrow('401');
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });
});
