/* eslint-disable valid-jsdoc */
// 推播文案: the words of every push, in the four app languages. Each
// builder returns { title, body }; where there are several ways to say it,
// one is picked at random (`random` is injectable for tests).
//
// NO firebase imports here on purpose (unit tested on its own).
//
// Never in a push: anyone else's loss, or anything that mocks the player
// knocked out (only the eliminator is told, and only what they won).

export const PUSH_LOCALES = ['zh-TW', 'zh-CN', 'en', 'ja'];
const DEFAULT_LOCALE = 'zh-TW';

/**
 * A device's language as one of PUSH_LOCALES ('zh-TW' when unknown).
 *
 * @param {?string} locale Stored locale.
 * @return {string}
 */
export function pushLocale(locale) {
  if (PUSH_LOCALES.includes(locale)) return locale;
  const prefix = typeof locale === 'string' ? locale.split('-')[0] : '';
  if (prefix === 'en' || prefix === 'ja') return prefix;
  if (/^zh-(CN|SG|Hans)/i.test(locale || '')) return 'zh-CN';
  return DEFAULT_LOCALE;
}

/**
 * Money as shown in a push: '$1,234'.
 *
 * @param {number} n Amount.
 * @return {string}
 */
export function money(n) {
  return `$${Math.round(Number(n) || 0).toLocaleString('en-US')}`;
}

const fill = (text, vars = {}) => text.replace(/\{(\w+)\}/g, (m, key) => (key in vars ? String(vars[key]) : m));
const pick = (list, random) => list[Math.min(list.length - 1, Math.floor(random() * list.length))];

