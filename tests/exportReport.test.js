/**
 * Export Report Test Suite
 * Covers the pure exports of src/utils/exportReport.js:
 *   - generateTextReport (settlement text, sorting, transfer suggestions,
 *     gap warning, exchange rates, options)
 *   - generateCSV / filterHistory / historyYears (history export)
 *   - deliverCSV's share path (the plain download is a DOM side effect, not
 *     tested here)
 */
import { afterEach, describe, it, expect, vi } from 'vitest';
import {
  deliverCSV, filterHistory, generateCSV, generateTextReport, historyYears,
} from '../src/utils/exportReport.js';

const makeGame = (players, name = 'Friday Night') => ({ name, players });

// ── generateTextReport ────────────────────────────────

describe('generateTextReport', () => {
  it('returns empty string for null/undefined game', () => {
    expect(generateTextReport(null)).toBe('');
    expect(generateTextReport(undefined)).toBe('');
  });

  it('includes the game name, a date line and the exchange rate header', () => {
    const game = makeGame([{ name: 'Alice', stack: 1000, buyIn: 1000 }]);
    const text = generateTextReport(game, 10);
    expect(text).toContain('🎲 局: Friday Night');
    expect(text).toContain('📅 ');
    expect(text).toContain('💰 匯率: 1:10');
    expect(text).toContain('---');
  });

  it('defaults the exchange rate to 10', () => {
    const game = makeGame([{ name: 'Alice', stack: 1000, buyIn: 1000 }]);
    expect(generateTextReport(game)).toContain('💰 匯率: 1:10');
  });

  it('converts player nets to cash using the rate', () => {
    const game = makeGame([
      { name: 'Alice', stack: 1500, buyIn: 1000 }, // +500 chips → +50 cash
      { name: 'Bob', stack: 500, buyIn: 1000 },    // -500 chips → -50 cash
    ]);
    const text = generateTextReport(game, 10);
    expect(text).toContain('Alice: +50\n');
    expect(text).toContain('Bob: -50\n');
  });

  it('sorts players by net descending', () => {
    const game = makeGame([
      { name: 'Loser', stack: 0, buyIn: 1000 },
      { name: 'Winner', stack: 2000, buyIn: 1000 },
      { name: 'Even', stack: 1000, buyIn: 1000 },
    ]);
    const text = generateTextReport(game, 1);
    const winnerIdx = text.indexOf('Winner:');
    const evenIdx = text.indexOf('Even:');
    const loserIdx = text.indexOf('Loser:');
    expect(winnerIdx).toBeLessThan(evenIdx);
    expect(evenIdx).toBeLessThan(loserIdx);
  });

  it('prefixes winners with + but not break-even players', () => {
    const game = makeGame([
      { name: 'Winner', stack: 1100, buyIn: 1000 },
      { name: 'Even', stack: 1000, buyIn: 1000 },
    ]);
    const text = generateTextReport(game, 1);
    expect(text).toContain('Winner: +100\n');
    expect(text).toContain('Even: 0\n');
  });

  it('shows fractional cash with one decimal place', () => {
    const game = makeGame([
      { name: 'Alice', stack: 1255, buyIn: 1000 }, // +255 / 10 = 25.5
      { name: 'Bob', stack: 745, buyIn: 1000 },    // -255 / 10 = -25.5
    ]);
    const text = generateTextReport(game, 10);
    expect(text).toContain('Alice: +25.5\n');
    expect(text).toContain('Bob: -25.5\n');
  });

  it('omits the gap warning when stacks balance the buy-ins', () => {
    const game = makeGame([
      { name: 'Alice', stack: 1500, buyIn: 1000 },
      { name: 'Bob', stack: 500, buyIn: 1000 },
    ]);
    expect(generateTextReport(game, 10)).not.toContain('誤差');
  });

  it('shows a formatted gap warning when chips do not balance', () => {
    const game = makeGame([
      { name: 'Alice', stack: 2500, buyIn: 1000 }, // 1500 extra chips on table
    ]);
    const text = generateTextReport(game, 10);
    expect(text).toContain('⚠️ 誤差: 1,500');
  });

  it('shows a negative gap when chips are missing', () => {
    const game = makeGame([
      { name: 'Alice', stack: 400, buyIn: 1000 },
      { name: 'Bob', stack: 500, buyIn: 0 },
    ]);
    const text = generateTextReport(game, 10);
    expect(text).toContain('⚠️ 誤差: -100');
  });

  it('suggests minimum transfers from losers to winners (in cash)', () => {
    const game = makeGame([
      { name: 'Alice', stack: 1500, buyIn: 1000 }, // +500
      { name: 'Bob', stack: 700, buyIn: 1000 },    // -300
      { name: 'Carol', stack: 800, buyIn: 1000 },  // -200
    ]);
    const text = generateTextReport(game, 10);
    expect(text).toContain('=== 轉帳建議 ===');
    expect(text).toContain('Bob → Alice: 30\n');
    expect(text).toContain('Carol → Alice: 20\n');
  });

  it('splits a debt across creditors greedily (largest first)', () => {
    const game = makeGame([
      { name: 'A', stack: 1500, buyIn: 1000 }, // +500
      { name: 'B', stack: 1300, buyIn: 1000 }, // +300
      { name: 'C', stack: 600, buyIn: 1000 },  // -400
      { name: 'D', stack: 600, buyIn: 1000 },  // -400
    ]);
    const text = generateTextReport(game, 1);
    expect(text).toContain('C → A: 400\n');
    expect(text).toContain('D → B: 300\n');
    expect(text).toContain('D → A: 100\n');
  });

  it('excludes break-even players from transfers', () => {
    const game = makeGame([
      { name: 'Alice', stack: 1200, buyIn: 1000 },
      { name: 'Even', stack: 1000, buyIn: 1000 },
      { name: 'Bob', stack: 800, buyIn: 1000 },
    ]);
    const text = generateTextReport(game, 1);
    expect(text).toContain('Bob → Alice: 200\n');
    expect(text).not.toContain('Even →');
    expect(text).not.toContain('→ Even');
  });

  it('omits the transfer section when includeTransfers is false', () => {
    const game = makeGame([
      { name: 'Alice', stack: 1500, buyIn: 1000 },
      { name: 'Bob', stack: 500, buyIn: 1000 },
    ]);
    const text = generateTextReport(game, 10, { includeTransfers: false });
    expect(text).not.toContain('轉帳建議');
    expect(text).not.toContain('→');
  });

  it('omits the transfer section when everyone is break-even', () => {
    const game = makeGame([
      { name: 'Alice', stack: 1000, buyIn: 1000 },
      { name: 'Bob', stack: 1000, buyIn: 1000 },
    ]);
    expect(generateTextReport(game, 10)).not.toContain('轉帳建議');
  });

  it('omits the transfer section when there are winners but no losers', () => {
    // One creditor and zero debtors → greedy loop never runs.
    const game = makeGame([{ name: 'Alice', stack: 2000, buyIn: 1000 }]);
    const text = generateTextReport(game, 10);
    expect(text).not.toContain('轉帳建議');
  });

  it('handles an empty player list', () => {
    const text = generateTextReport(makeGame([], 'Empty Table'), 10);
    expect(text).toContain('🎲 局: Empty Table');
    expect(text).not.toContain('誤差');
    expect(text).not.toContain('轉帳建議');
  });

  it('treats a missing buyIn as 0 in the gap calculation (regression)', () => {
    // The gap reduce used (p.stack || 0) for stacks but raw p.buyIn, so an
    // undefined buyIn poisoned the sum and the report printed "誤差: NaN".
    const game = makeGame([
      { name: 'Alice', stack: 1000, buyIn: 1000 },
      { name: 'NoBuyIn', stack: 0 }, // buyIn missing
    ]);
    const text = generateTextReport(game, 10);
    expect(text).not.toContain('NaN');
    expect(text).not.toContain('誤差'); // stacks (1000) === buy-ins (1000) → no gap line
  });
});

