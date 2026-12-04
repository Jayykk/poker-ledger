/**
 * Firestore security-rules tests.
 *
 * Run via `npm run test:rules` — requires the Firestore emulator
 * (`firebase emulators:exec` wraps this suite; see package.json).
 *
 * These tests pin down the access model:
 *  - `get` by document ID stays open (link-based joining / shared URLs)
 *  - `list` is restricted so strangers cannot enumerate the database
 *  - Cloud-Functions-only collections reject client writes
 */
import { readFileSync } from 'node:fs';
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from '@firebase/rules-unit-testing';
import {
  doc, getDoc, getDocs, setDoc, updateDoc, addDoc, deleteDoc,
  collection, collectionGroup, query, where, serverTimestamp, Timestamp,
} from 'firebase/firestore';

let testEnv;

const ALICE = 'alice-uid';
const BOB = 'bob-uid';
const CHARLIE = 'charlie-uid';
const ADMIN = 'admin-uid';

const aliceDb = () => testEnv.authenticatedContext(ALICE).firestore();
const bobDb = () => testEnv.authenticatedContext(BOB).firestore();
const charlieDb = () => testEnv.authenticatedContext(CHARLIE).firestore();
const adminDb = () => testEnv.authenticatedContext(ADMIN).firestore();
const anonDb = () => testEnv.unauthenticatedContext().firestore();

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: 'poker-ledger-rules-test',
    firestore: {
      rules: readFileSync('firestore.rules', 'utf8'),
    },
  });
});

afterAll(async () => {
  await testEnv?.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  // Seed data with rules disabled (simulates Cloud Functions / existing data).
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'admins', ADMIN), { role: 'admin' });

    await setDoc(doc(db, 'games', 'active-game'), {
      status: 'active', hostUid: ALICE, players: [], name: 'Active',
    });
    await setDoc(doc(db, 'games', 'settled-game'), {
      status: 'completed', hostUid: ALICE, players: [], name: 'Settled',
    });
    await setDoc(doc(db, 'games', 'active-tournament'), {
      status: 'active', type: 'tournament', hostUid: ALICE,
      players: [{ uid: BOB, name: 'Bob', buyIn: 1000 }], name: 'Tournament',
    });
    await setDoc(doc(db, 'games', 'active-game', 'hands', 'hand-1'), {
      players: [], createdAt: new Date(),
    });
    // 補記手牌: finished games. Roster slot 0 is a guest, slot 1 is Bob;
    // Alice hosts without playing.
    const DAY = 24 * 60 * 60 * 1000;
    const roster = [{ id: 'g', name: 'Guest' }, { id: 'p1', uid: BOB, name: 'Bob' }];
    await setDoc(doc(db, 'games', 'recent-game'), {
      status: 'completed', hostUid: ALICE, players: roster, name: 'Yesterday',
      completedAt: new Date(Date.now() - DAY),
    });
    await setDoc(doc(db, 'games', 'old-game'), {
      status: 'completed', hostUid: ALICE, players: roster, name: 'Last month',
      completedAt: new Date(Date.now() - 8 * DAY),
    });
    // Settled before completedAt was written: updatedAt stands in
    await setDoc(doc(db, 'games', 'legacy-game'), {
      status: 'completed', hostUid: ALICE, players: roster, name: 'Legacy',
      updatedAt: new Date(Date.now() - DAY),
    });
    await setDoc(doc(db, 'games', 'recent-game', 'hands', 'bob-after'), {
      players: [], createdAt: Date.now(), recordedBy: BOB, recordedAfter: true, recorderIndex: 1,
    });

    // A room left behind by the retired online tables
    await setDoc(doc(db, 'pokerGames', 'old-room'), {
      status: 'waiting', meta: { createdBy: ALICE },
    });
    await setDoc(doc(db, 'pokerGames', 'old-room', 'private', ALICE), {
      holeCards: ['Ah', 'Kd'],
    });

    await setDoc(doc(db, 'transactions', 'tx-1'), {
      gameId: 'active-game', status: 'active', amount: 100,
      targetUid: BOB, actionUid: ALICE,
    });
    // Recorded by Bob in Alice's game — exercises the host-undo branch.
    await setDoc(doc(db, 'transactions', 'tx-by-bob'), {
      gameId: 'active-game', status: 'active', amount: 200,
      targetUid: BOB, actionUid: BOB,
    });

    await setDoc(doc(db, 'tournamentSessions', 'dealer-on'), {
      hostUid: ALICE, dealerModeEnabled: true, status: 'running',
    });
    await setDoc(doc(db, 'tournamentSessions', 'dealer-off'), {
      hostUid: ALICE, dealerModeEnabled: false, status: 'running',
    });

    await setDoc(doc(db, 'timeBankSessions', 'tb-1'), {
      hostUid: ALICE, seconds: 60,
    });

    await setDoc(doc(db, 'users', ALICE), { name: 'Alice' });
    await setDoc(doc(db, 'users', BOB), { name: 'Bob' });
    // 牌友圈 (written by Cloud Functions): who each may invite to an event
    await setDoc(doc(db, 'userTitles', ALICE), { pals: [BOB, CHARLIE, 'dave'] });
    await setDoc(doc(db, 'userTitles', BOB), { pals: [ALICE, CHARLIE, 'dave'] });

    // Live event (Session v2 — periods): Alice hosts, scheduling.
    await setDoc(doc(db, 'sessions', 'evt-1'), {
      hostUid: ALICE,
      hostName: 'Alice',
      status: 'scheduling',
      periods: [
        { id: 'pA', order: 0, label: '下午', type: 'cash', maxPlayers: 8, status: 'queued', roster: [], rosterUids: [] },
      ],
      participantUids: [],
      currentSlotIndex: -1,
      activeSlot: null,
    });
    // An event Bob has RSVP'd to a period of (Alice hosts).
    await setDoc(doc(db, 'sessions', 'evt-joined'), {
      hostUid: ALICE, hostName: 'Alice', status: 'scheduling',
      periods: [
        { id: 'pB', order: 0, label: '晚上', type: 'tournament', maxPlayers: 9, status: 'queued',
          roster: [{ uid: BOB, name: 'Bob' }], rosterUids: [BOB] },
      ],
      participantUids: [BOB],
      currentSlotIndex: -1, activeSlot: null,
    });
  });
});