const COPY = {
  'zh-TW': {
    tableOpenCash: [
      '🃏 牌洗好了，就差你一個',
      '🪑 椅子拉開了，籌碼排好了，就等你坐下',
      '⏰ 發牌員已經在看手錶了，快進房',
      '🍀 房間開了，今晚的手氣在裡面等你',
      '🔥 第一手牌要發了，遲到的人負責買飲料',
    ],
    tableOpenTournament: [
      '🏆 錦標賽開打，盲注不會等人',
      '⏳ 計時器開始跑了，快來報到領籌碼',
    ],
    tableFallback: '牌桌',
    kindCash: '現金桌',
    kindTournament: '錦標賽',
    expenseTitle: '💸 有人幫你墊錢了',
    expenseBody: '{payer} 付了〈{item}〉，你的份 {amount}',
    expenseBodyNoItem: '{payer} 幫你墊了 {amount}',
    ko: [
      '🎯 命中！你淘汰了 {victim}，賞金 {amount} 入袋',
      '💰 {victim} 的賞金 {amount} 歸你了',
      '🏹 獵殺成功：淘汰 {victim}，+{amount}，今晚第 {count} 顆人頭',
    ],
    pko: [
      '🎯 你淘汰了 {victim}：現拿 {amount}，你的身價漲到 {head} 📈',
      '💰 淘汰 {victim}，+{amount} 入袋，你的頭現在值 {head}，小心被盯上 👀',
    ],
    mysteryTitle: '🎁 你淘汰了 {victim}，獲得一次抽獎機會！',
    mysteryTop: [
      '最大獎 {max} 還躺在信封裡，會是你的嗎？👀',
      '還剩 {left} 個信封，頭獎還沒被抽走，休息時間來抽',
      '🧧 紅包 +1，目前最大一包 {max}',
    ],
    mysteryRest: [
      '還剩 {left} 個信封，目前最大一包 {max} 👀',
      '🧧 紅包 +1，目前最大一包 {max}',
    ],
    finalTitle: '🏆 最後加碼！你多一次抽獎機會',
    finalBody: '還剩 {left} 個信封，目前最大一包 {max}',
    drawOpenTitle: '🎰 抽獎開始！',
    drawOpenBody: '你手上有 {n} 次機會，最大獎 {max} 還在',
    inviteTitle: '🎟️ {inviter} 邀請你來打牌',
    inviteTitleNoName: '🎟️ 你收到一場牌局邀請',
    inviteBody: [
      '{event}，進來看看要不要報名',
      '{event}，位子幫你留著，來看看 👀',
    ],
  },
  'zh-CN': {
    tableOpenCash: [
      '🃏 牌洗好了，就差你一个',
      '🪑 椅子拉开了，筹码摆好了，就等你坐下',
      '⏰ 发牌员已经在看手表了，快进房',
      '🍀 房间开了，今晚的手气在里面等你',
      '🔥 第一手牌要发了，迟到的人负责买饮料',
    ],
    tableOpenTournament: [
      '🏆 锦标赛开打，盲注不会等人',
      '⏳ 计时器开始跑了，快来报到领筹码',
    ],
    tableFallback: '牌桌',
    kindCash: '现金桌',
    kindTournament: '锦标赛',
    expenseTitle: '💸 有人帮你垫钱了',
    expenseBody: '{payer} 付了〈{item}〉，你的份 {amount}',
    expenseBodyNoItem: '{payer} 帮你垫了 {amount}',
    ko: [
      '🎯 命中！你淘汰了 {victim}，赏金 {amount} 入袋',
      '💰 {victim} 的赏金 {amount} 归你了',
      '🏹 狩猎成功：淘汰 {victim}，+{amount}，今晚第 {count} 颗人头',
    ],
    pko: [
      '🎯 你淘汰了 {victim}：现拿 {amount}，你的身价涨到 {head} 📈',
      '💰 淘汰 {victim}，+{amount} 入袋，你的头现在值 {head}，小心被盯上 👀',
    ],
    mysteryTitle: '🎁 你淘汰了 {victim}，获得一次抽奖机会！',
    mysteryTop: [
      '最大奖 {max} 还躺在信封里，会是你的吗？👀',
      '还剩 {left} 个信封，头奖还没被抽走，休息时间来抽',
      '🧧 红包 +1，目前最大一包 {max}',
    ],
    mysteryRest: [
      '还剩 {left} 个信封，目前最大一包 {max} 👀',
      '🧧 红包 +1，目前最大一包 {max}',
    ],
    finalTitle: '🏆 最后加码！你多一次抽奖机会',
    finalBody: '还剩 {left} 个信封，目前最大一包 {max}',
    drawOpenTitle: '🎰 抽奖开始！',
    drawOpenBody: '你手上有 {n} 次机会，最大奖 {max} 还在',
    inviteTitle: '🎟️ {inviter} 邀请你来打牌',
    inviteTitleNoName: '🎟️ 你收到一场牌局邀请',
    inviteBody: [
      '{event}，进来看看要不要报名',
      '{event}，位子帮你留着，来看看 👀',
    ],
  },
  'en': {
    tableOpenCash: [
      '🃏 The deck is shuffled. We\'re just waiting on you',
      '🪑 Your seat\'s pulled out and your chips are stacked',
      '⏰ The dealer keeps checking the clock. Get in here',
      '🍀 The room is open, and tonight\'s luck is waiting inside',
      '🔥 First hand is about to go out. Latecomers buy the drinks',
    ],
    tableOpenTournament: [
      '🏆 The tournament is on, and the blinds wait for no one',
      '⏳ The clock is running. Come grab your stack',
    ],
    tableFallback: 'Table',
    kindCash: 'Cash game',
    kindTournament: 'Tournament',
    expenseTitle: '💸 Someone covered you',
    expenseBody: '{payer} paid for "{item}". Your share: {amount}',
    expenseBodyNoItem: '{payer} covered {amount} for you',
    ko: [
      '🎯 Direct hit! You knocked out {victim}. {amount} bounty is yours',
      '💰 {victim}\'s {amount} bounty is yours',
      '🏹 Clean hunt: {victim} is out, +{amount}, knockout #{count} tonight',
    ],
    pko: [
      '🎯 You knocked out {victim}: {amount} in your pocket, and your head is now worth {head} 📈',
      '💰 {victim} is out, +{amount}. Your head is worth {head} now, so watch your back 👀',
    ],
    mysteryTitle: '🎁 You knocked out {victim} and won a draw!',
    mysteryTop: [
      'The top prize of {max} is still in an envelope. Could it be yours? 👀',
      '{left} envelopes left and the top prize is still in there. Draw at the break',
      '🧧 One more envelope for you. Biggest one left: {max}',
    ],
    mysteryRest: [
      '{left} envelopes left. Biggest one: {max} 👀',
      '🧧 One more envelope for you. Biggest one left: {max}',
    ],
    finalTitle: '🏆 A last bonus: one more draw for you',
    finalBody: '{left} envelopes left. Biggest one: {max}',
    drawOpenTitle: '🎰 The draw is open!',
    drawOpenBody: 'You have {n} to draw, and the {max} prize is still in there',
    inviteTitle: '🎟️ {inviter} invited you to play',
    inviteTitleNoName: '🎟️ You\'re invited to a game',
    inviteBody: [
      '{event}. Take a look and sign up if you\'re in',
      '{event}. There\'s a seat with your name on it 👀',
    ],
  },
  'ja': {
    tableOpenCash: [
      '🃏 シャッフル完了、あとはあなただけ',
      '🪑 席もチップも準備OK、座るだけです',
      '⏰ ディーラーが時計を気にしています、早く入って',
      '🍀 ルームが開きました、今夜のツキが中で待ってます',
      '🔥 最初のハンドが配られます、遅刻した人はドリンク係',
    ],
    tableOpenTournament: [
      '🏆 トーナメント開幕、ブラインドは待ってくれません',
      '⏳ タイマーが動き出しました、チップを受け取りに来て',
    ],
    tableFallback: 'テーブル',
    kindCash: 'キャッシュ',
    kindTournament: 'トーナメント',
    expenseTitle: '💸 立て替えてもらいました',
    expenseBody: '{payer} が「{item}」を支払いました。あなたの分 {amount}',
    expenseBodyNoItem: '{payer} が {amount} を立て替えました',
    ko: [
      '🎯 命中！{victim} を飛ばして賞金 {amount} ゲット',
      '💰 {victim} の賞金 {amount} はあなたのもの',
      '🏹 ハント成功：{victim} を飛ばして +{amount}、今夜 {count} 人目',
    ],
    pko: [
      '🎯 {victim} を飛ばしました：{amount} ゲット、あなたの賞金首は {head} に 📈',
      '💰 {victim} を飛ばして +{amount}、今のあなたの首は {head}、狙われるかも 👀',
    ],
    mysteryTitle: '🎁 {victim} を飛ばして抽選のチャンス獲得！',
    mysteryTop: [
      '最高賞 {max} はまだ封筒の中、あなたが引く？👀',
      '封筒は残り {left} 枚、最高賞はまだ残ってます、休憩中に引こう',
      '🧧 封筒 +1、残りの最高額は {max}',
    ],
    mysteryRest: [
      '封筒は残り {left} 枚、残りの最高額は {max} 👀',
      '🧧 封筒 +1、残りの最高額は {max}',
    ],
    finalTitle: '🏆 最後のボーナス！もう1回引けます',
    finalBody: '封筒は残り {left} 枚、残りの最高額は {max}',
    drawOpenTitle: '🎰 抽選スタート！',
    drawOpenBody: 'あなたは {n} 回引けます、最高賞 {max} はまだ残ってます',
    inviteTitle: '🎟️ {inviter} からポーカーのお誘い',
    inviteTitleNoName: '🎟️ ポーカーのお誘いが届きました',
    inviteBody: [
      '{event}、参加するかチェックしてみて',
      '{event}、席を空けて待ってます 👀',
    ],
  },
};