// ── generateCSV ───────────────────────────────────────

const rowsOf = (csv) => csv.replace(/^\uFEFF/, '').trimEnd().split('\r\n');

describe('generateCSV', () => {
  const ts = new Date(2024, 0, 15, 13, 5, 9).getTime();

  it('returns empty string for null or empty history', () => {
    expect(generateCSV(null)).toBe('');
    expect(generateCSV(undefined)).toBe('');
    expect(generateCSV([])).toBe('');
  });

  it('starts with the UTF-8 mark Excel needs, then the header row', () => {
    const csv = generateCSV([{ date: ts, gameName: 'G', profit: 100, rate: 10 }]);
    expect(csv.charCodeAt(0)).toBe(0xFEFF);
    expect([...new TextEncoder().encode(csv).slice(0, 3)]).toEqual([0xEF, 0xBB, 0xBF]);
    expect(rowsOf(csv)[0]).toBe('日期,類型,牌局名稱,人數,買入,名次,獎金,賞金,損益(籌碼),匯率,損益');
    expect(csv.endsWith('\r\n')).toBe(true);
  });

  it('writes a cash game with the own buy-in and no tournament columns', () => {
    const [, row] = rowsOf(generateCSV([{
      createdAt: ts, type: 'live', gameName: 'Game A', profit: 5000, rate: 10,
      settlement: [{ odId: 'me', buyIn: 2000, prize: 0 }, { odId: 'x', buyIn: 9000 }],
    }], 'me'));
    expect(row).toBe('2024/01/15 13:05,限時賽,Game A,2,2000,,,,5000,10,500');
  });

  it('writes a tournament with place, prize and bounty', () => {
    const [, row] = rowsOf(generateCSV([{
      createdAt: ts, type: 'tournament', gameName: 'T', profit: 900, rate: 1, placement: 2,
      settlement: [{ odId: 'me', buyIn: 600, prize: 1200, bounty: 300, placement: 2 }],
    }], 'me'));
    expect(row).toBe('2024/01/15 13:05,錦標賽,T,1,600,2,1200,300,900,1,900');
  });

  it('leaves unknown columns empty for old records', () => {
    const [, row] = rowsOf(generateCSV([{ date: ts }], 'me'));
    expect(row).toBe('2024/01/15 13:05,,未命名,,,,,,0,1,0');
    const [, noPlace] = rowsOf(generateCSV([{ date: ts, type: 'tournament', placement: null, settlement: [{ odId: 'me', buyIn: 600, placement: null }] }], 'me'));
    expect(noPlace.split(',')[5]).toBe('');
  });

  it('writes midnight as 00, not 24', () => {
    const [, row] = rowsOf(generateCSV([{ date: new Date(2024, 0, 15, 0, 5).getTime() }]));
    expect(row.startsWith('2024/01/15 00:05,')).toBe(true);
  });

  it('quotes commas and quotes, and defuses formulas in names', () => {
    const names = ['A, "B"', '=1+1', '@x'].map((gameName) => rowsOf(generateCSV([{ date: ts, gameName }]))[1]);
    expect(names[0]).toContain(',"A, ""B""",');
    expect(names[1]).toContain(",'=1+1,");
    expect(names[2]).toContain(",'@x,");
  });

  it('shows fractional cash with one decimal place', () => {
    expect(rowsOf(generateCSV([{ date: ts, profit: 255, rate: 10 }]))[1]).toMatch(/,255,10,25\.5$/);
  });
});