describe('games (ledger)', () => {
  it('any signed-in user can GET a game by ID (link-based join)', async () => {
    await assertSucceeds(getDoc(doc(bobDb(), 'games', 'settled-game')));
  });

  it('unauthenticated users cannot read games', async () => {
    await assertFails(getDoc(doc(anonDb(), 'games', 'active-game')));
  });

  it('lobby can LIST active games', async () => {
    await assertSucceeds(getDocs(
      query(collection(bobDb(), 'games'), where('status', '==', 'active'))
    ));
  });

  it('hosts can LIST their own games regardless of status', async () => {
    await assertSucceeds(getDocs(
      query(collection(aliceDb(), 'games'), where('hostUid', '==', ALICE))
    ));
  });

  it('non-admins cannot enumerate all games (unfiltered list)', async () => {
    await assertFails(getDocs(collection(bobDb(), 'games')));
  });

  it('non-admins cannot LIST settled games they do not host', async () => {
    await assertFails(getDocs(
      query(collection(bobDb(), 'games'), where('status', '==', 'completed'))
    ));
  });

  it('admins can enumerate all games', async () => {
    await assertSucceeds(getDocs(collection(adminDb(), 'games')));
  });

  it('create requires hostUid to match the caller', async () => {
    await assertFails(setDoc(doc(bobDb(), 'games', 'spoofed-game'), {
      status: 'active', hostUid: ALICE, players: [], name: 'Spoofed',
    }));
    await assertSucceeds(setDoc(doc(bobDb(), 'games', 'bobs-game'), {
      status: 'active', hostUid: BOB, players: [], name: 'Bob\'s',
    }));
  });

  it('non-hosts may update the roster (capability model: link = invite)', async () => {
    await assertSucceeds(updateDoc(doc(bobDb(), 'games', 'active-game'), {
      players: [{ uid: BOB, name: 'Bob', buyIn: 1000 }],
    }));
  });

  it('non-hosts may bump the roster rev alongside a roster write', async () => {
    await assertSucceeds(updateDoc(doc(bobDb(), 'games', 'active-game'), {
      players: [{ uid: BOB, name: 'Bob', buyIn: 2000 }], rev: 1,
    }));
  });

  it('a roster transaction can write the game and its audit record together', async () => {
    const { runTransaction } = await import('firebase/firestore');
    const db = bobDb();
    await assertSucceeds(runTransaction(db, async (t) => {
      const gameRef = doc(db, 'games', 'active-game');
      await t.get(gameRef);
      t.update(gameRef, { players: [{ uid: BOB, name: 'Bob', buyIn: 3000 }], rev: 2 });
      t.set(doc(collection(db, 'transactions')), {
        gameId: 'active-game', actionUid: BOB, amount: 1000, type: 'buy_in', status: 'active',
      });
    }));
  });

  it('non-hosts cannot touch settlement, lifecycle, or ownership fields', async () => {
    await assertFails(updateDoc(doc(bobDb(), 'games', 'active-game'), {
      status: 'completed', settlementSnapshot: [{ odId: BOB, profit: 99999 }],
    }));
    await assertFails(updateDoc(doc(bobDb(), 'games', 'active-game'), {
      hostUid: BOB,
    }));
    await assertFails(updateDoc(doc(bobDb(), 'games', 'active-game'), {
      players: [], rate: 100,
    }));
  });

  it('non-hosts cannot rewrite the roster of a settled game (it would re-project all stats)', async () => {
    await assertFails(updateDoc(doc(bobDb(), 'games', 'settled-game'), {
      players: [{ uid: BOB, name: 'Bob', buyIn: 0, stack: 99999 }],
    }));
  });

  it('the host can still correct a settled game', async () => {
    await assertSucceeds(updateDoc(doc(aliceDb(), 'games', 'settled-game'), {
      players: [{ uid: ALICE, name: 'Alice', buyIn: 1000, stack: 1000 }],
    }));
  });

  it('tournament participants cannot bypass the callable with direct settlement writes', async () => {
    await assertFails(updateDoc(doc(bobDb(), 'games', 'active-tournament'), {
      status: 'completed',
      settlementSnapshot: [{ odId: BOB, prize: 999999, profit: 999999 }],
    }));
  });

  it('the host can settle (status/rate/settlementSnapshot)', async () => {
    await assertSucceeds(updateDoc(doc(aliceDb(), 'games', 'active-game'), {
      status: 'completed', rate: 10, settlementSnapshot: [],
    }));
  });

  it('only the host or an admin can delete a game', async () => {
    const { deleteDoc } = await import('firebase/firestore');
    await assertFails(deleteDoc(doc(bobDb(), 'games', 'active-game')));
    await assertSucceeds(deleteDoc(doc(aliceDb(), 'games', 'active-game')));
  });

  it('players can create and read manual hand records', async () => {
    await assertSucceeds(addDoc(
      collection(bobDb(), 'games', 'active-game', 'hands'),
      { players: [], createdAt: new Date() }
    ));
    await assertSucceeds(getDocs(collection(bobDb(), 'games', 'active-game', 'hands')));
  });

  it('in the room anyone signed in may still change a hand, but nobody signs one as someone else', async () => {
    await assertSucceeds(updateDoc(doc(charlieDb(), 'games', 'active-game', 'hands', 'hand-1'), { note: 'x' }));
    await assertFails(addDoc(
      collection(bobDb(), 'games', 'active-game', 'hands'),
      { players: [], createdAt: Date.now(), recordedBy: ALICE },
    ));
  });
});

