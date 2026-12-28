// Export utilities for reports

import { formatDate, formatCash, calculateNet, formatNumber, timestampToMillis } from './formatters.js';
import { normalizeCashDecimals, withCashAmounts, formatCashAmount, recordCash } from './cashRounding.js';

/**
 * Calculate minimum cash flow transfers
 * Uses greedy algorithm to minimize number of transactions
 * @param {Array} players - Array of player objects
 * @returns {Array} Array of transfer objects {from, to, amount}
 */
const calculateMinimumTransfers = (players) => {
  // Calculate net balance for each player
  const balances = players.map(p => ({
    name: p.name,
    balance: calculateNet(p)
  })).filter(b => b.balance !== 0); // Only include players with non-zero balance

  const transfers = [];
  
  // Create copies for manipulation
  const creditors = balances.filter(b => b.balance > 0).map(b => ({ ...b })); // People who should receive
  const debtors = balances.filter(b => b.balance < 0).map(b => ({ ...b, balance: -b.balance })); // People who should pay (positive amount)
  
  // Greedy algorithm: match largest debtor with largest creditor
  while (creditors.length > 0 && debtors.length > 0) {
    // Sort by balance (descending)
    creditors.sort((a, b) => b.balance - a.balance);
    debtors.sort((a, b) => b.balance - a.balance);
    
    const creditor = creditors[0];
    const debtor = debtors[0];
    
    // Transfer amount is minimum of what debtor owes and what creditor is owed
    const transferAmount = Math.min(debtor.balance, creditor.balance);
    
    transfers.push({
      from: debtor.name,
      to: creditor.name,
      amount: transferAmount
    });
    
    // Update balances
    creditor.balance -= transferAmount;
    debtor.balance -= transferAmount;
    
    // Remove if settled
    if (creditor.balance === 0) {
      creditors.shift();
    }
    if (debtor.balance === 0) {
      debtors.shift();
    }
  }
  
  return transfers;
};

/**
 * Generate text report for a game
 * @param {Object} game - Game object
 * @param {number} rate - Exchange rate
 * @returns {string} Text report
 */
export const generateTextReport = (game, rate = 10, options = {}) => {
  if (!game) return '';
  const { includeTransfers = true } = options;
  // Rounded settlement (see cashRounding.js): amounts are the balanced cash
  // figures; unset keeps the legacy chips / rate formatting.
  const decimals = normalizeCashDecimals(options.cashDecimals);
  
  const gap = game.players.reduce((sum, p) => sum + (p.stack || 0), 0) -
              game.players.reduce((sum, p) => sum + (p.buyIn || 0), 0);
  
  let text = `🎲 局: ${game.name}\n`;
  text += `📅 ${formatDate(new Date())}\n`;
  text += `💰 匯率: 1:${rate}\n`;
  text += `---\n`;
  
  const sortedPlayers = [...game.players].sort((a, b) => calculateNet(b) - calculateNet(a));
  const cashByPlayer = withCashAmounts(
    sortedPlayers.map((p) => ({ profit: calculateNet(p) })), rate, decimals,
  );
  sortedPlayers.forEach((p, i) => {
    const net = calculateNet(p);
    const amount = decimals === null
      ? formatCash(net, rate)
      : formatCashAmount(cashByPlayer[i].cash, decimals);
    text += `${p.name}: ${net > 0 ? '+' : ''}${amount}\n`;
  });
  
  if (gap !== 0) {
    text += `---\n⚠️ 誤差: ${formatNumber(gap)}\n`;
  }
  
  // Add minimum transfer suggestions
  if (includeTransfers) {
    // Rounded: settle the balanced cash figures in whole units of the last
    // decimal place (integers, so the greedy matching never drifts).
    const unit = decimals === null ? 1 : 10 ** decimals;
    const transferInput = decimals === null
      ? game.players
      : sortedPlayers.map((p, i) => ({
        name: p.name, buyIn: 0, stack: Math.round(cashByPlayer[i].cash * unit),
      }));
    const transfers = calculateMinimumTransfers(transferInput);
    if (transfers.length > 0) {
      text += `---\n=== 轉帳建議 ===\n`;
      transfers.forEach(t => {
        const amount = decimals === null
          ? formatCash(t.amount, rate)
          : formatCashAmount(t.amount / unit, decimals);
        text += `${t.from} → ${t.to}: ${amount}\n`;
      });
    }
  }
  
  return text;
};

