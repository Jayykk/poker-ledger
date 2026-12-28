import { describe, expect, it } from 'vitest';
import { returnsAfterLogin } from '../src/utils/loginReturn.js';

const to = (path, params = {}, meta = {}) => ({ path, params, meta: { requiresAuth: true, ...meta } });

describe('returnsAfterLogin', () => {
  it('always comes back to rooms and events', () => {
    expect(returnsAfterLogin(to('/game/1', { gameId: '1' }), true)).toBe(true);
    expect(returnsAfterLogin(to('/session/1', { sessionId: '1' }), false)).toBe(true);
  });
  it('comes back to marked pages only when signed out', () => {
    expect(returnsAfterLogin(to('/report', {}, { returnAfterLogin: true }), false)).toBe(true);
    expect(returnsAfterLogin(to('/report', {}, { returnAfterLogin: true }), true)).toBe(false);
  });
  it('leaves other and public pages alone', () => {
    expect(returnsAfterLogin(to('/lobby'), false)).toBe(false);
    expect(returnsAfterLogin(to('/login', {}, { requiresAuth: false }), false)).toBe(false);
    expect(returnsAfterLogin(to('/dealer-clock/1', { sessionId: '1' }, { requiresAuth: false }), false)).toBe(false);
  });
});