const copyOf = (locale) => COPY[pushLocale(locale)];

/**
 * 活動轉房間: a table of an event has opened.
 *
 * @param {{locale?: string, eventName?: string, label?: string,
 *   tournament?: boolean, random?: function}} o
 * @return {{title: string, body: string}}
 */
export function tableOpenMessage({ locale, eventName = '', label = '', tournament = false, random = Math.random }) {
  const c = copyOf(locale);
  const kind = tournament ? c.kindTournament : c.kindCash;
  const title = [eventName, String(label || '').trim() || kind].map((s) => String(s || '').trim()).filter(Boolean).join(' · ');
  return { title, body: pick(tournament ? c.tableOpenTournament : c.tableOpenCash, random) };
}

/**
 * 代墊: someone paid and tagged me.
 *
 * @param {{locale?: string, payer: string, item?: string, amount: number}} o
 * @return {{title: string, body: string}}
 */
export function expenseMessage({ locale, payer, item = '', amount }) {
  const c = copyOf(locale);
  const vars = { payer: payer || '?', item: String(item || '').trim(), amount: money(amount) };
  return { title: c.expenseTitle, body: fill(vars.item ? c.expenseBody : c.expenseBodyNoItem, vars) };
}

/**
 * 賞金賽: I knocked someone out. KO / PKO pay at once; mystery earns a draw.
 *
 * @param {{locale?: string, kind: 'ko'|'pko'|'mystery'|'final',
 *   tournamentName?: string, victim?: string, amount?: number, head?: number,
 *   count?: number, max?: number, left?: number, topLeft?: boolean,
 *   random?: function}} o
 *   tournamentName titles the KO / PKO push; max / left / topLeft: the
 *   envelopes still undrawn (topLeft: the biggest kind is among them)
 * @return {{title: string, body: string}}
 */