describe('補記手牌 (hands of a finished game)', () => {
  const hands = (db, gameId) => collection(db, 'games', gameId, 'hands');
  const signed = (uid, recorderIndex) => ({
    players: [], createdAt: Date.now(), recordedBy: uid, recordedAfter: true, recorderIndex,
  });

  it('a player of the game, within 7 days, signing the hand as theirs (their roster slot)', async () => {
    await assertSucceeds(addDoc(hands(bobDb(), 'recent-game'), signed(BOB, 1)));
    // completedAt missing: updatedAt is the end
    await assertSucceeds(addDoc(hands(bobDb(), 'legacy-game'), signed(BOB, 1)));
  });

  it('not an outsider, not through someone else\'s slot, not unsigned', async () => {
    await assertFails(addDoc(hands(charlieDb(), 'recent-game'), signed(CHARLIE, 1)));
    await assertFails(addDoc(hands(charlieDb(), 'recent-game'), signed(CHARLIE, 0)));
    await assertFails(addDoc(hands(bobDb(), 'recent-game'), signed(BOB, 0)));
    await assertFails(addDoc(hands(bobDb(), 'recent-game'), signed(BOB, 5)));
    await assertFails(addDoc(hands(bobDb(), 'recent-game'), signed(BOB, '1')));
    await assertFails(addDoc(hands(bobDb(), 'recent-game'), { players: [], createdAt: Date.now() }));
    await assertFails(addDoc(hands(bobDb(), 'recent-game'), { ...signed(BOB, 1), recordedAfter: false }));
    await assertFails(addDoc(hands(charlieDb(), 'recent-game'), signed(BOB, 1)));
  });

  it('closed after 7 days for players', async () => {
    await assertFails(addDoc(hands(bobDb(), 'old-game'), signed(BOB, 1)));
  });

  it('the host and admins still record into a finished game (CashTableEditView), any time', async () => {
    await assertSucceeds(addDoc(hands(aliceDb(), 'old-game'), { players: [], createdAt: Date.now() }));
    await assertSucceeds(addDoc(hands(adminDb(), 'settled-game'), { players: [], createdAt: Date.now() }));
  });

  it('a hand recorded afterwards: changed or removed only by its recorder, the host or an admin', async () => {
    const ref = (db) => doc(db, 'games', 'recent-game', 'hands', 'bob-after');
    await assertFails(updateDoc(ref(charlieDb()), { communityCards: ['A♠'] }));
    await assertSucceeds(updateDoc(ref(bobDb()), { communityCards: ['A♠'] }));
    await assertSucceeds(updateDoc(ref(aliceDb()), { communityCards: ['K♠'] }));
    // stays signed as Bob's
    await assertFails(updateDoc(ref(bobDb()), { recordedBy: CHARLIE }));
    await assertFails(updateDoc(ref(bobDb()), { recordedAfter: false }));
    const { deleteDoc } = await import('firebase/firestore');
    await assertFails(deleteDoc(ref(charlieDb())));
    await assertSucceeds(deleteDoc(ref(aliceDb())));
  });

  it('the recorder may remove their own', async () => {
    const { deleteDoc } = await import('firebase/firestore');
    await assertSucceeds(deleteDoc(doc(bobDb(), 'games', 'recent-game', 'hands', 'bob-after')));
  });
});

describe('pokerGames (retired online tables)', () => {
  it('rooms are closed to everyone, their creator included', async () => {
    await assertFails(getDoc(doc(aliceDb(), 'pokerGames', 'old-room')));
    await assertFails(getDocs(collection(aliceDb(), 'pokerGames')));
    await assertFails(getDoc(doc(aliceDb(), 'pokerGames', 'old-room', 'private', ALICE)));
    await assertFails(setDoc(doc(aliceDb(), 'pokerGames', 'new-room'), {
      status: 'waiting', meta: { createdBy: ALICE },
    }));
    await assertFails(updateDoc(doc(aliceDb(), 'pokerGames', 'old-room'), { status: 'playing' }));
  });
});

describe('hands collection-group (leaderboard special hands)', () => {
  it('signed-in users can run a collectionGroup query over hands', async () => {
    await assertSucceeds(getDocs(query(collectionGroup(bobDb(), 'hands'))));
  });

  it('unauthenticated users cannot', async () => {
    await assertFails(getDocs(query(collectionGroup(anonDb(), 'hands'))));
  });
});

