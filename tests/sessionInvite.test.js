import { describe, it, expect } from 'vitest';
import {
  canInvite, inviteCandidates, isInvited, lastEventParticipants, pendingInvitees,
} from '../src/utils/sessionFlow.js';

// 邀請牌友: who may invite, who is still waiting to answer, and what the
// picker shows for each 牌友.

const session = (over = {}) => ({
  id: 's1',
  hostUid: 'host',
  status: 'scheduling',
  participantUids: ['host', 'amy'],
  periods: [],
  ...over,
});

describe('canInvite', () => {
  it('the host and anyone signed up, until the event ends', () => {
    expect(canInvite(session(), 'host')).toBe(true);
    expect(canInvite(session(), 'amy')).toBe(true);
    expect(canInvite(session(), 'bob')).toBe(false);
    // a host who dropped out of every period still hosts
    expect(canInvite(session({ participantUids: ['amy'] }), 'host')).toBe(true);
    expect(canInvite(session({ status: 'active' }), 'amy')).toBe(true);
    expect(canInvite(session({ status: 'completed' }), 'host')).toBe(false);
    expect(canInvite(null, 'host')).toBe(false);
    expect(canInvite(session(), null)).toBe(false);
  });
});

describe('pendingInvitees / isInvited', () => {
  it('invited, not signed up, not declined', () => {
    const s = session({ invitedUids: ['amy', 'bob', 'cat', 'dan', 'host', 'bob'], declinedUids: ['cat'] });
    expect(pendingInvitees(s)).toEqual(['bob', 'dan']);
    expect(isInvited(s, 'bob')).toBe(true);
    // signed up since, said no, the host, or never invited
    expect(isInvited(s, 'amy')).toBe(false);
    expect(isInvited(s, 'cat')).toBe(false);
    expect(isInvited(s, 'host')).toBe(false);
    expect(isInvited(s, 'eve')).toBe(false);
  });

  it('an event with no invites, or one that is over, has nobody waiting on it', () => {
    expect(pendingInvitees(session())).toEqual([]);
    expect(pendingInvitees(null)).toEqual([]);
    const over = session({ status: 'completed', invitedUids: ['bob'] });
    expect(isInvited(over, 'bob')).toBe(false);
  });

  it('cancelling a sign-up leaves the invite open again', () => {
    const s = session({ invitedUids: ['amy'] });
    expect(isInvited(s, 'amy')).toBe(false);
    expect(isInvited({ ...s, participantUids: ['host'] }, 'amy')).toBe(true);
  });
});

describe('inviteCandidates', () => {
  it('each 牌友 once: signed up, already invited, or free to pick', () => {
    const s = session({ invitedUids: ['bob', 'cat'], declinedUids: ['cat'] });
    expect(inviteCandidates(s, ['amy', 'bob', 'cat', 'dan', 'host', 'dan', '', null])).toEqual([
      { uid: 'amy', state: 'joined' },
      { uid: 'bob', state: 'invited' },
      // said no: still on the list, so not invited (or pushed to) again
      { uid: 'cat', state: 'invited' },
      { uid: 'dan', state: 'free' },
      { uid: 'host', state: 'joined' },
    ]);
    expect(inviteCandidates(s, null)).toEqual([]);
  });
});

describe('lastEventParticipants', () => {
  it('who signed up for my latest other event', () => {
    const list = [
      { id: 'old', dateTimeMs: 100, participantUids: ['amy'] },
      { id: 's1', dateTimeMs: 900, participantUids: ['zed'] },
      { id: 'new', dateTimeMs: 500, participantUids: ['bob', 'cat'] },
      { id: 'empty', dateTimeMs: 800, participantUids: [] },
    ];
    expect(lastEventParticipants(list, 's1')).toEqual(['bob', 'cat']);
    expect(lastEventParticipants([list[1]], 's1')).toEqual([]);
    expect(lastEventParticipants(null, 's1')).toEqual([]);
  });
});