export function knockoutMessage({
  locale, kind, tournamentName = '', victim = '?', amount = 0, head = 0, count = 1,
  max = 0, left = 0, topLeft = false, random = Math.random,
}) {
  const c = copyOf(locale);
  const vars = {
    victim, amount: money(amount), head: money(head), count, max: money(max), left,
  };
  if (kind === 'mystery') {
    return { title: fill(c.mysteryTitle, vars), body: fill(pick(topLeft ? c.mysteryTop : c.mysteryRest, random), vars) };
  }
  if (kind === 'final') return { title: c.finalTitle, body: fill(c.finalBody, vars) };
  const title = String(tournamentName || '').trim() || c.tableFallback;
  return { title, body: fill(pick(kind === 'pko' ? c.pko : c.ko, random), vars) };
}

/**
 * 神秘賞金: the draw stage has opened and I hold draws.
 *
 * @param {{locale?: string, n: number, max: number}} o
 * @return {{title: string, body: string}}
 */
export function drawOpenMessage({ locale, n, max }) {
  const c = copyOf(locale);
  return { title: c.drawOpenTitle, body: fill(c.drawOpenBody, { n, max: money(max) }) };
}

/**
 * When an event starts, as a push says it: '12/6 19:30' on the Taipei clock
 * (where the app's players are; a push has no device time zone to go by).
 *
 * @param {number} ms Unix millis.
 * @return {string} '' when unknown.
 */
export function eventWhen(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n <= 0) return '';
  const d = new Date(n + 8 * 3600 * 1000);
  const pad = (v) => String(v).padStart(2, '0');
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}

/**
 * 活動邀請: a 牌友 invited me to an event.
 *
 * @param {{locale?: string, inviter?: string, eventName?: string, dateTimeMs?: number,
 *   random?: function}} o
 * @return {{title: string, body: string}}
 */
export function inviteMessage({ locale, inviter = '', eventName = '', dateTimeMs = 0, random = Math.random }) {
  const c = copyOf(locale);
  const name = String(inviter || '').trim();
  const event = [String(eventName || '').trim() || c.tableFallback, eventWhen(dateTimeMs)].filter(Boolean).join(' · ');
  return {
    title: name ? fill(c.inviteTitle, { inviter: name }) : c.inviteTitleNoName,
    body: fill(pick(c.inviteBody, random), { event }),
  };
}