describe('transactions (buy-in audit)', () => {
  it('participants can query a game\'s transaction log by gameId', async () => {
    await assertSucceeds(getDocs(
      query(collection(bobDb(), 'transactions'), where('gameId', '==', 'active-game'))
    ));
  });

  it('create must be signed as the caller with a sane shape', async () => {
    await assertSucceeds(addDoc(collection(bobDb(), 'transactions'), {
      gameId: 'active-game', actionUid: BOB, actionName: 'Bob',
      targetUid: BOB, targetName: 'Bob', amount: 1000, type: 'buy_in',
      status: 'active', undoneBy: null, undoOf: null,
    }));
    // Spoofing someone else as the actor is rejected.
    await assertFails(addDoc(collection(bobDb(), 'transactions'), {
      gameId: 'active-game', actionUid: ALICE, actionName: 'Alice',
      targetUid: BOB, targetName: 'Bob', amount: 1000, type: 'buy_in',
      status: 'active',
    }));
    // Non-numeric amounts and non-active initial status are rejected.
    await assertFails(addDoc(collection(bobDb(), 'transactions'), {
      gameId: 'active-game', actionUid: BOB, actionName: 'Bob',
      targetUid: BOB, targetName: 'Bob', amount: '1000', type: 'buy_in',
      status: 'active',
    }));
    await assertFails(addDoc(collection(bobDb(), 'transactions'), {
      gameId: 'active-game', actionUid: BOB, actionName: 'Bob',
      targetUid: BOB, targetName: 'Bob', amount: 1000, type: 'buy_in',
      status: 'undone',
    }));
  });

  it('undo: allowed for the original actor', async () => {
    await assertSucceeds(updateDoc(doc(aliceDb(), 'transactions', 'tx-1'), {
      status: 'undone',
    }));
  });

  it('undo: allowed for the game host', async () => {
    // tx-by-bob was recorded by Bob in Alice's game — Alice hosts, so she may undo it.
    await assertSucceeds(updateDoc(doc(aliceDb(), 'transactions', 'tx-by-bob'), {
      status: 'undone',
    }));
  });

  it('undo: strangers (neither actor, host, nor admin) are rejected', async () => {
    await assertFails(updateDoc(doc(bobDb(), 'transactions', 'tx-1'), {
      status: 'undone',
    }));
  });

  it('undo cannot change other fields, be reverted, or transition elsewhere', async () => {
    await assertFails(updateDoc(doc(aliceDb(), 'transactions', 'tx-1'), {
      status: 'undone', amount: 999999,
    }));
    await assertFails(updateDoc(doc(aliceDb(), 'transactions', 'tx-1'), {
      status: 'active', amount: 999999,
    }));
  });
});

describe('tournamentSessions', () => {
  it('shared-URL viewers can GET a session by ID', async () => {
    await assertSucceeds(getDoc(doc(bobDb(), 'tournamentSessions', 'dealer-off')));
  });

  it('non-hosts cannot enumerate sessions', async () => {
    await assertFails(getDocs(collection(bobDb(), 'tournamentSessions')));
  });

  it('hosts can LIST their own sessions', async () => {
    await assertSucceeds(getDocs(
      query(collection(aliceDb(), 'tournamentSessions'), where('hostUid', '==', ALICE))
    ));
  });

  it('strangers can drive the clock only when dealer mode is enabled', async () => {
    await assertSucceeds(updateDoc(doc(bobDb(), 'tournamentSessions', 'dealer-on'), {
      'state.status': 'paused', updatedAt: new Date(),
    }));
    await assertFails(updateDoc(doc(bobDb(), 'tournamentSessions', 'dealer-off'), {
      'state.status': 'paused',
    }));
  });

  it('dealer mode never hands over ownership, config or the dealer switch', async () => {
    await assertFails(updateDoc(doc(bobDb(), 'tournamentSessions', 'dealer-on'), {
      hostUid: BOB,
    }));
    await assertFails(updateDoc(doc(bobDb(), 'tournamentSessions', 'dealer-on'), {
      dealerModeEnabled: false,
    }));
    await assertFails(updateDoc(doc(bobDb(), 'tournamentSessions', 'dealer-on'), {
      config: { levels: [] },
    }));
  });
});