describe('export filters', () => {
  const at = (y) => new Date(y, 5, 1).getTime();
  const history = [
    { gameId: 'a', createdAt: at(2026), type: 'live' },
    { gameId: 'b', createdAt: at(2026), type: 'tournament' },
    { gameId: 'c', createdAt: at(2025), type: 'tournament' },
  ];
  const ids = (filter) => filterHistory(history, filter).map((r) => r.gameId);

  it('lists the years with games, newest first', () => {
    expect(historyYears(history)).toEqual([2026, 2025]);
    expect(historyYears(null)).toEqual([]);
  });

  it('filters by type and year', () => {
    expect(ids()).toEqual(['a', 'b', 'c']);
    expect(ids({ type: 'tournament' })).toEqual(['b', 'c']);
    expect(ids({ type: 'tournament', year: 2026 })).toEqual(['b']);
    expect(ids({ year: '2025' })).toEqual(['c']);
  });
});

describe('deliverCSV', () => {
  afterEach(() => vi.unstubAllGlobals());
  const share = (impl, can = true) => vi.stubGlobal('navigator', { canShare: () => can, share: vi.fn(impl) });

  it('shares a file where downloads do not work', async () => {
    share(async () => {});
    expect(await deliverCSV('x', 'a.csv', { preferShare: true, canDownload: false })).toBe('shared');
    expect(navigator.share.mock.calls[0][0].files[0].name).toBe('a.csv');
  });

  it('tells a closed share sheet from a browser that can do neither', async () => {
    share(async () => { throw Object.assign(new Error(), { name: 'AbortError' }); });
    expect(await deliverCSV('x', 'a.csv', { preferShare: true, canDownload: false })).toBe('cancelled');
    share(async () => {}, false);
    expect(await deliverCSV('x', 'a.csv', { preferShare: true, canDownload: false })).toBe('unsupported');
  });
});