// Excel only reads a CSV as UTF-8 when it starts with this mark; without it
// Chinese Windows opens the file in its legacy encoding (garbled text).
const UTF8_BOM = '\uFEFF';

const CSV_HEADER = [
  '日期', '類型', '牌局名稱', '人數', '買入', '名次', '獎金', '賞金', '損益(籌碼)', '匯率', '損益',
];
const CSV_TYPES = { live: '限時賽', cash: '限時賽', tournament: '錦標賽', online: '線上' };

const pad2 = (n) => String(n).padStart(2, '0');

/** 2026/12/28 21:05 — a form Excel reads as a date (never 24:05). */
const csvDate = (value) => {
  const ms = timestampToMillis(value);
  if (!ms) return '';
  const d = new Date(ms);
  return `${d.getFullYear()}/${pad2(d.getMonth() + 1)}/${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};

/** A text cell: quoted when needed, and never run as a formula by Excel. */
const csvText = (value) => {
  let text = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

const numberOr = (value, fallback = '') => (Number.isFinite(value) ? value : fallback);

/** A record's time in millis (what the lists sort by). */
const recordTime = (record) => timestampToMillis(record?.createdAt) || timestampToMillis(record?.date);

/**
 * Years that have games, newest first.
 * @param {Array} history - History array
 * @returns {Array<number>}
 */
export const historyYears = (history) => [...new Set(
  (history || []).map(recordTime).filter(Boolean).map((ms) => new Date(ms).getFullYear()),
)].sort((a, b) => b - a);

/**
 * The records to export.
 * @param {Array} history - History array
 * @param {{type?: string, year?: number|string}} filter - 'all' (or none) keeps everything
 * @returns {Array}
 */
export const filterHistory = (history, { type = 'all', year = 'all' } = {}) => (history || []).filter((record) => {
  if (type !== 'all' && record.type !== type) return false;
  return year === 'all' || new Date(recordTime(record)).getFullYear() === Number(year);
});

/**
 * Generate CSV data for history export
 * @param {Array} history - History array
 * @param {string} uid - Whose history it is (finds their settlement row; games
 *   from before settlements were stored leave those columns empty)
 * @returns {string} CSV data
 */
export const generateCSV = (history, uid = '') => {
  if (!history || history.length === 0) return '';

  const rows = history.map((record) => {
    const settlement = Array.isArray(record.settlement) ? record.settlement : [];
    const own = (uid && settlement.find((row) => row?.odId === uid)) || null;
    const isTournament = record.type === 'tournament';
    return [
      csvDate(recordTime(record)),
      csvText(CSV_TYPES[record.type] || ''),
      csvText(record.gameName || '未命名'),
      settlement.length || '',
      numberOr(own?.buyIn),
      isTournament ? numberOr(record.placement ?? own?.placement) : '',
      isTournament ? numberOr(own?.prize) : '',
      isTournament ? numberOr(own?.bounty) : '',
      record.profit || 0,
      record.rate || 1,
      formatCashAmount(recordCash(record), record.cashDecimals),
    ].join(',');
  });

  return `${UTF8_BOM}${[CSV_HEADER.join(','), ...rows].join('\r\n')}\r\n`;
};

/**
 * Hand a CSV to the user. A plain download does nothing inside LINE's browser
 * and is unreliable in an iPhone home-screen app, so those get the system
 * share sheet (儲存到檔案, LINE, mail…). Must run from a tap.
 * @param {string} csvData - CSV data string
 * @param {string} filename - Filename for download
 * @param {{preferShare?: boolean, canDownload?: boolean}} options
 * @returns {Promise<'shared'|'downloaded'|'cancelled'|'unsupported'>}
 */
export const deliverCSV = async (csvData, filename, { preferShare = false, canDownload = true } = {}) => {
  if (preferShare && typeof File === 'function' && typeof navigator.canShare === 'function') {
    const file = new File([csvData], filename, { type: 'text/csv' });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return 'shared';
      } catch (err) {
        if (err?.name === 'AbortError') return 'cancelled';
        // the sheet refused it: download instead
      }
    }
  }
  if (!canDownload) return 'unsupported';

  const url = URL.createObjectURL(new Blob([csvData], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Not at once: the browser may still be reading it
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return 'downloaded';
};