describe('sessions (live event layer)', () => {
  it('any signed-in user can GET an event by ID (shared LIFF link)', async () => {
    await assertSucceeds(getDoc(doc(bobDb(), 'sessions', 'evt-1')));
  });

  it('non-hosts cannot enumerate events', async () => {
    await assertFails(getDocs(collection(bobDb(), 'sessions')));
  });

  it('admins list every event, also ones from before invites (no invitedUids field)', async () => {
    await assertSucceeds(getDocs(collection(adminDb(), 'sessions')));
  });

  it('hosts can LIST their own events', async () => {
    await assertSucceeds(getDocs(
      query(collection(aliceDb(), 'sessions'), where('hostUid', '==', ALICE))
    ));
  });

  it('registered players can LIST events they joined (participantUids array-contains)', async () => {
    await assertSucceeds(getDocs(
      query(collection(bobDb(), 'sessions'), where('participantUids', 'array-contains', BOB))
    ));
  });

  it('a player cannot list events they have NOT joined', async () => {
    await assertFails(getDocs(
      query(collection(bobDb(), 'sessions'), where('participantUids', 'array-contains', 'someone-else'))
    ));
  });

  it('create requires hostUid to match the caller', async () => {
    await assertFails(setDoc(doc(bobDb(), 'sessions', 'evt-bad'), {
      hostUid: ALICE, status: 'scheduling', maxPlayers: 8,
    }));
    await assertSucceeds(setDoc(doc(bobDb(), 'sessions', 'evt-bob'), {
      hostUid: BOB, status: 'scheduling', maxPlayers: 8,
      roster: [], rosterUids: [], tableQueue: [],
    }));
  });

  it('a non-host may update ONLY periods + participantUids (RSVP join)', async () => {
    await assertSucceeds(updateDoc(doc(bobDb(), 'sessions', 'evt-1'), {
      periods: [
        { id: 'pA', order: 0, label: '下午', type: 'cash', maxPlayers: 8, status: 'queued',
          roster: [{ uid: BOB, name: 'Bob' }], rosterUids: [BOB] },
      ],
      participantUids: [BOB],
      updatedAt: new Date(),
    }));
  });

  it('a non-host cannot change status or name', async () => {
    await assertFails(updateDoc(doc(bobDb(), 'sessions', 'evt-1'), {
      status: 'active',
    }));
    await assertFails(updateDoc(doc(bobDb(), 'sessions', 'evt-1'), {
      name: 'Hijacked', periods: [], participantUids: [],
    }));
  });

  it('a non-host cannot add or remove periods', async () => {
    await assertFails(updateDoc(doc(bobDb(), 'sessions', 'evt-1'), {
      periods: [], participantUids: [], updatedAt: new Date(),
    }));
    await assertFails(updateDoc(doc(bobDb(), 'sessions', 'evt-1'), {
      periods: [
        { id: 'pA', order: 0, label: '下午', type: 'cash', maxPlayers: 8, status: 'queued',
          roster: [{ uid: BOB, name: 'Bob' }], rosterUids: [BOB] },
        { id: 'pX', order: 1, label: '加開', type: 'cash', maxPlayers: 8, status: 'queued',
          roster: [], rosterUids: [] },
      ],
      participantUids: [BOB],
      updatedAt: new Date(),
    }));
  });

  it('a non-host can only add/remove THEMSELVES from participantUids', async () => {
    // Bob smuggling a third uid in alongside himself is rejected.
    await assertFails(updateDoc(doc(bobDb(), 'sessions', 'evt-1'), {
      periods: [
        { id: 'pA', order: 0, label: '下午', type: 'cash', maxPlayers: 8, status: 'queued',
          roster: [{ uid: BOB, name: 'Bob' }, { uid: CHARLIE, name: 'Charlie' }],
          rosterUids: [BOB, CHARLIE] },
      ],
      participantUids: [BOB, CHARLIE],
      updatedAt: new Date(),
    }));
    // Charlie kicking Bob off an event he RSVP'd to is rejected.
    await assertFails(updateDoc(doc(charlieDb(), 'sessions', 'evt-joined'), {
      periods: [
        { id: 'pB', order: 0, label: '晚上', type: 'tournament', maxPlayers: 9, status: 'queued',
          roster: [], rosterUids: [] },
      ],
      participantUids: [],
      updatedAt: new Date(),
    }));
    // Bob cancelling his own RSVP is fine.
    await assertSucceeds(updateDoc(doc(bobDb(), 'sessions', 'evt-joined'), {
      periods: [
        { id: 'pB', order: 0, label: '晚上', type: 'tournament', maxPlayers: 9, status: 'queued',
          roster: [], rosterUids: [] },
      ],
      participantUids: [],
      updatedAt: new Date(),
    }));
  });

  it('the host can change anything (activate a period)', async () => {
    await assertSucceeds(updateDoc(doc(aliceDb(), 'sessions', 'evt-1'), {
      status: 'active',
      currentSlotIndex: 0,
      activeSlot: { id: 'pA', type: 'cash', gameId: 'g1' },
    }));
  });

  it('活動邀請: someone signed up adds to invitedUids under their own name; the list never shrinks', async () => {
    const { arrayUnion, arrayRemove } = await import('firebase/firestore');
    const evt = (db) => doc(db, 'sessions', 'evt-joined');
    // Bob is signed up: he invites Charlie
    await assertSucceeds(updateDoc(evt(bobDb()), {
      invitedUids: arrayUnion(CHARLIE), updatedBy: BOB, updatedAt: new Date(),
    }));
    // not under someone else's name, not with other fields, and nobody is taken off
    await assertFails(updateDoc(evt(bobDb()), {
      invitedUids: arrayUnion('dave'), updatedBy: ALICE, updatedAt: new Date(),
    }));
    await assertFails(updateDoc(evt(bobDb()), {
      invitedUids: arrayUnion('dave'), updatedBy: BOB, name: 'spam', updatedAt: new Date(),
    }));
    await assertFails(updateDoc(evt(bobDb()), {
      invitedUids: arrayRemove(CHARLIE), updatedBy: BOB, updatedAt: new Date(),
    }));
    // each person once: repeats would pass as "nobody new" and bloat the list
    await assertFails(updateDoc(evt(bobDb()), {
      invitedUids: [CHARLIE, CHARLIE], updatedBy: BOB, updatedAt: new Date(),
    }));
    await assertFails(updateDoc(evt(aliceDb()), { invitedUids: [CHARLIE, CHARLIE] }));
    // Charlie isn't signed up: he invites nobody
    await assertFails(updateDoc(evt(charlieDb()), {
      invitedUids: arrayUnion('dave'), updatedBy: CHARLIE, updatedAt: new Date(),
    }));
    // the host invites as part of "anything"
    await assertSucceeds(updateDoc(evt(aliceDb()), {
      invitedUids: arrayUnion('dave'), updatedBy: ALICE, updatedAt: new Date(),
    }));
    // once the event is over nobody is invited to it, by a player or the host
    await assertSucceeds(updateDoc(evt(aliceDb()), { status: 'completed' }));
    await assertFails(updateDoc(evt(bobDb()), {
      invitedUids: arrayUnion(ALICE), updatedBy: BOB, updatedAt: new Date(),
    }));
    await assertFails(updateDoc(evt(aliceDb()), {
      invitedUids: arrayUnion(BOB), updatedBy: ALICE, updatedAt: new Date(),
    }));
  });

  it('活動邀請: only the writer\'s own 牌友 can be put on invitedUids, by a player or the host', async () => {
    const { arrayUnion } = await import('firebase/firestore');
    const evt = (db) => doc(db, 'sessions', 'evt-joined');
    // erin is nobody's 牌友: not alone, and not slipped in beside one
    await assertFails(updateDoc(evt(bobDb()), {
      invitedUids: arrayUnion('erin'), updatedBy: BOB, updatedAt: new Date(),
    }));
    await assertFails(updateDoc(evt(bobDb()), {
      invitedUids: arrayUnion(CHARLIE, 'erin'), updatedBy: BOB, updatedAt: new Date(),
    }));
    await assertFails(updateDoc(evt(aliceDb()), {
      invitedUids: arrayUnion('erin'), updatedBy: ALICE, updatedAt: new Date(),
    }));
    await assertFails(updateDoc(evt(aliceDb()), { invitedUids: ['erin'], name: 'renamed' }));
    // the host too invites under their own name: not Bob's, and not nobody's
    await assertFails(updateDoc(evt(aliceDb()), {
      invitedUids: arrayUnion(CHARLIE), updatedBy: BOB, updatedAt: new Date(),
    }));
    await assertFails(updateDoc(evt(aliceDb()), { invitedUids: arrayUnion(CHARLIE) }));
    // the host's other edits don't look at the list; the ones already on it stay
    await assertSucceeds(updateDoc(evt(aliceDb()), { invitedUids: [CHARLIE], updatedBy: ALICE }));
    await assertSucceeds(updateDoc(evt(aliceDb()), { name: 'renamed' }));
    // the list only grows for the host too (taken off and put back, someone
    // would get the invite push again), and a decline is the person's own
    await assertFails(updateDoc(evt(aliceDb()), { invitedUids: [] }));
    await assertFails(updateDoc(evt(aliceDb()), { invitedUids: ['dave'], updatedBy: ALICE }));
    await assertSucceeds(updateDoc(evt(aliceDb()), { invitedUids: [CHARLIE, 'dave'], updatedBy: ALICE }));
    await assertSucceeds(updateDoc(evt(charlieDb()), { declinedUids: [CHARLIE], updatedAt: new Date() }));
    await assertFails(updateDoc(evt(aliceDb()), { declinedUids: [] }));
    await assertFails(updateDoc(evt(aliceDb()), { declinedUids: [CHARLIE, BOB] }));
    await assertSucceeds(updateDoc(evt(aliceDb()), { declinedUids: [CHARLIE, ALICE] }));
    // someone with no 牌友 doc invites nobody: Charlie hosts his own event
    await assertSucceeds(setDoc(doc(charlieDb(), 'sessions', 'evt-charlie'), {
      hostUid: CHARLIE, status: 'scheduling', periods: [], participantUids: [],
    }));
    await assertFails(updateDoc(doc(charlieDb(), 'sessions', 'evt-charlie'), {
      invitedUids: arrayUnion(BOB), updatedBy: CHARLIE,
    }));
  });

  it('活動邀請: an event is not created with people already invited', async () => {
    await assertFails(setDoc(doc(aliceDb(), 'sessions', 'evt-new'), {
      hostUid: ALICE, status: 'scheduling', periods: [], participantUids: [], invitedUids: [BOB],
    }));
    // nor with someone already marked as declined (a later invite would be hidden from them)
    await assertFails(setDoc(doc(aliceDb(), 'sessions', 'evt-new'), {
      hostUid: ALICE, status: 'scheduling', periods: [], participantUids: [], declinedUids: [BOB],
    }));
    await assertSucceeds(setDoc(doc(aliceDb(), 'sessions', 'evt-new'), {
      hostUid: ALICE, status: 'scheduling', periods: [], participantUids: [], invitedUids: [], declinedUids: [],
    }));
  });

  it('活動邀請: the invited list the event; they decline only for themselves', async () => {
    const { arrayUnion } = await import('firebase/firestore');
    const evt = (db) => doc(db, 'sessions', 'evt-joined');
    await assertSucceeds(updateDoc(evt(aliceDb()), { invitedUids: [CHARLIE], updatedBy: ALICE }));
    await assertSucceeds(getDocs(
      query(collection(charlieDb(), 'sessions'), where('invitedUids', 'array-contains', CHARLIE))
    ));
    await assertFails(getDocs(
      query(collection(charlieDb(), 'sessions'), where('invitedUids', 'array-contains', BOB))
    ));
    // nobody declines an invite they don't have (it would hide one sent later)
    await assertFails(updateDoc(evt(bobDb()), { declinedUids: arrayUnion(BOB), updatedAt: new Date() }));
    // declining for someone else is rejected; for oneself it's fine
    await assertFails(updateDoc(evt(charlieDb()), { declinedUids: arrayUnion(BOB), updatedAt: new Date() }));
    await assertSucceeds(updateDoc(evt(charlieDb()), { declinedUids: arrayUnion(CHARLIE), updatedAt: new Date() }));
    await assertFails(updateDoc(evt(charlieDb()), { declinedUids: [CHARLIE, CHARLIE], updatedAt: new Date() }));
    // and a decline can't carry anything else
    await assertFails(updateDoc(evt(bobDb()), {
      declinedUids: arrayUnion(BOB), invitedUids: [], updatedAt: new Date(),
    }));
  });

  it('only the host or an admin can delete an event', async () => {
    const { deleteDoc } = await import('firebase/firestore');
    await assertFails(deleteDoc(doc(bobDb(), 'sessions', 'evt-1')));
    await assertSucceeds(deleteDoc(doc(aliceDb(), 'sessions', 'evt-1')));
  });
});

describe('sessions/{id}/expenses (代墊分帳)', () => {
  const expense = (over = {}) => ({
    title: 'UE', payerUid: BOB, payerName: 'Bob', createdBy: BOB,
    lines: [{ id: 'l1', kind: 'item', name: '便當', amount: 120, charged: true, assignees: [ALICE] }],
    names: { [BOB]: 'Bob', [ALICE]: 'Alice' }, receiptTotal: null,
    ...over,
  });
  const expenseRef = (db, id = 'exp-1') => doc(db, 'sessions', 'evt-joined', 'expenses', id);

  beforeEach(async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(expenseRef(ctx.firestore(), 'seeded'), expense());
    });
  });

  it('players of the event and the host read expenses; strangers cannot', async () => {
    await assertSucceeds(getDocs(collection(bobDb(), 'sessions', 'evt-joined', 'expenses')));
    await assertSucceeds(getDocs(collection(aliceDb(), 'sessions', 'evt-joined', 'expenses')));
    await assertFails(getDocs(collection(charlieDb(), 'sessions', 'evt-joined', 'expenses')));
    await assertFails(getDoc(expenseRef(charlieDb(), 'seeded')));
  });

  it('a player records an expense, paid by them or by someone else, as themselves', async () => {
    await assertSucceeds(setDoc(expenseRef(bobDb()), expense()));
    await assertSucceeds(setDoc(expenseRef(bobDb(), 'exp-2'), expense({ payerUid: ALICE })));
    await assertFails(setDoc(expenseRef(bobDb(), 'exp-3'), expense({ createdBy: ALICE })));
    // Not in the event
    await assertFails(setDoc(expenseRef(charlieDb(), 'exp-4'),
      expense({ payerUid: CHARLIE, createdBy: CHARLIE })));
  });

  it('the host can record an expense on someone else\'s behalf', async () => {
    await assertSucceeds(setDoc(expenseRef(aliceDb(), 'exp-h'), expense({ createdBy: ALICE })));
  });

  it('the payer edits (payer too) and deletes, but cannot change who recorded it', async () => {
    await assertSucceeds(updateDoc(expenseRef(bobDb(), 'seeded'), { title: '晚餐' }));
    await assertFails(updateDoc(expenseRef(bobDb(), 'seeded'), { createdBy: ALICE }));
    await assertSucceeds(updateDoc(expenseRef(bobDb(), 'seeded'), { payerUid: ALICE }));
    const { deleteDoc } = await import('firebase/firestore');
    await assertSucceeds(deleteDoc(expenseRef(bobDb(), 'seeded')));
  });

  it('the host can edit or delete any expense; other users cannot', async () => {
    await assertFails(updateDoc(expenseRef(charlieDb(), 'seeded'), { title: 'x' }));
    await assertSucceeds(updateDoc(expenseRef(aliceDb(), 'seeded'), { payerUid: ALICE }));
    const { deleteDoc } = await import('firebase/firestore');
    await assertFails(deleteDoc(expenseRef(charlieDb(), 'seeded')));
    await assertSucceeds(deleteDoc(expenseRef(aliceDb(), 'seeded')));
  });
});

describe('timeBankSessions', () => {
  it('shared-URL viewers can GET; only the host can update', async () => {
    await assertSucceeds(getDoc(doc(bobDb(), 'timeBankSessions', 'tb-1')));
    await assertFails(updateDoc(doc(bobDb(), 'timeBankSessions', 'tb-1'), { seconds: 1 }));
    await assertSucceeds(updateDoc(doc(aliceDb(), 'timeBankSessions', 'tb-1'), { seconds: 30 }));
  });
});

describe('users / friends / invitations', () => {
  it('signed-in users can list user profiles (leaderboard, friend search)', async () => {
    await assertSucceeds(getDocs(collection(bobDb(), 'users')));
  });

  it('only the owner writes their profile', async () => {
    await assertFails(setDoc(doc(bobDb(), 'users', ALICE), { name: 'Hacked' }));
    await assertSucceeds(setDoc(doc(aliceDb(), 'users', ALICE), { name: 'Alice 2' }));
  });

  it('history_sub is authenticated-read (leaderboard), CF-write only', async () => {
    await assertSucceeds(getDocs(collection(bobDb(), 'users', ALICE, 'history_sub')));
    await assertFails(getDocs(collection(anonDb(), 'users', ALICE, 'history_sub')));
    await assertFails(setDoc(
      doc(aliceDb(), 'users', ALICE, 'history_sub', 'g1'), { profit: 1 }
    ));
  });

  it('userTitles (稱號) are signed-in read, CF-write only — even for the owner', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'userTitles', ALICE), {
        unlocked: { regular: { tier: 1, at: 1 } }, display: { familyId: 'regular', tier: 1, frame: null },
      });
    });
    await assertSucceeds(getDoc(doc(bobDb(), 'userTitles', ALICE)));
    await assertFails(getDoc(doc(anonDb(), 'userTitles', ALICE)));
    await assertFails(setDoc(doc(aliceDb(), 'userTitles', ALICE), {
      unlocked: { champion: { tier: 4, at: 1 } },
    }));
    await assertFails(updateDoc(doc(aliceDb(), 'userTitles', ALICE), {
      display: { familyId: 'champion', tier: 4, frame: 'diamond' },
    }));
    // 頭像框 picks go through setTitlePrefs (which checks the frame is earned)
    await assertFails(updateDoc(doc(aliceDb(), 'userTitles', ALICE), {
      'prefs.frame': 'diamond',
    }));
  });

  it('pushTokens (推播通知 devices): the owner only, and a token is required', async () => {
    const mine = doc(aliceDb(), 'users', ALICE, 'pushTokens', 'd1');
    await assertSucceeds(setDoc(mine, { token: 'fcm-token', locale: 'zh-TW' }, { merge: true }));
    await assertSucceeds(getDoc(mine));
    await assertFails(setDoc(doc(aliceDb(), 'users', ALICE, 'pushTokens', 'd2'), { locale: 'zh-TW' }));
    // nobody else reads, lists, plants or removes them
    await assertFails(getDoc(doc(bobDb(), 'users', ALICE, 'pushTokens', 'd1')));
    await assertFails(getDocs(collection(bobDb(), 'users', ALICE, 'pushTokens')));
    await assertFails(setDoc(doc(bobDb(), 'users', ALICE, 'pushTokens', 'd3'), { token: 'bobs' }));
    await assertFails(deleteDoc(doc(bobDb(), 'users', ALICE, 'pushTokens', 'd1')));
    await assertSucceeds(deleteDoc(mine));
  });

  it('titleStats (幾人拿到) are signed-in read, CF-write only', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'titleStats', 'global'), { players: 3, titles: {}, frames: {}, crowns: {} });
    });
    await assertSucceeds(getDoc(doc(bobDb(), 'titleStats', 'global')));
    await assertFails(getDoc(doc(anonDb(), 'titleStats', 'global')));
    await assertFails(setDoc(doc(aliceDb(), 'titleStats', 'global'), { players: 999 }));
  });

  it('accepting a friend request can mirror an entry referencing yourself', async () => {
    // Bob accepts Alice's request → Bob writes himself into Alice's friends list
    await assertSucceeds(addDoc(collection(bobDb(), 'users', ALICE, 'friends'), {
      uid: BOB, name: 'Bob',
    }));
    // …but cannot plant arbitrary entries in someone else's list
    await assertFails(addDoc(collection(bobDb(), 'users', ALICE, 'friends'), {
      uid: 'someone-else', name: 'Mallory',
    }));
  });

  it('invitations: anyone can create into a mailbox; only the owner reads it', async () => {
    await assertSucceeds(addDoc(collection(aliceDb(), 'users', BOB, 'invitations'), {
      gameId: 'active-game', fromUid: ALICE, status: 'pending',
    }));
    await assertFails(getDocs(
      query(collection(aliceDb(), 'users', BOB, 'invitations'), where('status', '==', 'pending'))
    ));
    await assertSucceeds(getDocs(
      query(collection(bobDb(), 'users', BOB, 'invitations'), where('status', '==', 'pending'))
    ));
  });

  it('friendRequests: sender identity must match auth', async () => {
    await assertSucceeds(addDoc(collection(bobDb(), 'friendRequests'), {
      fromUid: BOB, toUid: ALICE, status: 'pending',
    }));
    await assertFails(addDoc(collection(bobDb(), 'friendRequests'), {
      fromUid: ALICE, toUid: BOB, status: 'pending',
    }));
  });

  it('table templates and blind structures are owner-only', async () => {
    for (const sub of ['tableTemplates', 'blindStructures']) {
      await assertSucceeds(setDoc(doc(aliceDb(), 'users', ALICE, sub, 't1'), { name: 'Mine' }));
      await assertSucceeds(getDoc(doc(aliceDb(), 'users', ALICE, sub, 't1')));
      await assertSucceeds(getDocs(collection(aliceDb(), 'users', ALICE, sub)));
      await assertFails(getDoc(doc(bobDb(), 'users', ALICE, sub, 't1')));
      await assertFails(getDocs(collection(bobDb(), 'users', ALICE, sub)));
      await assertFails(setDoc(doc(bobDb(), 'users', ALICE, sub, 't2'), { name: 'Hacked' }));
      await assertFails(getDocs(collection(anonDb(), 'users', ALICE, sub)));
    }
  });

  it('admins collection is server-managed; users may check only their own status', async () => {
    await assertSucceeds(getDoc(doc(adminDb(), 'admins', ADMIN)));
    await assertFails(getDoc(doc(bobDb(), 'admins', ADMIN)));
    await assertFails(setDoc(doc(bobDb(), 'admins', BOB), { role: 'admin' }));
  });
});

describe('pushTapLogs (推播點擊紀錄)', () => {
  const log = (uid, extra = {}) => ({
    uid,
    at: serverTimestamp(),
    expireAt: Timestamp.fromMillis(Date.now() + 30 * 24 * 3600 * 1000),
    tapAt: 1,
    path: '/mystery-draw/g1',
    ua: 'test',
    standalone: true,
    sw: [{ t: 0, e: 'click' }],
    page: [{ t: 120, e: 'message' }],
    ...extra,
  });

  it('a signed-in device files its own tap log, write-once', async () => {
    await assertSucceeds(addDoc(collection(bobDb(), 'pushTapLogs'), log(BOB)));
    await assertSucceeds(setDoc(doc(bobDb(), 'pushTapLogs', 'b1'), log(BOB)));
    await assertFails(updateDoc(doc(bobDb(), 'pushTapLogs', 'b1'), { path: '/x' }));
    await assertFails(deleteDoc(doc(bobDb(), 'pushTapLogs', 'b1')));
  });

  it('nobody files for someone else, adds fields, or keeps it past a month', async () => {
    await assertFails(addDoc(collection(bobDb(), 'pushTapLogs'), log(ALICE)));
    await assertFails(addDoc(collection(anonDb(), 'pushTapLogs'), log(BOB)));
    await assertFails(addDoc(collection(bobDb(), 'pushTapLogs'), log(BOB, { extra: 1 })));
    await assertFails(addDoc(collection(bobDb(), 'pushTapLogs'),
      log(BOB, { expireAt: Timestamp.fromMillis(Date.now() + 60 * 24 * 3600 * 1000) })));
  });

  it('the app cannot read the logs back', async () => {
    await assertSucceeds(setDoc(doc(bobDb(), 'pushTapLogs', 'b2'), log(BOB)));
    await assertFails(getDoc(doc(bobDb(), 'pushTapLogs', 'b2')));
    await assertFails(getDocs(collection(bobDb(), 'pushTapLogs')));
  });
});
